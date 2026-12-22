// Vercel serverless-funktion: opret bruger (personlig kode) eller log ind med en eksisterende kode.
// Ingen adgangskoder eller mails — kun et navn og en kode brugeren selv
// gemmer (og kan se igen, mens man er logget ind), ligesom Production Planner. Gæster bruger appen helt uden at kalde denne funktion.
import { sessionCookieHeader, clearSessionCookieHeader } from "../lib/cookie.js";
import { createUser, getUserByCode } from "../lib/store.js";
import { createLimiter } from "../lib/ratelimit.js";

const limited = createLimiter(15);

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Kun POST er understøttet." });
    return;
  }

  if (limited(req)) {
    res.status(429).json({ error: "For mange forsøg. Vent et minut og prøv igen." });
    return;
  }

  const body = req.body || {};
  const action = body.action;

  try {
    if (action === "signup") {
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 60) : "";
      if (!name) {
        res.status(400).json({ error: "Navn mangler." });
        return;
      }
      const user = await createUser(name);
      res.setHeader("Set-Cookie", sessionCookieHeader(user.id));
      res.status(200).json({ name: user.name, code: user.code });
      return;
    }

    if (action === "login") {
      const code = typeof body.code === "string" ? body.code.replace(/[\s-]/g, "").toUpperCase() : "";
      if (!code) {
        res.status(400).json({ error: "Kode mangler." });
        return;
      }
      const user = await getUserByCode(code);
      if (!user) {
        res.status(401).json({ error: "Forkert kode." });
        return;
      }
      res.setHeader("Set-Cookie", sessionCookieHeader(user.id));
      res.status(200).json({ name: user.name });
      return;
    }

    if (action === "logout") {
      res.setHeader("Set-Cookie", clearSessionCookieHeader());
      res.status(200).json({ ok: true });
      return;
    }

    res.status(400).json({ error: "Ukendt handling." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Uventet fejl." });
  }
}

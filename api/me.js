// Vercel serverless-funktion: hent eller opdatér den indloggede brugers gemte ting
// (favoritter, egne sange og egne rettelser). Gæster har ingen konto — de får {guest:true},
// og appen gemmer deres ting i browseren.
import { getUserIdFromRequest } from "../lib/cookie.js";
import { getUser, getItems, applyOps } from "../lib/store.js";

const KINDS = ["favorite", "override", "upload"];

function validOps(ops) {
  return Array.isArray(ops) && ops.length > 0 && ops.length <= 1000 && ops.every((o) =>
    o && KINDS.includes(o.kind) && typeof o.key === "string" && o.key && o.key.length <= 300 &&
    o.value !== undefined && JSON.stringify(o.value).length <= 20_000);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const userId = getUserIdFromRequest(req);
    const user = userId ? await getUser(userId) : null;

    if (req.method === "GET") {
      if (!user) {
        res.status(200).json({ guest: true });
        return;
      }
      res.status(200).json({ guest: false, ...user, items: await getItems(user.id) });
      return;
    }

    if (req.method === "POST") {
      const body = req.body || {};
      // userId sendes med, så ændringer fra en gammel fane aldrig havner hos en anden bruger.
      if (!user || body.userId !== user.id) {
        res.status(401).json({ error: "Du er ikke logget ind som den bruger længere." });
        return;
      }
      if (!validOps(body.ops)) {
        res.status(400).json({ error: "Ugyldige data." });
        return;
      }
      const unique = new Map(body.ops.map((o) => [o.kind + "|" + o.key, { kind: o.kind, key: o.key, value: o.value }]));
      await applyOps(user.id, [...unique.values()]);
      res.status(200).json({ ok: true });
      return;
    }

    res.status(405).json({ error: "Kun GET/POST er understøttet." });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Uventet fejl." });
  }
}

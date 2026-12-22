// Tester konto, gæst og adskillelse mellem brugere i en rigtig browser mod de rigtige api-filer,
// men med et lager i hukommelsen. Kør: node test/e2e.mjs (kræver playwright).
import http from "node:http";
import fs from "node:fs";
import assert from "node:assert";
import { registerHooks, createRequire } from "node:module";

process.env.AUTH_SECRET = "kun-til-test";
registerHooks({ resolve: (spec, ctx, next) =>
  spec.endsWith("lib/store.js") ? { url: new URL("./fake-store.mjs", import.meta.url).href, shortCircuit: true } : next(spec, ctx) });
const api = { "/api/me": (await import("../api/me.js")).default, "/api/auth": (await import("../api/auth.js")).default };

const server = http.createServer(async (req, res) => {
  const fn = api[req.url];
  if (!fn) { res.setHeader("content-type", "text/html"); res.end(fs.readFileSync(new URL("../index.html", import.meta.url))); return; }
  let raw = ""; for await (const c of req) raw += c;
  req.body = raw ? JSON.parse(raw) : undefined;
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); };
  await fn(req, res);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const errors = [];
const device = async () => {
  const p = await (await browser.newContext()).newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(url); await p.waitForLoadState("networkidle");
  return p;
};
const find = async (p, q) => { await p.fill("#songsearch", ""); await p.fill("#songsearch", q); };
const open = async (p, q) => { await find(p, q); await p.click("#songresults li[role=option]"); };
const starred = async (p, q) => { await find(p, q); return (await p.textContent("#songresults .sr-fav")) === "★"; };
const star = async (p, q) => { await find(p, q); await p.click("#songresults .sr-fav"); };
const save = async (p, title, chords) => {
  await p.fill("#inp", chords); p.once("dialog", (d) => d.accept(title)); await p.click("#savesong");
};
const signup = async (p, name) => {
  await p.click("#authToggleBtn"); await p.fill("#authInput", name); await p.click("#authSubmitBtn");
  await p.waitForSelector("#authStatus b"); return p.textContent("#authStatus b");
};
const login = async (p, code) => {
  await p.click("#authToggleBtn"); await p.click('#authModeSeg [data-mode="existing"]');
  await p.fill("#authInput", code); await p.click("#authSubmitBtn"); await p.waitForSelector("#authCodeBtn:visible");
};
const logout = async (p) => { await p.click("#authToggleBtn"); await p.waitForSelector("#authCodeBtn", { state: "hidden" }); };
const reload = async (p) => { await p.waitForTimeout(1000); await p.goto(url); await p.reload(); await p.waitForLoadState("networkidle"); };

// gæst: gemmer lokalt, og tingene følger med over på den nye konto
const ipad = await device();
await save(ipad, "Gæstesang", "C F G");
await star(ipad, "Let It Be");
await reload(ipad);
assert(await starred(ipad, "Let It Be"), "gæstens favorit huskes");
const codeA = await signup(ipad, "Anna");
assert(await starred(ipad, "Let It Be"), "gæstens favorit følger med på kontoen");

// at åbne en sang gemmer ingen rettelse; at transponere gør, og den kan gendannes
await open(ipad, "Let It Be");
const original = await ipad.inputValue("#inp");
assert(await ipad.isHidden("#resetsong"));
await ipad.click("#transup");
const changed = await ipad.inputValue("#inp");
assert.notEqual(changed, original);
assert(await ipad.isVisible("#resetsong"));
await ipad.waitForTimeout(1000);

// samme bruger på en anden enhed
const phone = await device();
await login(phone, codeA.toLowerCase());
assert(await starred(phone, "Let It Be"));
await open(phone, "Let It Be");
assert.equal(await phone.inputValue("#inp"), changed, "rettelsen følger brugeren");
await open(phone, "Gæstesang");
assert.equal(await phone.inputValue("#inp"), "C F G");
await open(phone, "Let It Be"); await phone.click("#resetsong");
assert.equal(await phone.inputValue("#inp"), original, "original gendannet");

// to enheder gemmer hver sit uden at overskrive hinanden; en fjernet favorit kommer ikke igen
await star(phone, "Let It Be");
await save(ipad, "Fra iPad", "Am G");
await save(phone, "Fra telefon", "Dm A");
await reload(phone); await reload(ipad);
for (const p of [ipad, phone]) {
  assert(!(await starred(p, "Let It Be")), "fjernet favorit bliver væk");
  for (const t of ["Fra iPad", "Fra telefon"]) { await find(p, t); assert.equal(await p.locator(".sr-badge").count(), 1, t); }
}

// en anden bruger på samme enhed ser intet fra den første — og omvendt
await logout(ipad);
await find(ipad, "Gæstesang"); assert.equal(await ipad.locator(".sr-badge").count(), 0, "intet tilbage efter log ud");
const codeB = await signup(ipad, "Bo");
assert.notEqual(codeA, codeB);
await find(ipad, "Fra iPad"); assert.equal(await ipad.locator(".sr-badge").count(), 0, "Bo ser ikke Annas sange");
await save(ipad, "Bos sang", "E B");
await reload(ipad); await reload(phone);
await find(phone, "Bos sang"); assert.equal(await phone.locator(".sr-badge").count(), 0, "Anna ser ikke Bos sang");
await find(ipad, "Bos sang"); assert.equal(await ipad.locator(".sr-badge").count(), 1);

// offline: ændringen venter og sendes, når der er forbindelse igen
await ipad.context().setOffline(true);
await star(ipad, "Papirsklip"); await ipad.waitForTimeout(1000);
await ipad.context().setOffline(false);
await reload(ipad);
const tablet2 = await device(); await login(tablet2, codeB);
assert(await starred(tablet2, "Papirsklip"), "offline-ændring blev sendt");

// tomt søgefelt viser det gemte; forkert kode og fremmed userId afvises
await tablet2.fill("#songsearch", ""); await tablet2.focus("#songsearch");
assert.equal(await tablet2.locator("#songresults li[role=option]").count(), 2);
const post = (path, body) => tablet2.evaluate(async ([u, b]) => (await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) })).status, [path, body]);
assert.equal(await post("/api/me", { userId: "en-anden", ops: [{ kind: "favorite", key: "x", value: true }] }), 401);
assert.equal(await post("/api/me", { userId: "en-anden" }), 401);
const stranger = await device();
assert.equal(await stranger.evaluate(async () => (await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "login", code: "FORKERT1" }) })).status), 401);

assert.deepEqual(errors, []);
if (process.argv[2]) {
  await tablet2.setViewportSize({ width: 390, height: 844 }); await tablet2.click("#authCodeBtn"); await tablet2.focus("#songsearch");
  await tablet2.screenshot({ path: process.argv[2] });
}
console.log("e2e: OK");
await browser.close(); server.close();

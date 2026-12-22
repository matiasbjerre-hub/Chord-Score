// Lager i hukommelsen med samme funktioner som lib/store.js — kun til test/e2e.mjs.
import crypto from "node:crypto";
const users = [], items = new Map();
let n = 0;
export async function createUser(name) {
  const user = { id: crypto.randomUUID(), name, code: "TEST" + String(++n).padStart(4, "2") };
  users.push(user);
  return user;
}
export async function getUserByCode(code) { return users.find((u) => u.code === code) || null; }
export async function getUser(id) { return users.find((u) => u.id === id) || null; }
export async function getItems(id) { return [...items.values()].filter((i) => i.id === id).map(({ kind, key, value }) => ({ kind, key, value })); }
export async function applyOps(id, ops) {
  for (const o of ops) {
    const k = [id, o.kind, o.key].join("|");
    if (o.value === null) items.delete(k); else items.set(k, { id, ...o });
  }
}

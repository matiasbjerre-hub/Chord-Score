// Brugere og deres gemte ting i Neon. Alle opslag på gemte ting er bundet til ét bruger-id,
// så brugerne aldrig kan se eller ændre hinandens. Skemaet står i db/schema.sql.
import crypto from "node:crypto";
import { neon } from "@neondatabase/serverless";

let client;
function db() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL mangler.");
  return (client ||= neon(process.env.DATABASE_URL));
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // uden I/O/0/1 — svære at kende fra hinanden

export async function createUser(name) {
  const code = Array.from({ length: 8 }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join("");
  const [user] = await db()`insert into app_users (name, code) values (${name}, ${code}) returning id, name, code`;
  return user;
}

export async function getUserByCode(code) {
  return (await db()`select id, name, code from app_users where code = ${code}`)[0] || null;
}

export async function getUser(userId) {
  return (await db()`select id, name, code from app_users where id = ${userId}`)[0] || null;
}

export async function getItems(userId) {
  return db()`select kind, key, value from user_items where user_id = ${userId} order by updated_at, key`;
}

// ops: [{kind, key, value}] — value === null sletter.
export async function applyOps(userId, ops) {
  const sql = db();
  const rows = JSON.stringify(ops.filter((o) => o.value !== null));
  const gone = JSON.stringify(ops.filter((o) => o.value === null));
  await sql.transaction([
    sql`delete from user_items u using jsonb_to_recordset(${gone}::jsonb) as g(kind text, key text)
        where u.user_id = ${userId} and u.kind = g.kind and u.key = g.key`,
    sql`insert into user_items (user_id, kind, key, value)
        select ${userId}::uuid, kind, key, value from jsonb_to_recordset(${rows}::jsonb) as r(kind text, key text, value jsonb)
        on conflict (user_id, kind, key) do update set value = excluded.value, updated_at = now()`,
  ]);
}

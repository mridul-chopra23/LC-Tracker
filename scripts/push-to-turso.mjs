#!/usr/bin/env node
/**
 * One-time copy of the local database (data/lc-tracker.db) into Turso.
 * Needs TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in .env.local.
 * Usage:
 *   npm run db:push
 *
 * The local file is only read. Login sessions are not copied, so sign in again on the live site.
 */
import { existsSync } from "fs";
import path from "path";
import { createClient } from "@libsql/client";

const DB_PATH = path.join(process.cwd(), "data", "lc-tracker.db");
const CHUNK_SIZE = 500;
// Order matters: users before the rows that reference them.
const TABLES = ["problems", "settings", "users", "oauth_accounts", "user_settings", "attempts"];

async function main() {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  if (!url) throw new Error("Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in .env.local first.");
  if (!existsSync(DB_PATH)) throw new Error(`No local database at ${DB_PATH}`);

  const local = createClient({ url: `file:${DB_PATH}` });
  const remote = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN?.trim() || undefined });

  const schema = await local.execute(
    "SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type = 'index'"
  );
  await remote.batch(
    schema.rows.map((r) =>
      String(r.sql).replace(/^CREATE (TABLE|INDEX) (?!IF NOT EXISTS)/i, "CREATE $1 IF NOT EXISTS ")
    ),
    "write"
  );

  const users = await remote.execute("SELECT COUNT(*) AS n FROM users");
  if (Number(users.rows[0].n) > 0) {
    throw new Error(
      "The Turso database already has accounts, so nothing was copied (this avoids overwriting live data)."
    );
  }

  const accountStatements = [];
  for (const table of TABLES) {
    const { columns, rows } = await local.execute(`SELECT * FROM ${table}`);
    const sql = `INSERT OR REPLACE INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`;
    const statements = rows.map((row) => ({ sql, args: columns.map((c) => row[c]) }));
    if (table === "problems") {
      for (let i = 0; i < statements.length; i += CHUNK_SIZE) {
        await remote.batch(statements.slice(i, i + CHUNK_SIZE), "write");
      }
    } else {
      accountStatements.push(...statements);
    }
    console.log(`${table}: ${rows.length}`);
  }
  // Accounts and attempts go in together, so a failure can't leave them half-copied.
  await remote.batch(accountStatements, "write");
  console.log("Done. Your local data is now in Turso.");
}

main().catch((err) => {
  console.error("Copy failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});

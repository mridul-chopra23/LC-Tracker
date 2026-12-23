import { existsSync, mkdirSync, readFileSync } from "fs";
import path from "path";
import type { Client, InValue, ResultSet } from "@libsql/client";
import { createSeedData, DEFAULT_SETTINGS } from "@/data/seed";
import type { Attempt, ChartSettings } from "@/lib/types";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "lc-tracker.db");
const LEGACY_JSON_PATH = path.join(DATA_DIR, "store.json");

export type Row = Record<string, unknown>;
export interface Statement {
  sql: string;
  args?: InValue[];
}

/** Small async wrapper so callers don't depend on the libSQL client directly. */
export interface Db {
  get(sql: string, ...args: InValue[]): Promise<Row | undefined>;
  all(sql: string, ...args: InValue[]): Promise<Row[]>;
  run(sql: string, ...args: InValue[]): Promise<ResultSet>;
  /** Runs all statements in order in one write transaction: all succeed or none do. */
  batch(statements: Statement[]): Promise<ResultSet[]>;
}

const globalForDb = globalThis as unknown as {
  __lcTrackerLibsql?: Promise<Db>;
};

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL,
    email TEXT,
    avatar_url TEXT,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS oauth_accounts (
    provider TEXT NOT NULL,
    provider_account_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    email TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (provider, provider_account_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_oauth_user ON oauth_accounts(user_id)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS user_settings (
    user_id TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (user_id, key),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS attempts (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    date TEXT NOT NULL,
    duration_seconds INTEGER NOT NULL,
    difficulty TEXT NOT NULL CHECK (difficulty IN ('Easy', 'Medium', 'Hard')),
    title TEXT NOT NULL,
    problem_number INTEGER,
    slug TEXT,
    remarks TEXT NOT NULL DEFAULT '',
    solved INTEGER NOT NULL DEFAULT 0,
    tags TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_attempts_date ON attempts(date)`,
  `CREATE INDEX IF NOT EXISTS idx_attempts_problem_number ON attempts(problem_number)`,
  `CREATE TABLE IF NOT EXISTS problems (
    frontend_id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    title_slug TEXT NOT NULL UNIQUE,
    difficulty TEXT NOT NULL CHECK (difficulty IN ('Easy', 'Medium', 'Hard')),
    topics TEXT NOT NULL DEFAULT '[]',
    ac_rate REAL,
    is_paid_only INTEGER NOT NULL DEFAULT 0,
    accepted_count INTEGER,
    submission_count INTEGER,
    synced_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_problems_difficulty ON problems(difficulty)`,
  `CREATE INDEX IF NOT EXISTS idx_problems_title ON problems(title)`,
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sync_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    status TEXT NOT NULL,
    problem_count INTEGER NOT NULL DEFAULT 0,
    total_count INTEGER NOT NULL DEFAULT 0,
    backfilled_attempts INTEGER NOT NULL DEFAULT 0,
    error TEXT
  )`,
];

/** Turso when TURSO_DATABASE_URL is set, otherwise a local SQLite file. */
async function openClient(): Promise<Client> {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  if (url) {
    // The /web build is pure HTTP, so serverless hosts never load the native SQLite module.
    const { createClient } = await import("@libsql/client/web");
    return createClient({
      url,
      authToken: process.env.TURSO_AUTH_TOKEN?.trim() || undefined,
      // Keep Next.js from ever caching database responses.
      fetch: (input: Request) => fetch(input, { cache: "no-store" }),
    });
  }

  if (process.env.VERCEL) {
    throw new Error(
      "TURSO_DATABASE_URL is not set. Add TURSO_DATABASE_URL and TURSO_AUTH_TOKEN to the Vercel project's environment variables."
    );
  }

  mkdirSync(DATA_DIR, { recursive: true });
  const { createClient } = await import("@libsql/client");
  const client = createClient({ url: `file:${DB_PATH}` });
  await client.execute("PRAGMA journal_mode = WAL");
  return client;
}

function wrapClient(client: Client): Db {
  return {
    async get(sql, ...args) {
      return (await client.execute({ sql, args })).rows[0];
    },
    async all(sql, ...args) {
      return (await client.execute({ sql, args })).rows;
    },
    run(sql, ...args) {
      return client.execute({ sql, args });
    },
    async batch(statements) {
      if (statements.length === 0) return [];
      return client.batch(
        statements.map(({ sql, args }) => ({ sql, args: args ?? [] })),
        "write"
      );
    },
  };
}

async function initSchema(db: Db) {
  await db.batch(SCHEMA.map((sql) => ({ sql })));

  // Migrations for databases created before these columns existed.
  const added: [table: string, column: string, type: string][] = [
    ["attempts", "user_id", "TEXT"],
    ["users", "email", "TEXT"],
    ["users", "avatar_url", "TEXT"],
    ["sync_logs", "total_count", "INTEGER NOT NULL DEFAULT 0"],
    ["problems", "accepted_count", "INTEGER"],
    ["problems", "submission_count", "INTEGER"],
  ];
  const columns = await db.all(`
    SELECT m.name AS tbl, c.name AS col
    FROM sqlite_master m, pragma_table_info(m.name) c
    WHERE m.type = 'table' AND m.name IN ('attempts', 'users', 'sync_logs', 'problems')
  `);
  const present = new Set(columns.map((r) => `${r.tbl}.${r.col}`));
  for (const [table, column, type] of added) {
    if (present.has(`${table}.${column}`)) continue;
    try {
      await db.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    } catch (err) {
      // Another server instance may have added it at the same moment.
      if (!String(err).includes("duplicate column")) throw err;
    }
  }
  await db.run(
    "CREATE INDEX IF NOT EXISTS idx_attempts_user_date ON attempts(user_id, date)"
  );
}

function loadInitialData(): { attempts: Attempt[]; settings: ChartSettings } {
  const seed = createSeedData();
  // Preserve any edits already saved in the previous JSON store if it exists.
  if (existsSync(LEGACY_JSON_PATH)) {
    try {
      const raw = JSON.parse(readFileSync(LEGACY_JSON_PATH, "utf-8")) as {
        attempts?: Attempt[];
        settings?: Partial<ChartSettings>;
      };
      return {
        attempts:
          Array.isArray(raw.attempts) && raw.attempts.length > 0
            ? raw.attempts
            : seed.attempts,
        settings: { ...DEFAULT_SETTINGS, ...(raw.settings ?? {}) },
      };
    } catch {
      // Unreadable legacy file: fall through to the seed data.
    }
  }
  return { attempts: seed.attempts, settings: seed.settings };
}

async function migrateInitialData(db: Db) {
  const counts = await db.get(`
    SELECT
      (SELECT COUNT(*) FROM attempts) AS attempts,
      (SELECT COUNT(*) FROM settings) AS settings,
      (SELECT COUNT(*) FROM users) AS users
  `);
  // Only seed legacy Excel rows on a brand-new database with zero users yet;
  // the first account created will automatically claim them.
  const needAttempts = Number(counts?.attempts) === 0 && Number(counts?.users) === 0;
  const needSettings = Number(counts?.settings) === 0;
  if (!needAttempts && !needSettings) return;

  const { attempts, settings } = loadInitialData();
  const statements: Statement[] = [];

  if (needAttempts) {
    for (const a of attempts) {
      statements.push({
        sql: `
          INSERT OR IGNORE INTO attempts (
            id, user_id, date, duration_seconds, difficulty, title, problem_number,
            slug, remarks, solved, tags, created_at, updated_at
          ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        args: [
          a.id,
          a.date,
          Math.max(0, Math.round(a.durationSeconds)),
          a.difficulty,
          a.title,
          a.problemNumber ?? null,
          a.slug ?? null,
          a.remarks ?? "",
          a.solved ? 1 : 0,
          JSON.stringify(Array.isArray(a.tags) ? a.tags : []),
          a.createdAt,
          a.updatedAt,
        ],
      });
    }
  }

  if (needSettings) {
    for (const key of [
      "easyGoalMins",
      "mediumGoalMins",
      "hardGoalMins",
      "yAxisCapMins",
    ] as const) {
      statements.push({
        sql: "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
        args: [key, String(settings[key])],
      });
    }
  }

  await db.batch(statements);
}

/** Connects and prepares the schema once per server instance. */
export function getDb(): Promise<Db> {
  if (!globalForDb.__lcTrackerLibsql) {
    const opening = (async () => {
      const db = wrapClient(await openClient());
      await initSchema(db);
      await migrateInitialData(db);
      return db;
    })();
    globalForDb.__lcTrackerLibsql = opening;
    // Let the next request retry if the database was briefly unreachable.
    opening.catch(() => {
      globalForDb.__lcTrackerLibsql = undefined;
    });
  }
  return globalForDb.__lcTrackerLibsql;
}

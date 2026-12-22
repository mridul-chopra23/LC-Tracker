import { mkdirSync, readFileSync, existsSync } from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import { createSeedData, DEFAULT_SETTINGS } from "@/data/seed";
import type { Attempt, ChartSettings } from "@/lib/types";

const DATA_DIR = path.join(process.cwd(), "data");
export const DB_PATH = path.join(DATA_DIR, "lc-tracker.db");
const LEGACY_JSON_PATH = path.join(DATA_DIR, "store.json");

const globalForDb = globalThis as unknown as {
  __lcTrackerDb?: DatabaseSync;
};

function hasColumn(db: DatabaseSync, table: string, column: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all();
  return rows.some((r) => String(r.name) === column);
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      email TEXT,
      avatar_url TEXT,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS oauth_accounts (
      provider TEXT NOT NULL,
      provider_account_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      email TEXT,
      created_at TEXT NOT NULL,
      PRIMARY KEY (provider, provider_account_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_oauth_user ON oauth_accounts(user_id);

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id TEXT NOT NULL,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      PRIMARY KEY (user_id, key),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS attempts (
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
    );

    CREATE INDEX IF NOT EXISTS idx_attempts_date ON attempts(date);
    CREATE INDEX IF NOT EXISTS idx_attempts_problem_number ON attempts(problem_number);

    CREATE TABLE IF NOT EXISTS problems (
      frontend_id INTEGER PRIMARY KEY,
      title TEXT NOT NULL,
      title_slug TEXT NOT NULL UNIQUE,
      difficulty TEXT NOT NULL CHECK (difficulty IN ('Easy', 'Medium', 'Hard')),
      topics TEXT NOT NULL DEFAULT '[]',
      ac_rate REAL,
      is_paid_only INTEGER NOT NULL DEFAULT 0,
      synced_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_problems_difficulty ON problems(difficulty);
    CREATE INDEX IF NOT EXISTS idx_problems_title ON problems(title);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      status TEXT NOT NULL,
      problem_count INTEGER NOT NULL DEFAULT 0,
      backfilled_attempts INTEGER NOT NULL DEFAULT 0,
      error TEXT
    );
  `);

  // Seamless migration for existing single-user databases created before user_id existed.
  if (!hasColumn(db, "attempts", "user_id")) {
    db.exec("ALTER TABLE attempts ADD COLUMN user_id TEXT;");
  }
  if (!hasColumn(db, "users", "email")) {
    db.exec("ALTER TABLE users ADD COLUMN email TEXT;");
  }
  if (!hasColumn(db, "users", "avatar_url")) {
    db.exec("ALTER TABLE users ADD COLUMN avatar_url TEXT;");
  }
  db.exec(
    "CREATE INDEX IF NOT EXISTS idx_attempts_user_date ON attempts(user_id, date);"
  );
}

function migrateInitialData(db: DatabaseSync) {
  const attemptCountRow = db
    .prepare("SELECT COUNT(*) AS count FROM attempts")
    .get() as { count: number } | undefined;
  const settingsCountRow = db
    .prepare("SELECT COUNT(*) AS count FROM settings")
    .get() as { count: number } | undefined;

  if ((attemptCountRow?.count ?? 0) > 0 && (settingsCountRow?.count ?? 0) > 0) {
    return;
  }

  let seedAttempts: Attempt[];
  let seedSettings: ChartSettings;

  // Preserve any edits already saved in the previous JSON store if it exists.
  if (existsSync(LEGACY_JSON_PATH)) {
    try {
      const raw = JSON.parse(readFileSync(LEGACY_JSON_PATH, "utf-8")) as {
        attempts?: Attempt[];
        settings?: Partial<ChartSettings>;
      };
      seedAttempts =
        Array.isArray(raw.attempts) && raw.attempts.length > 0
          ? raw.attempts
          : createSeedData().attempts;
      seedSettings = { ...DEFAULT_SETTINGS, ...(raw.settings ?? {}) };
    } catch {
      const seed = createSeedData();
      seedAttempts = seed.attempts;
      seedSettings = seed.settings;
    }
  } else {
    const seed = createSeedData();
    seedAttempts = seed.attempts;
    seedSettings = seed.settings;
  }

  if ((attemptCountRow?.count ?? 0) === 0) {
    const userCount = (
      db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number }
    ).count;
    // Only seed legacy Excel rows on a brand-new database with zero users yet;
    // the first account created will automatically claim them.
    if (userCount === 0) {
      const insertAttempt = db.prepare(`
        INSERT OR IGNORE INTO attempts (
          id, user_id, date, duration_seconds, difficulty, title, problem_number,
          slug, remarks, solved, tags, created_at, updated_at
        ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      db.exec("BEGIN");
      try {
        for (const a of seedAttempts) {
          insertAttempt.run(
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
            a.updatedAt
          );
        }
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    }
  }

  if ((settingsCountRow?.count ?? 0) === 0) {
    const upsertSetting = db.prepare(
      "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)"
    );
    upsertSetting.run("easyGoalMins", String(seedSettings.easyGoalMins));
    upsertSetting.run("mediumGoalMins", String(seedSettings.mediumGoalMins));
    upsertSetting.run("hardGoalMins", String(seedSettings.hardGoalMins));
    upsertSetting.run("yAxisCapMins", String(seedSettings.yAxisCapMins));
  }
}

export function getDb(): DatabaseSync {
  const existing = globalForDb.__lcTrackerDb;
  if (existing) {
    // Re-ensure new tables/columns exist across Next.js dev hot-reloads
    initSchema(existing);
    return existing;
  }

  mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  initSchema(db);
  migrateInitialData(db);
  globalForDb.__lcTrackerDb = db;
  return db;
}

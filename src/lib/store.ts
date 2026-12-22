import crypto from "crypto";
import { createSeedData, DEFAULT_SETTINGS } from "@/data/seed";
import { getDb } from "@/lib/db";
import { parseTitleMeta } from "@/lib/duration";
import type {
  Attempt,
  AttemptInput,
  ChartSettings,
  Difficulty,
  QuestionBankItem,
  QuestionBankStats,
  StoreData,
  SyncLogEntry,
} from "@/lib/types";

function parseJsonArray(raw: unknown): string[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

function rowToAttempt(row: Record<string, unknown>): Attempt {
  return {
    id: String(row.id),
    date: String(row.date),
    durationSeconds: Number(row.duration_seconds ?? 0),
    difficulty: String(row.difficulty) as Difficulty,
    title: String(row.title),
    problemNumber:
      row.problem_number === null || row.problem_number === undefined
        ? null
        : Number(row.problem_number),
    slug: row.slug ? String(row.slug) : null,
    remarks: String(row.remarks ?? ""),
    solved: Number(row.solved) === 1,
    tags: parseJsonArray(row.tags),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function rowToProblem(row: Record<string, unknown>): QuestionBankItem {
  return {
    frontendId: Number(row.frontend_id),
    title: String(row.title),
    titleSlug: String(row.title_slug),
    difficulty: String(row.difficulty) as Difficulty,
    isPaidOnly: Number(row.is_paid_only) === 1,
    acRate:
      row.ac_rate === null || row.ac_rate === undefined ? null : Number(row.ac_rate),
    topics: parseJsonArray(row.topics),
    syncedAt: String(row.synced_at),
  };
}

function getMetaSetting(key: string): string | null {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM settings WHERE key = ?")
    .get(key) as { value?: string } | undefined;
  return row?.value ?? null;
}

export function setMetaSetting(key: string, value: string): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, value);
}

function getUserSetting(userId: string, key: string): string | null {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = ?")
    .get(userId, key) as { value?: string } | undefined;
  return row?.value ?? null;
}

function setUserSetting(userId: string, key: string, value: string): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO user_settings (user_id, key, value) VALUES (?, ?, ?)
    ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value
  `).run(userId, key, value);
}

// ---------------------------------------------------------------------------
// Attempts & Settings (strictly scoped by userId)
// ---------------------------------------------------------------------------

export async function listAttempts(userId: string): Promise<Attempt[]> {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT * FROM attempts WHERE user_id = ? ORDER BY date ASC, created_at ASC"
    )
    .all(userId);
  return rows.map(rowToAttempt);
}

export async function getSettings(userId: string): Promise<ChartSettings> {
  const easy = Number(getUserSetting(userId, "easyGoalMins"));
  const med = Number(getUserSetting(userId, "mediumGoalMins"));
  const hard = Number(getUserSetting(userId, "hardGoalMins"));
  const cap = Number(getUserSetting(userId, "yAxisCapMins"));
  return {
    easyGoalMins:
      Number.isFinite(easy) && easy > 0 ? easy : DEFAULT_SETTINGS.easyGoalMins,
    mediumGoalMins:
      Number.isFinite(med) && med > 0 ? med : DEFAULT_SETTINGS.mediumGoalMins,
    hardGoalMins:
      Number.isFinite(hard) && hard > 0 ? hard : DEFAULT_SETTINGS.hardGoalMins,
    yAxisCapMins:
      Number.isFinite(cap) && cap > 0 ? cap : DEFAULT_SETTINGS.yAxisCapMins,
  };
}

export async function readStore(userId: string): Promise<StoreData> {
  const attempts = await listAttempts(userId);
  const settings = await getSettings(userId);
  const stats = getQuestionBankStats();
  return {
    attempts,
    settings,
    meta: {
      version: 3,
      lastQuestionBankSync: stats.lastSyncedAt,
      questionBankCount: stats.totalProblems,
    },
  };
}

export async function createAttempt(
  userId: string,
  input: AttemptInput
): Promise<Attempt> {
  const db = getDb();
  const now = new Date().toISOString();
  const parsedMeta = parseTitleMeta(input.title);
  const problemNumber =
    input.problemNumber !== undefined ? input.problemNumber : parsedMeta.problemNumber;

  const bankMatch =
    problemNumber !== null ? getProblemByNumber(problemNumber) : null;

  const slug = input.slug ?? bankMatch?.titleSlug ?? parsedMeta.slug;
  const tags =
    input.tags !== undefined && input.tags.length > 0
      ? input.tags
      : bankMatch?.topics ?? [];

  const attempt: Attempt = {
    id: crypto.randomUUID(),
    date: input.date,
    durationSeconds: Math.max(0, Math.round(input.durationSeconds)),
    difficulty: input.difficulty,
    title: input.title.trim(),
    problemNumber,
    slug,
    remarks: (input.remarks ?? "").trim(),
    solved: Boolean(input.solved),
    tags,
    createdAt: now,
    updatedAt: now,
  };

  db.prepare(`
    INSERT INTO attempts (
      id, user_id, date, duration_seconds, difficulty, title, problem_number,
      slug, remarks, solved, tags, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    attempt.id,
    userId,
    attempt.date,
    attempt.durationSeconds,
    attempt.difficulty,
    attempt.title,
    attempt.problemNumber,
    attempt.slug,
    attempt.remarks,
    attempt.solved ? 1 : 0,
    JSON.stringify(attempt.tags),
    attempt.createdAt,
    attempt.updatedAt
  );

  return attempt;
}

export async function updateAttempt(
  userId: string,
  id: string,
  patch: Partial<AttemptInput>
): Promise<Attempt | null> {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM attempts WHERE id = ? AND user_id = ?")
    .get(id, userId);
  if (!row) return null;

  const existing = rowToAttempt(row);
  const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
  const parsedMeta = parseTitleMeta(nextTitle);
  const nextProblemNumber =
    patch.problemNumber !== undefined
      ? patch.problemNumber
      : patch.title !== undefined
      ? parsedMeta.problemNumber
      : existing.problemNumber;

  const bankMatch =
    nextProblemNumber !== null ? getProblemByNumber(nextProblemNumber) : null;

  const nextSlug =
    patch.slug !== undefined
      ? patch.slug
      : patch.title !== undefined || patch.problemNumber !== undefined
      ? bankMatch?.titleSlug ?? parsedMeta.slug
      : existing.slug;

  const nextTags =
    patch.tags !== undefined
      ? patch.tags
      : existing.tags.length > 0
      ? existing.tags
      : bankMatch?.topics ?? [];

  const updated: Attempt = {
    ...existing,
    date: patch.date ?? existing.date,
    durationSeconds:
      patch.durationSeconds !== undefined
        ? Math.max(0, Math.round(patch.durationSeconds))
        : existing.durationSeconds,
    difficulty: patch.difficulty ?? existing.difficulty,
    title: nextTitle,
    problemNumber: nextProblemNumber,
    slug: nextSlug,
    remarks: patch.remarks !== undefined ? patch.remarks.trim() : existing.remarks,
    solved: patch.solved !== undefined ? Boolean(patch.solved) : existing.solved,
    tags: nextTags,
    updatedAt: new Date().toISOString(),
  };

  db.prepare(`
    UPDATE attempts SET
      date = ?,
      duration_seconds = ?,
      difficulty = ?,
      title = ?,
      problem_number = ?,
      slug = ?,
      remarks = ?,
      solved = ?,
      tags = ?,
      updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(
    updated.date,
    updated.durationSeconds,
    updated.difficulty,
    updated.title,
    updated.problemNumber,
    updated.slug,
    updated.remarks,
    updated.solved ? 1 : 0,
    JSON.stringify(updated.tags),
    updated.updatedAt,
    id,
    userId
  );

  return updated;
}

export async function deleteAttempt(userId: string, id: string): Promise<boolean> {
  const db = getDb();
  const res = db
    .prepare("DELETE FROM attempts WHERE id = ? AND user_id = ?")
    .run(id, userId);
  return res.changes > 0;
}

export async function updateSettings(
  userId: string,
  patch: Partial<ChartSettings>
): Promise<ChartSettings> {
  const current = await getSettings(userId);
  const next: ChartSettings = {
    easyGoalMins:
      patch.easyGoalMins !== undefined
        ? Math.max(1, patch.easyGoalMins)
        : current.easyGoalMins,
    mediumGoalMins:
      patch.mediumGoalMins !== undefined
        ? Math.max(1, patch.mediumGoalMins)
        : current.mediumGoalMins,
    hardGoalMins:
      patch.hardGoalMins !== undefined
        ? Math.max(1, patch.hardGoalMins)
        : current.hardGoalMins,
    yAxisCapMins:
      patch.yAxisCapMins !== undefined
        ? Math.max(10, patch.yAxisCapMins)
        : current.yAxisCapMins,
  };

  setUserSetting(userId, "easyGoalMins", String(next.easyGoalMins));
  setUserSetting(userId, "mediumGoalMins", String(next.mediumGoalMins));
  setUserSetting(userId, "hardGoalMins", String(next.hardGoalMins));
  setUserSetting(userId, "yAxisCapMins", String(next.yAxisCapMins));
  return next;
}

export async function replaceAttempts(
  userId: string,
  inputs: AttemptInput[],
  mode: "replace" | "append" = "append"
): Promise<Attempt[]> {
  const db = getDb();
  const now = new Date().toISOString();

  db.exec("BEGIN");
  try {
    if (mode === "replace") {
      db.prepare("DELETE FROM attempts WHERE user_id = ?").run(userId);
    }

    const insert = db.prepare(`
      INSERT INTO attempts (
        id, user_id, date, duration_seconds, difficulty, title, problem_number,
        slug, remarks, solved, tags, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    inputs.forEach((input, idx) => {
      const parsedMeta = parseTitleMeta(input.title);
      const problemNumber =
        input.problemNumber !== undefined ? input.problemNumber : parsedMeta.problemNumber;
      const bankMatch =
        problemNumber !== null ? getProblemByNumber(problemNumber) : null;
      const tags =
        input.tags && input.tags.length > 0 ? input.tags : bankMatch?.topics ?? [];
      insert.run(
        crypto.randomUUID(),
        userId,
        input.date,
        Math.max(0, Math.round(input.durationSeconds)),
        input.difficulty,
        input.title.trim(),
        problemNumber,
        input.slug ?? bankMatch?.titleSlug ?? parsedMeta.slug,
        (input.remarks ?? "").trim(),
        input.solved ? 1 : 0,
        JSON.stringify(tags),
        `${input.date}T12:${String(idx % 60).padStart(2, "0")}:00.000Z`,
        now
      );
    });

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return listAttempts(userId);
}

export async function resetToSeed(userId: string): Promise<StoreData> {
  const seed = createSeedData();
  const db = getDb();

  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM attempts WHERE user_id = ?").run(userId);
    const insert = db.prepare(`
      INSERT INTO attempts (
        id, user_id, date, duration_seconds, difficulty, title, problem_number,
        slug, remarks, solved, tags, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const a of seed.attempts) {
      const bankMatch =
        a.problemNumber !== null ? getProblemByNumber(a.problemNumber) : null;
      // Namespace ID per user so multiple users can independently load sample data
      insert.run(
        crypto.randomUUID(),
        userId,
        a.date,
        a.durationSeconds,
        a.difficulty,
        a.title,
        a.problemNumber,
        bankMatch?.titleSlug ?? a.slug,
        a.remarks,
        a.solved ? 1 : 0,
        JSON.stringify(bankMatch?.topics ?? []),
        a.createdAt,
        a.updatedAt
      );
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  await updateSettings(userId, seed.settings);
  return readStore(userId);
}

// ---------------------------------------------------------------------------
// Question Bank (SQLite)
// ---------------------------------------------------------------------------

export function getProblemByNumber(frontendId: number): QuestionBankItem | null {
  if (!Number.isInteger(frontendId) || frontendId <= 0) return null;
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM problems WHERE frontend_id = ?")
    .get(frontendId);
  return row ? rowToProblem(row) : null;
}

export function upsertProblems(items: QuestionBankItem[]): number {
  if (items.length === 0) return 0;
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO problems (
      frontend_id, title, title_slug, difficulty, topics, ac_rate, is_paid_only, synced_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(frontend_id) DO UPDATE SET
      title = excluded.title,
      title_slug = excluded.title_slug,
      difficulty = excluded.difficulty,
      topics = excluded.topics,
      ac_rate = excluded.ac_rate,
      is_paid_only = excluded.is_paid_only,
      synced_at = excluded.synced_at
  `);

  db.exec("BEGIN");
  try {
    for (const p of items) {
      stmt.run(
        p.frontendId,
        p.title,
        p.titleSlug,
        p.difficulty,
        JSON.stringify(p.topics),
        p.acRate,
        p.isPaidOnly ? 1 : 0,
        p.syncedAt
      );
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return items.length;
}

export function searchProblems(params: {
  q?: string;
  difficulty?: string;
  topic?: string;
  limit?: number;
  offset?: number;
}): { problems: QuestionBankItem[]; total: number } {
  const db = getDb();
  const where: string[] = [];
  const args: unknown[] = [];

  const q = params.q?.trim();
  if (q) {
    if (/^\d+$/.test(q)) {
      where.push("(frontend_id = ? OR CAST(frontend_id AS TEXT) LIKE ? OR LOWER(title) LIKE ?)");
      args.push(Number(q), `${q}%`, `%${q.toLowerCase()}%`);
    } else {
      const like = `%${q.toLowerCase()}%`;
      where.push("(LOWER(title) LIKE ? OR LOWER(title_slug) LIKE ? OR LOWER(topics) LIKE ?)");
      args.push(like, like, like);
    }
  }

  if (params.difficulty && ["Easy", "Medium", "Hard"].includes(params.difficulty)) {
    where.push("difficulty = ?");
    args.push(params.difficulty);
  }

  if (params.topic && params.topic.trim()) {
    where.push("topics LIKE ?");
    args.push(`%"${params.topic.trim()}"%`);
  }

  const clause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const countRow = db
    .prepare(`SELECT COUNT(*) AS count FROM problems ${clause}`)
    .get(...args) as { count: number } | undefined;

  const limit = Math.min(200, Math.max(1, params.limit ?? 50));
  const offset = Math.max(0, params.offset ?? 0);

  let orderBy = "ORDER BY frontend_id ASC";
  const orderArgs: unknown[] = [];
  if (q && !/^\d+$/.test(q)) {
    const lower = q.toLowerCase();
    orderBy = `ORDER BY
      CASE
        WHEN LOWER(title) = ? THEN 0
        WHEN LOWER(title) LIKE ? THEN 1
        WHEN LOWER(title) LIKE ? THEN 2
        ELSE 3
      END,
      frontend_id ASC`;
    orderArgs.push(lower, `${lower}%`, `%${lower}%`);
  }

  const rows = db
    .prepare(
      `SELECT * FROM problems ${clause} ${orderBy} LIMIT ? OFFSET ?`
    )
    .all(...args, ...orderArgs, limit, offset);

  return {
    problems: rows.map(rowToProblem),
    total: countRow?.count ?? 0,
  };
}

export function listAllTopics(): string[] {
  const db = getDb();
  const rows = db.prepare("SELECT topics FROM problems").all();
  const set = new Set<string>();
  for (const row of rows) {
    for (const topic of parseJsonArray(row.topics)) {
      set.add(topic);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function getQuestionBankStats(): QuestionBankStats {
  const db = getDb();
  const row = db
    .prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN difficulty = 'Easy' THEN 1 ELSE 0 END) AS easy_count,
        SUM(CASE WHEN difficulty = 'Medium' THEN 1 ELSE 0 END) AS medium_count,
        SUM(CASE WHEN difficulty = 'Hard' THEN 1 ELSE 0 END) AS hard_count,
        MAX(synced_at) AS max_synced_at
      FROM problems
    `)
    .get() as Record<string, unknown> | undefined;

  const topics = listAllTopics();
  const lastSyncMeta = getMetaSetting("lastQuestionBankSync");

  return {
    totalProblems: Number(row?.total ?? 0),
    easyCount: Number(row?.easy_count ?? 0),
    mediumCount: Number(row?.medium_count ?? 0),
    hardCount: Number(row?.hard_count ?? 0),
    topicCount: topics.length,
    lastSyncedAt: lastSyncMeta ?? (row?.max_synced_at ? String(row.max_synced_at) : null),
  };
}

/** Backfill topics & canonical slug on existing attempts matching the Question Bank. */
export function backfillAttemptTopicsFromBank(): number {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT a.id, a.tags, a.slug, p.topics AS bank_topics, p.title_slug AS bank_slug
      FROM attempts a
      INNER JOIN problems p ON a.problem_number = p.frontend_id
    `)
    .all();

  const update = db.prepare(
    "UPDATE attempts SET tags = ?, slug = ?, updated_at = ? WHERE id = ?"
  );
  const now = new Date().toISOString();
  let updatedCount = 0;

  db.exec("BEGIN");
  try {
    for (const row of rows) {
      const existingTags = parseJsonArray(row.tags);
      const bankTags = parseJsonArray(row.bank_topics);
      const nextTags = existingTags.length > 0 ? existingTags : bankTags;
      const nextSlug = row.bank_slug ? String(row.bank_slug) : (row.slug ? String(row.slug) : null);

      const changed =
        JSON.stringify(existingTags) !== JSON.stringify(nextTags) ||
        (row.slug ? String(row.slug) : null) !== nextSlug;

      if (changed) {
        update.run(JSON.stringify(nextTags), nextSlug, now, String(row.id));
        updatedCount += 1;
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return updatedCount;
}

export function startSyncLog(startedAt: string): number {
  const db = getDb();
  const res = db
    .prepare(
      "INSERT INTO sync_logs (started_at, status, problem_count, backfilled_attempts) VALUES (?, 'running', 0, 0)"
    )
    .run(startedAt);
  return Number(res.lastInsertRowid);
}

export function finishSyncLog(
  id: number,
  params: {
    finishedAt: string;
    status: "success" | "error";
    problemCount: number;
    backfilledAttempts: number;
    error?: string | null;
  }
): void {
  const db = getDb();
  db.prepare(`
    UPDATE sync_logs SET
      finished_at = ?,
      status = ?,
      problem_count = ?,
      backfilled_attempts = ?,
      error = ?
    WHERE id = ?
  `).run(
    params.finishedAt,
    params.status,
    params.problemCount,
    params.backfilledAttempts,
    params.error ?? null,
    id
  );
}

export function getLatestSyncLog(): SyncLogEntry | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM sync_logs ORDER BY id DESC LIMIT 1")
    .get();
  if (!row) return null;
  return {
    id: Number(row.id),
    startedAt: String(row.started_at),
    finishedAt: row.finished_at ? String(row.finished_at) : null,
    status: String(row.status),
    problemCount: Number(row.problem_count ?? 0),
    backfilledAttempts: Number(row.backfilled_attempts ?? 0),
    error: row.error ? String(row.error) : null,
  };
}

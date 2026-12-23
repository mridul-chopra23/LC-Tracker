import crypto from "crypto";
import { createSeedData, DEFAULT_SETTINGS } from "@/data/seed";
import type { InValue } from "@libsql/client";
import { getDb, type Statement } from "@/lib/db";
import { estimateLevel } from "@/lib/level";
import { parseTitleMeta } from "@/lib/duration";
import type {
  Attempt,
  AttemptInput,
  ChartSettings,
  Difficulty,
  ProblemStatus,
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

function levelOf(problem: QuestionBankItem | null) {
  return problem ? estimateLevel(problem.difficulty, problem.acRate) : null;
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
    acceptedCount: row.accepted_count == null ? null : Number(row.accepted_count),
    submissionCount: row.submission_count == null ? null : Number(row.submission_count),
    topics: parseJsonArray(row.topics),
    syncedAt: String(row.synced_at),
  };
}

async function getMetaSetting(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.get("SELECT value FROM settings WHERE key = ?", key) as { value?: string } | undefined;
  return row?.value ?? null;
}

export async function setMetaSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.run(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `, key, value);
}

const INSERT_ATTEMPT_SQL = `
  INSERT INTO attempts (
    id, user_id, date, duration_seconds, difficulty, title, problem_number,
    slug, remarks, solved, tags, created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`;

function insertAttemptStatement(userId: string, a: Attempt): Statement {
  return {
    sql: INSERT_ATTEMPT_SQL,
    args: [
      a.id,
      userId,
      a.date,
      a.durationSeconds,
      a.difficulty,
      a.title,
      a.problemNumber,
      a.slug,
      a.remarks,
      a.solved ? 1 : 0,
      JSON.stringify(a.tags),
      a.createdAt,
      a.updatedAt,
    ],
  };
}

// ---------------------------------------------------------------------------
// Attempts & Settings (strictly scoped by userId)
// ---------------------------------------------------------------------------

export async function listAttempts(userId: string): Promise<Attempt[]> {
  const db = await getDb();
  const rows = await db.all(
    `
      SELECT a.*, p.difficulty AS bank_difficulty, p.ac_rate AS bank_ac_rate
      FROM attempts a
      LEFT JOIN problems p ON p.frontend_id = a.problem_number
      WHERE a.user_id = ?
      ORDER BY a.date ASC, a.created_at ASC
    `,
    userId
  );
  return rows.map((row) => ({
    ...rowToAttempt(row),
    level:
      row.bank_difficulty && row.bank_ac_rate !== null
        ? estimateLevel(row.bank_difficulty as Difficulty, Number(row.bank_ac_rate))
        : null,
  }));
}

export async function getSettings(userId: string): Promise<ChartSettings> {
  const db = await getDb();
  const rows = await db.all(
    "SELECT key, value FROM user_settings WHERE user_id = ?",
    userId
  );
  const saved = new Map(rows.map((r) => [String(r.key), Number(r.value)]));
  const easy = saved.get("easyGoalMins") ?? 0;
  const med = saved.get("mediumGoalMins") ?? 0;
  const hard = saved.get("hardGoalMins") ?? 0;
  const cap = saved.get("yAxisCapMins") ?? 0;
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
  const [attempts, settings, stats] = await Promise.all([
    listAttempts(userId),
    getSettings(userId),
    getQuestionBankStats(),
  ]);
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
  const db = await getDb();
  const now = new Date().toISOString();
  const parsedMeta = parseTitleMeta(input.title);
  const problemNumber =
    input.problemNumber !== undefined ? input.problemNumber : parsedMeta.problemNumber;

  const bankMatch =
    problemNumber !== null ? await getProblemByNumber(problemNumber) : null;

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
    level: levelOf(bankMatch),
    tags,
    createdAt: now,
    updatedAt: now,
  };

  const insert = insertAttemptStatement(userId, attempt);
  await db.run(insert.sql, ...(insert.args ?? []));

  return attempt;
}

export async function updateAttempt(
  userId: string,
  id: string,
  patch: Partial<AttemptInput>
): Promise<Attempt | null> {
  const db = await getDb();
  const row = await db.get("SELECT * FROM attempts WHERE id = ? AND user_id = ?", id, userId);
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
    nextProblemNumber !== null ? await getProblemByNumber(nextProblemNumber) : null;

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
    level: levelOf(bankMatch),
    tags: nextTags,
    updatedAt: new Date().toISOString(),
  };

  await db.run(`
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
  `, updated.date,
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
    userId);

  return updated;
}

export async function deleteAttempt(userId: string, id: string): Promise<boolean> {
  const db = await getDb();
  const res = await db.run("DELETE FROM attempts WHERE id = ? AND user_id = ?", id, userId);
  return res.rowsAffected > 0;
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

  const db = await getDb();
  await db.batch(
    Object.entries(next).map(([key, value]) => ({
      sql: `
        INSERT INTO user_settings (user_id, key, value) VALUES (?, ?, ?)
        ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value
      `,
      args: [userId, key, String(value)],
    }))
  );
  return next;
}

export async function replaceAttempts(
  userId: string,
  inputs: AttemptInput[],
  mode: "replace" | "append" = "append"
): Promise<Attempt[]> {
  const db = await getDb();
  const now = new Date().toISOString();

  const rows = inputs.map((input) => {
    const parsedMeta = parseTitleMeta(input.title);
    const problemNumber =
      input.problemNumber !== undefined ? input.problemNumber : parsedMeta.problemNumber;
    return { input, parsedMeta, problemNumber };
  });
  const bank = await getProblemsByNumbers(rows.map((r) => r.problemNumber));

  const statements: Statement[] = [];
  if (mode === "replace") {
    statements.push({ sql: "DELETE FROM attempts WHERE user_id = ?", args: [userId] });
  }
  rows.forEach(({ input, parsedMeta, problemNumber }, idx) => {
    const bankMatch = problemNumber !== null ? bank.get(problemNumber) : undefined;
    statements.push(
      insertAttemptStatement(userId, {
        id: crypto.randomUUID(),
        date: input.date,
        durationSeconds: Math.max(0, Math.round(input.durationSeconds)),
        difficulty: input.difficulty,
        title: input.title.trim(),
        problemNumber,
        slug: input.slug ?? bankMatch?.titleSlug ?? parsedMeta.slug,
        remarks: (input.remarks ?? "").trim(),
        solved: Boolean(input.solved),
        tags: input.tags && input.tags.length > 0 ? input.tags : bankMatch?.topics ?? [],
        createdAt: `${input.date}T12:${String(idx % 60).padStart(2, "0")}:00.000Z`,
        updatedAt: now,
      })
    );
  });
  await db.batch(statements);

  return listAttempts(userId);
}

export async function resetToSeed(userId: string): Promise<StoreData> {
  const seed = createSeedData();
  const db = await getDb();
  const bank = await getProblemsByNumbers(seed.attempts.map((a) => a.problemNumber));

  await db.batch([
    { sql: "DELETE FROM attempts WHERE user_id = ?", args: [userId] },
    ...seed.attempts.map((a) => {
      const bankMatch = a.problemNumber !== null ? bank.get(a.problemNumber) : undefined;
      return insertAttemptStatement(userId, {
        ...a,
        // Fresh ID per user so multiple users can independently load sample data
        id: crypto.randomUUID(),
        slug: bankMatch?.titleSlug ?? a.slug,
        tags: bankMatch?.topics ?? [],
      });
    }),
  ]);

  await updateSettings(userId, seed.settings);
  return readStore(userId);
}

// ---------------------------------------------------------------------------
// Question Bank (SQLite / Turso)
// ---------------------------------------------------------------------------

export async function getProblemByNumber(frontendId: number): Promise<QuestionBankItem | null> {
  if (!Number.isInteger(frontendId) || frontendId <= 0) return null;
  const db = await getDb();
  const row = await db.get("SELECT * FROM problems WHERE frontend_id = ?", frontendId);
  return row ? rowToProblem(row) : null;
}

async function getProblemsByNumbers(
  numbers: (number | null)[]
): Promise<Map<number, QuestionBankItem>> {
  const ids = [...new Set(numbers.filter((n): n is number => n !== null))];
  if (ids.length === 0) return new Map();
  const db = await getDb();
  const rows = await db.all(
    "SELECT * FROM problems WHERE frontend_id IN (SELECT value FROM json_each(?))",
    JSON.stringify(ids)
  );
  return new Map(rows.map((r) => [Number(r.frontend_id), rowToProblem(r)]));
}

export async function upsertProblems(items: QuestionBankItem[]): Promise<number> {
  if (items.length === 0) return 0;
  const db = await getDb();
  await db.batch(
    items.map((p) => ({
      sql: `
        INSERT INTO problems (
          frontend_id, title, title_slug, difficulty, topics, ac_rate, is_paid_only,
          accepted_count, submission_count, synced_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(frontend_id) DO UPDATE SET
          title = excluded.title,
          title_slug = excluded.title_slug,
          difficulty = excluded.difficulty,
          topics = excluded.topics,
          ac_rate = excluded.ac_rate,
          is_paid_only = excluded.is_paid_only,
          accepted_count = COALESCE(excluded.accepted_count, accepted_count),
          submission_count = COALESCE(excluded.submission_count, submission_count),
          synced_at = excluded.synced_at
      `,
      args: [
        p.frontendId,
        p.title,
        p.titleSlug,
        p.difficulty,
        JSON.stringify(p.topics),
        p.acRate,
        p.isPaidOnly ? 1 : 0,
        p.acceptedCount,
        p.submissionCount,
        p.syncedAt,
      ],
    }))
  );
  return items.length;
}

/** The whole question bank, for the coach to choose from. */
export async function listAllProblems(): Promise<QuestionBankItem[]> {
  const db = await getDb();
  const rows = await db.all("SELECT * FROM problems ORDER BY frontend_id ASC");
  return rows.map(rowToProblem);
}

const HAS_ATTEMPT_SQL =
  "EXISTS (SELECT 1 FROM attempts a WHERE a.user_id = ? AND a.problem_number = problems.frontend_id)";
const HAS_SOLVE_SQL =
  "EXISTS (SELECT 1 FROM attempts a WHERE a.user_id = ? AND a.problem_number = problems.frontend_id AND a.solved = 1)";

export async function searchProblems(params: {
  q?: string;
  /** Matches any of these; empty or omitted means every difficulty. */
  difficulties?: Difficulty[];
  /** Only problems with this status for the given user. */
  status?: { userId: string; value: ProblemStatus };
  topic?: string;
  limit?: number;
  offset?: number;
}): Promise<{ problems: QuestionBankItem[]; total: number }> {
  const db = await getDb();
  const where: string[] = [];
  const args: InValue[] = [];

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

  if (params.difficulties?.length) {
    where.push(`difficulty IN (${params.difficulties.map(() => "?").join(", ")})`);
    args.push(...params.difficulties);
  }

  if (params.status) {
    const { userId, value } = params.status;
    if (value === "todo") {
      where.push(`NOT ${HAS_ATTEMPT_SQL}`);
      args.push(userId);
    } else if (value === "solved") {
      where.push(HAS_SOLVE_SQL);
      args.push(userId);
    } else {
      where.push(`${HAS_ATTEMPT_SQL} AND NOT ${HAS_SOLVE_SQL}`);
      args.push(userId, userId);
    }
  }

  if (params.topic && params.topic.trim()) {
    where.push("topics LIKE ?");
    args.push(`%"${params.topic.trim()}"%`);
  }

  const clause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const countRow = await db.get(`SELECT COUNT(*) AS count FROM problems ${clause}`, ...args) as { count: number } | undefined;

  const limit = Math.min(200, Math.max(1, params.limit ?? 50));
  const offset = Math.max(0, params.offset ?? 0);

  let orderBy = "ORDER BY frontend_id ASC";
  const orderArgs: InValue[] = [];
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

  const rows = await db.all(`SELECT * FROM problems ${clause} ${orderBy} LIMIT ? OFFSET ?`, ...args, ...orderArgs, limit, offset);

  return {
    problems: rows.map(rowToProblem),
    total: countRow?.count ?? 0,
  };
}

export async function listAllTopics(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.all("SELECT DISTINCT j.value AS topic FROM problems, json_each(problems.topics) j");
  return rows
    .map((r) => String(r.topic))
    .filter((t) => t.trim().length > 0)
    .sort((a, b) => a.localeCompare(b));
}

export async function getQuestionBankStats(): Promise<QuestionBankStats> {
  const db = await getDb();
  const row = await db.get(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN difficulty = 'Easy' THEN 1 ELSE 0 END) AS easy_count,
        SUM(CASE WHEN difficulty = 'Medium' THEN 1 ELSE 0 END) AS medium_count,
        SUM(CASE WHEN difficulty = 'Hard' THEN 1 ELSE 0 END) AS hard_count,
        MAX(synced_at) AS max_synced_at
      FROM problems
    `) as Record<string, unknown> | undefined;

  const [topics, lastSyncMeta] = await Promise.all([
    listAllTopics(),
    getMetaSetting("lastQuestionBankSync"),
  ]);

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
export async function backfillAttemptTopicsFromBank(): Promise<number> {
  const db = await getDb();
  const rows = await db.all(`
      SELECT a.id, a.tags, a.slug, p.topics AS bank_topics, p.title_slug AS bank_slug
      FROM attempts a
      INNER JOIN problems p ON a.problem_number = p.frontend_id
    `);

  const now = new Date().toISOString();
  const updates: Statement[] = [];

  for (const row of rows) {
    const existingTags = parseJsonArray(row.tags);
    const bankTags = parseJsonArray(row.bank_topics);
    const nextTags = existingTags.length > 0 ? existingTags : bankTags;
    const nextSlug = row.bank_slug ? String(row.bank_slug) : (row.slug ? String(row.slug) : null);

    const changed =
      JSON.stringify(existingTags) !== JSON.stringify(nextTags) ||
      (row.slug ? String(row.slug) : null) !== nextSlug;

    if (changed) {
      updates.push({
        sql: "UPDATE attempts SET tags = ?, slug = ?, updated_at = ? WHERE id = ?",
        args: [JSON.stringify(nextTags), nextSlug, now, String(row.id)],
      });
    }
  }

  await db.batch(updates);
  return updates.length;
}

/**
 * Records a new running sync and returns its ID, or null if one is already running.
 * Single statement, so two server instances can't both start a sync.
 */
export async function startSyncLog(
  startedAt: string,
  staleBefore: string
): Promise<number | null> {
  const db = await getDb();
  const res = await db.run(
    `
      INSERT INTO sync_logs (started_at, status)
      SELECT ?, 'running'
      WHERE NOT EXISTS (
        SELECT 1 FROM sync_logs WHERE status = 'running' AND started_at > ?
      )
    `,
    startedAt,
    staleBefore
  );
  return res.rowsAffected > 0 ? Number(res.lastInsertRowid) : null;
}

export async function updateSyncProgress(
  id: number,
  problemCount: number,
  totalCount: number
): Promise<void> {
  const db = await getDb();
  await db.run(
    "UPDATE sync_logs SET problem_count = ?, total_count = ? WHERE id = ?",
    problemCount,
    totalCount,
    id
  );
}

export async function finishSyncLog(
  id: number,
  params: {
    finishedAt: string;
    status: "success" | "error";
    problemCount: number;
    backfilledAttempts: number;
    error?: string | null;
  }
): Promise<void> {
  const db = await getDb();
  await db.run(`
    UPDATE sync_logs SET
      finished_at = ?,
      status = ?,
      problem_count = ?,
      backfilled_attempts = ?,
      error = ?
    WHERE id = ?
  `, params.finishedAt,
    params.status,
    params.problemCount,
    params.backfilledAttempts,
    params.error ?? null,
    id);
}

export async function getLatestSyncLog(): Promise<SyncLogEntry | null> {
  const db = await getDb();
  const row = await db.get("SELECT * FROM sync_logs ORDER BY id DESC LIMIT 1");
  if (!row) return null;
  return {
    id: Number(row.id),
    startedAt: String(row.started_at),
    finishedAt: row.finished_at ? String(row.finished_at) : null,
    status: String(row.status),
    problemCount: Number(row.problem_count ?? 0),
    totalCount: Number(row.total_count ?? 0),
    backfilledAttempts: Number(row.backfilled_attempts ?? 0),
    error: row.error ? String(row.error) : null,
  };
}

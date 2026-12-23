#!/usr/bin/env node
/**
 * Standalone Question Bank sync script (can be scheduled via cron/launchd).
 * Usage:
 *   npm run sync:lc
 * Writes to Turso when TURSO_DATABASE_URL is set (e.g. in .env.local), else data/lc-tracker.db.
 */
import { mkdirSync } from "fs";
import path from "path";
import { createClient } from "@libsql/client";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "lc-tracker.db");
const ENDPOINT = "https://leetcode.com/graphql";
const BATCH_SIZE = 100;

const QUERY = `
  query problemsetQuestionList($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
    problemsetQuestionList: questionList(categorySlug: $categorySlug, limit: $limit, skip: $skip, filters: $filters) {
      total: totalNum
      questions: data {
        frontendQuestionId: questionFrontendId
        title
        titleSlug
        difficulty
        acRate
        isPaidOnly
        stats
        topicTags { name }
      }
    }
  }
`;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchPage(skip) {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "Mozilla/5.0 LC-Tracker/1.0",
      Referer: "https://leetcode.com/problemset/",
    },
    body: JSON.stringify({
      query: QUERY,
      variables: { categorySlug: "", limit: BATCH_SIZE, skip, filters: {} },
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (json.errors?.length) throw new Error(json.errors[0].message);
  return json.data.problemsetQuestionList;
}

async function main() {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  if (!url) mkdirSync(DATA_DIR, { recursive: true });
  const db = createClient(
    url
      ? { url, authToken: process.env.TURSO_AUTH_TOKEN?.trim() || undefined }
      : { url: `file:${DB_PATH}` }
  );
  await db.executeMultiple(`
    CREATE TABLE IF NOT EXISTS problems (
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

  const { rows: problemColumns } = await db.execute("SELECT name FROM pragma_table_info('problems')");
  for (const column of ["accepted_count", "submission_count"]) {
    if (!problemColumns.some((c) => c.name === column)) {
      await db.execute(`ALTER TABLE problems ADD COLUMN ${column} INTEGER`);
    }
  }

  const upsertSql = `
    INSERT INTO problems (frontend_id, title, title_slug, difficulty, topics, ac_rate, is_paid_only, accepted_count, submission_count, synced_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(frontend_id) DO UPDATE SET
      title = excluded.title,
      title_slug = excluded.title_slug,
      difficulty = excluded.difficulty,
      topics = excluded.topics,
      ac_rate = excluded.ac_rate,
      is_paid_only = excluded.is_paid_only,
      accepted_count = excluded.accepted_count,
      submission_count = excluded.submission_count,
      synced_at = excluded.synced_at
  `;

  const startedAt = new Date().toISOString();
  const logRes = await db.execute({
    sql: "INSERT INTO sync_logs (started_at, status, problem_count, backfilled_attempts) VALUES (?, 'running', 0, 0)",
    args: [startedAt],
  });
  const logId = Number(logRes.lastInsertRowid);

  let skip = 0;
  let total = Infinity;
  let saved = 0;

  try {
    while (skip < total) {
      const page = await fetchPage(skip);
      total = page.total;
      if (!page.questions?.length) break;

      const ts = new Date().toISOString();
      const statements = [];
      for (const q of page.questions) {
        const id = Number.parseInt(String(q.frontendQuestionId), 10);
        if (!Number.isInteger(id) || id <= 0) continue;
        if (!["Easy", "Medium", "Hard"].includes(q.difficulty)) continue;
        const topics = (q.topicTags ?? []).map((t) => t.name.trim()).filter(Boolean);
        const stats = JSON.parse(q.stats || "{}");
        const acRate =
          typeof q.acRate === "number" ? Math.round(q.acRate * 10) / 10 : null;
        statements.push({
          sql: upsertSql,
          args: [
            id,
            q.title.trim(),
            q.titleSlug.trim(),
            q.difficulty,
            JSON.stringify(topics),
            acRate,
            q.isPaidOnly ? 1 : 0,
            stats.totalAcceptedRaw ?? null,
            stats.totalSubmissionRaw ?? null,
            ts,
          ],
        });
      }
      await db.batch(statements, "write");
      saved += statements.length;

      skip += page.questions.length;
      process.stdout.write(`\rSynced ${saved} / ${total} problems...`);
      if (skip < total) await sleep(120);
    }

    // Backfill attempts table if it already exists
    let backfilled = 0;
    const hasAttempts = await db.execute(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='attempts'"
    );
    if (hasAttempts.rows.length > 0) {
      const { rows } = await db.execute(`
        SELECT a.id, a.tags, a.slug, p.topics AS bank_topics, p.title_slug AS bank_slug
        FROM attempts a
        INNER JOIN problems p ON a.problem_number = p.frontend_id
      `);
      const now = new Date().toISOString();
      const updates = [];
      for (const row of rows) {
        const existing = JSON.parse(row.tags || "[]");
        const bank = JSON.parse(row.bank_topics || "[]");
        const nextTags = existing.length > 0 ? existing : bank;
        const nextSlug = row.bank_slug || row.slug || null;
        if (JSON.stringify(existing) !== JSON.stringify(nextTags) || row.slug !== nextSlug) {
          updates.push({
            sql: "UPDATE attempts SET tags = ?, slug = ?, updated_at = ? WHERE id = ?",
            args: [JSON.stringify(nextTags), nextSlug, now, row.id],
          });
        }
      }
      if (updates.length > 0) await db.batch(updates, "write");
      backfilled = updates.length;
    }

    const finishedAt = new Date().toISOString();
    await db.execute({ sql: `
      INSERT INTO settings (key, value) VALUES ('lastQuestionBankSync', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `, args: [finishedAt] });
    await db.execute({ sql: `
      UPDATE sync_logs SET finished_at = ?, status = 'success', problem_count = ?, backfilled_attempts = ?
      WHERE id = ?
    `, args: [finishedAt, saved, backfilled, logId] });

    console.log(`\nDone! Cached ${saved} problems. Backfilled ${backfilled} attempt(s).`);
  } catch (err) {
    const finishedAt = new Date().toISOString();
    const message = err instanceof Error ? err.message : String(err);
    await db.execute({ sql: `
      UPDATE sync_logs SET finished_at = ?, status = 'error', problem_count = ?, error = ?
      WHERE id = ?
    `, args: [finishedAt, saved, message, logId] });
    console.error("\nSync failed:", message);
    process.exit(1);
  }
}

main();

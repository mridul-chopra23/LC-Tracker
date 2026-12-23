import type { Difficulty, QuestionBankItem, SyncStatus } from "@/lib/types";
import {
  backfillAttemptTopicsFromBank,
  finishSyncLog,
  getLatestSyncLog,
  setMetaSetting,
  startSyncLog,
  updateSyncProgress,
  upsertProblems,
} from "@/lib/store";

const LEETCODE_GRAPHQL = "https://leetcode.com/graphql";
const BATCH_SIZE = 100;
const PAGE_DELAY_MS = 120;

const QUESTION_LIST_QUERY = `
  query problemsetQuestionList(
    $categorySlug: String
    $limit: Int
    $skip: Int
    $filters: QuestionListFilterInput
  ) {
    problemsetQuestionList: questionList(
      categorySlug: $categorySlug
      limit: $limit
      skip: $skip
      filters: $filters
    ) {
      total: totalNum
      questions: data {
        frontendQuestionId: questionFrontendId
        title
        titleSlug
        difficulty
        acRate
        isPaidOnly
        stats
        topicTags {
          name
        }
      }
    }
  }
`;

interface RawLcQuestion {
  frontendQuestionId: string;
  title: string;
  titleSlug: string;
  difficulty: string;
  acRate?: number | null;
  isPaidOnly?: boolean;
  /** JSON text, e.g. {"totalAcceptedRaw": 165217, "totalSubmissionRaw": 240400, ...} */
  stats?: string | null;
  topicTags?: { name: string }[];
}

function parseSubmissionStats(stats: string | null | undefined) {
  let accepted: unknown;
  let submissions: unknown;
  try {
    const parsed = JSON.parse(stats ?? "{}");
    accepted = parsed?.totalAcceptedRaw;
    submissions = parsed?.totalSubmissionRaw;
  } catch {
    // Leave both unknown if LeetCode changes the format.
  }
  return {
    acceptedCount: Number.isInteger(accepted) ? (accepted as number) : null,
    submissionCount: Number.isInteger(submissions) ? (submissions as number) : null,
  };
}

function normalizeQuestion(raw: RawLcQuestion, syncedAt: string): QuestionBankItem | null {
  const frontendId = Number.parseInt(String(raw.frontendQuestionId), 10);
  if (!Number.isInteger(frontendId) || frontendId <= 0) return null;
  if (!["Easy", "Medium", "Hard"].includes(raw.difficulty)) return null;

  return {
    frontendId,
    title: raw.title.trim(),
    titleSlug: raw.titleSlug.trim(),
    difficulty: raw.difficulty as Difficulty,
    isPaidOnly: Boolean(raw.isPaidOnly),
    acRate:
      typeof raw.acRate === "number" && Number.isFinite(raw.acRate)
        ? Math.round(raw.acRate * 10) / 10
        : null,
    ...parseSubmissionStats(raw.stats),
    topics: Array.isArray(raw.topicTags)
      ? raw.topicTags.map((t) => t.name.trim()).filter(Boolean)
      : [],
    syncedAt,
  };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function queryLeetCode(
  variables: Record<string, unknown>
): Promise<{ total: number; questions: RawLcQuestion[] }> {
  const res = await fetch(LEETCODE_GRAPHQL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "Mozilla/5.0 LC-Tracker/1.0",
      Referer: "https://leetcode.com/problemset/",
    },
    body: JSON.stringify({
      query: QUESTION_LIST_QUERY,
      variables,
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error(`LeetCode GraphQL returned HTTP ${res.status}`);
  }

  const json = (await res.json()) as {
    data?: {
      problemsetQuestionList?: {
        total?: number;
        questions?: RawLcQuestion[];
      };
    };
    errors?: { message: string }[];
  };

  if (json.errors?.length) {
    throw new Error(json.errors[0].message);
  }

  const list = json.data?.problemsetQuestionList;
  return {
    total: list?.total ?? 0,
    questions: list?.questions ?? [],
  };
}

/** Fetch a single problem live from LeetCode GraphQL by its frontend number (e.g. 2186). */
export async function fetchProblemByNumberFromLeetCode(
  frontendId: number
): Promise<QuestionBankItem | null> {
  if (!Number.isInteger(frontendId) || frontendId <= 0) return null;

  const { questions } = await queryLeetCode({
    categorySlug: "",
    limit: 20,
    skip: 0,
    filters: { searchKeywords: String(frontendId) },
  });

  const exact = questions.find(
    (q) => Number.parseInt(String(q.frontendQuestionId), 10) === frontendId
  );
  if (!exact) return null;

  const syncedAt = new Date().toISOString();
  return normalizeQuestion(exact, syncedAt);
}

// ---------------------------------------------------------------------------
// Full Sync. Progress lives in the sync_logs table rather than in memory, because
// on serverless hosts each request may be served by a different instance.
// ---------------------------------------------------------------------------

/** A "running" log older than this was cut off (matches the sync route's maxDuration). */
const SYNC_TIMEOUT_MS = 300_000;

export async function getCurrentSyncStatus(): Promise<SyncStatus> {
  const log = await getLatestSyncLog();
  if (!log) {
    return {
      state: "idle",
      fetched: 0,
      total: 0,
      startedAt: null,
      finishedAt: null,
      backfilledAttempts: 0,
      error: null,
    };
  }
  const interrupted =
    log.status === "running" &&
    Date.now() - Date.parse(log.startedAt) > SYNC_TIMEOUT_MS;
  return {
    state: interrupted ? "error" : (log.status as SyncStatus["state"]),
    fetched: log.problemCount,
    total: log.totalCount,
    startedAt: log.startedAt,
    finishedAt: log.finishedAt,
    backfilledAttempts: log.backfilledAttempts,
    error: interrupted ? "The last sync was interrupted. Please try again." : log.error,
  };
}

/** Claims the sync slot. Returns null if a sync is already running. */
export function beginQuestionBankSync(): Promise<number | null> {
  const now = Date.now();
  return startSyncLog(
    new Date(now).toISOString(),
    new Date(now - SYNC_TIMEOUT_MS).toISOString()
  );
}

export async function runQuestionBankSync(logId: number): Promise<void> {
  let totalSaved = 0;
  try {
    let skip = 0;
    let total = Infinity;

    while (skip < total) {
      const page = await queryLeetCode({
        categorySlug: "",
        limit: BATCH_SIZE,
        skip,
        filters: {},
      });

      total = page.total;
      if (page.questions.length === 0) break;

      const batchTs = new Date().toISOString();
      const normalized = page.questions
        .map((q) => normalizeQuestion(q, batchTs))
        .filter((x): x is QuestionBankItem => x !== null);

      totalSaved += await upsertProblems(normalized);
      await updateSyncProgress(logId, totalSaved, total);

      skip += page.questions.length;
      if (skip < total) {
        await sleep(PAGE_DELAY_MS);
      }
    }

    const backfilled = await backfillAttemptTopicsFromBank();
    const finishedAt = new Date().toISOString();
    await setMetaSetting("lastQuestionBankSync", finishedAt);
    await finishSyncLog(logId, {
      finishedAt,
      status: "success",
      problemCount: totalSaved,
      backfilledAttempts: backfilled,
    });
  } catch (err) {
    console.error("Question bank sync failed:", err);
    await finishSyncLog(logId, {
      finishedAt: new Date().toISOString(),
      status: "error",
      problemCount: totalSaved,
      backfilledAttempts: 0,
      error: err instanceof Error ? err.message : "Sync failed",
    });
  }
}

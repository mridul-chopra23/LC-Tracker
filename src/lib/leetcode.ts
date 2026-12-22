import type { Difficulty, QuestionBankItem, SyncStatus } from "@/lib/types";
import {
  backfillAttemptTopicsFromBank,
  finishSyncLog,
  setMetaSetting,
  startSyncLog,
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
  topicTags?: { name: string }[];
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
// Background / Awaitable Full Sync State (module singleton on globalThis)
// ---------------------------------------------------------------------------

const globalSync = globalThis as unknown as {
  __lcSyncStatus?: SyncStatus;
  __lcSyncPromise?: Promise<SyncStatus> | null;
};

function getSyncState(): SyncStatus {
  if (!globalSync.__lcSyncStatus) {
    globalSync.__lcSyncStatus = {
      state: "idle",
      fetched: 0,
      total: 0,
      startedAt: null,
      finishedAt: null,
      backfilledAttempts: 0,
      error: null,
    };
  }
  return globalSync.__lcSyncStatus;
}

export function getCurrentSyncStatus(): SyncStatus {
  return { ...getSyncState() };
}

export function startFullQuestionBankSync(): Promise<SyncStatus> {
  if (globalSync.__lcSyncPromise) {
    return globalSync.__lcSyncPromise;
  }

  const promise = (async (): Promise<SyncStatus> => {
    const state = getSyncState();
    const startedAt = new Date().toISOString();
    const logId = startSyncLog(startedAt);

    state.state = "running";
    state.fetched = 0;
    state.total = 0;
    state.startedAt = startedAt;
    state.finishedAt = null;
    state.backfilledAttempts = 0;
    state.error = null;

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
        state.total = total;

        if (page.questions.length === 0) break;

        const batchTs = new Date().toISOString();
        const normalized = page.questions
          .map((q) => normalizeQuestion(q, batchTs))
          .filter((x): x is QuestionBankItem => x !== null);

        totalSaved += upsertProblems(normalized);
        state.fetched = totalSaved;

        skip += page.questions.length;
        if (skip < total) {
          await sleep(PAGE_DELAY_MS);
        }
      }

      const backfilled = backfillAttemptTopicsFromBank();
      const finishedAt = new Date().toISOString();
      setMetaSetting("lastQuestionBankSync", finishedAt);

      state.state = "success";
      state.finishedAt = finishedAt;
      state.backfilledAttempts = backfilled;

      finishSyncLog(logId, {
        finishedAt,
        status: "success",
        problemCount: totalSaved,
        backfilledAttempts: backfilled,
      });
    } catch (err) {
      const finishedAt = new Date().toISOString();
      const message = err instanceof Error ? err.message : "Sync failed";
      state.state = "error";
      state.finishedAt = finishedAt;
      state.error = message;

      finishSyncLog(logId, {
        finishedAt,
        status: "error",
        problemCount: totalSaved,
        backfilledAttempts: 0,
        error: message,
      });
    } finally {
      globalSync.__lcSyncPromise = null;
    }

    return { ...state };
  })();

  globalSync.__lcSyncPromise = promise;
  return promise;
}

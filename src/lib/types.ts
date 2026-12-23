import type { Level } from "@/lib/level";

export type Difficulty = "Easy" | "Medium" | "Hard";

export interface Attempt {
  id: string;
  /** ISO date string YYYY-MM-DD */
  date: string;
  /** Exact duration stored in seconds */
  durationSeconds: number;
  difficulty: Difficulty;
  /** Full display title, e.g. "2186. Minimum Number of Steps to Make Two Strings Anagram II" */
  title: string;
  /** Parsed LeetCode problem number if present */
  problemNumber: number | null;
  /** Generated URL slug if parseable */
  slug: string | null;
  remarks: string;
  solved: boolean;
  /** Estimated interview level from the question bank; null if the problem isn't in it */
  level?: Level | null;
  /** Topic tags (auto-filled from Question Bank DB or edited manually) */
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ChartSettings {
  easyGoalMins: number;
  mediumGoalMins: number;
  hardGoalMins: number;
  yAxisCapMins: number;
}

export interface StoreData {
  attempts: Attempt[];
  settings: ChartSettings;
  meta: {
    version: number;
    lastQuestionBankSync: string | null;
    questionBankCount: number;
  };
}

export interface AttemptInput {
  date: string;
  durationSeconds: number;
  difficulty: Difficulty;
  title: string;
  problemNumber?: number | null;
  slug?: string | null;
  remarks?: string;
  solved: boolean;
  tags?: string[];
}

export interface DifficultyStats {
  difficulty: Difficulty;
  count: number;
  solvedCount: number;
  proportion: number; // 0..100
  successRate: number; // 0..100
  avgMins: number;
}

/** Question Bank item cached in SQLite from LeetCode GraphQL */
/** Where the user stands on a problem: no attempts, tried but never solved, or solved. */
export type ProblemStatus = "todo" | "attempted" | "solved";

export interface QuestionBankItem {
  frontendId: number;
  title: string;
  titleSlug: string;
  difficulty: Difficulty;
  isPaidOnly: boolean;
  acRate: number | null;
  /** Accepted and total submissions on LeetCode; null until the next sync. */
  acceptedCount: number | null;
  submissionCount: number | null;
  topics: string[];
  syncedAt: string;
}

export interface QuestionBankStats {
  totalProblems: number;
  easyCount: number;
  mediumCount: number;
  hardCount: number;
  topicCount: number;
  lastSyncedAt: string | null;
}

export interface SyncStatus {
  state: "idle" | "running" | "success" | "error";
  fetched: number;
  total: number;
  startedAt: string | null;
  finishedAt: string | null;
  backfilledAttempts: number;
  error: string | null;
}

export interface SyncLogEntry {
  id: number;
  startedAt: string;
  finishedAt: string | null;
  status: string;
  problemCount: number;
  totalCount: number;
  backfilledAttempts: number;
  error: string | null;
}

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  email?: string | null;
  avatarUrl?: string | null;
  createdAt: string;
}

export type CoachUrgency = "critical" | "needs_practice" | "solid";

export interface TopicNeed {
  topic: string;
  totalAttempts: number;
  unsolvedCount: number;
  overGoalCount: number;
  withinGoalCount: number;
  avgMins: number;
  needScore: number;
  urgency: CoachUrgency;
}

/** Intentionally excludes `topics` and match reasons so the user goes in blind. */
export interface BlindRecommendation {
  frontendId: number;
  title: string;
  titleSlug: string;
  difficulty: Difficulty;
  isPaidOnly: boolean;
  /** True if this is a retry of a previously unsolved attempt */
  isRetry: boolean;
}

export interface CoachReport {
  summary: string;
  engine: "builtin" | "ollama";
  ollamaModel: string | null;
  mediumGoalMins: number;
  generatedAt: string;
  counts: {
    criticalTopics: number;
    needsPracticeTopics: number;
    solidTopics: number;
    unsolvedAttempts: number;
    overGoalSolvedAttempts: number;
    withinGoalSolvedAttempts: number;
  };
  topics: TopicNeed[];
  recommendations: BlindRecommendation[];
}

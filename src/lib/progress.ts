import type { Attempt, ChartSettings, Difficulty } from "@/lib/types";

/** How one attempt went against the goal time for its difficulty. */
export type Outcome = "onTarget" | "slow" | "unsolved";
export type Trend = "better" | "steady" | "worse";
export type Standing = "onPoint" | "close" | "offTarget";

export interface DifficultyProgress {
  difficulty: Difficulty;
  recentCount: number;
  recentOnTarget: number;
  previousCount: number;
  previousOnTarget: number;
}

export interface ProgressReview {
  windowSize: number;
  /** Oldest to newest. */
  recent: { attempt: Attempt; outcome: Outcome }[];
  onTarget: number;
  slow: number;
  unsolved: number;
  standing: Standing;
  /** null when the two sets have too few questions of the same difficulty to compare. */
  trend: Trend | null;
  byDifficulty: DifficultyProgress[];
  advice: string;
}

const LEVELS: Difficulty[] = ["Easy", "Medium", "Hard"];
const MAX_WINDOW = 10;
/** Below this many attempts a comparison would mostly be luck. */
export const MIN_ATTEMPTS_FOR_REVIEW = 10;
const MIN_MATCHED = 3;
/** Average score change (0-1 scale) that counts as a real move, not noise. */
const TREND_THRESHOLD = 0.15;
const ON_POINT_SHARE = 0.6;
const CLOSE_SHARE = 0.35;

const SCORE: Record<Outcome, number> = { onTarget: 1, slow: 0.5, unsolved: 0 };

export function goalMinsFor(difficulty: Difficulty, settings: ChartSettings): number {
  if (difficulty === "Easy") return settings.easyGoalMins;
  if (difficulty === "Medium") return settings.mediumGoalMins;
  return settings.hardGoalMins;
}

function outcomeOf(attempt: Attempt, settings: ChartSettings): Outcome {
  if (!attempt.solved) return "unsolved";
  const goalSeconds = goalMinsFor(attempt.difficulty, settings) * 60;
  return attempt.durationSeconds <= goalSeconds ? "onTarget" : "slow";
}

function averageScore(outcomes: Outcome[]): number {
  return outcomes.reduce((sum, o) => sum + SCORE[o], 0) / outcomes.length;
}

function buildAdvice(
  recent: ProgressReview["recent"],
  slow: number,
  unsolved: number,
  onTargetNeeded: number
): string {
  if (slow === 0 && unsolved === 0) {
    return "Every recent question was solved within goal. Try harder ones or tighten your goals.";
  }
  const focus: Outcome = unsolved >= slow ? "unsolved" : "slow";
  const counts = LEVELS.map((level) => ({
    level,
    n: recent.filter((r) => r.outcome === focus && r.attempt.difficulty === level).length,
  })).sort((a, b) => b.n - a.n);
  const { level, n } = counts[0];
  const total = focus === "unsolved" ? unsolved : slow;
  const where = n === total ? `all ${level}` : `${n} of them ${level}`;
  const problem =
    focus === "unsolved"
      ? `Work on finishing: ${total} recent ${total === 1 ? "question was" : "questions were"} unsolved (${where}).`
      : `Work on speed: ${total} recent ${total === 1 ? "solve" : "solves"} went over goal time (${where}).`;
  return onTargetNeeded > 0
    ? `${problem} ${onTargetNeeded} more within goal would put you on point.`
    : problem;
}

/**
 * Compares the latest attempts with the same number before them.
 * Returns null until there are enough attempts to say anything useful.
 */
export function buildProgressReview(
  attempts: Attempt[],
  settings: ChartSettings
): ProgressReview | null {
  if (attempts.length < MIN_ATTEMPTS_FOR_REVIEW) return null;

  const scored = [...attempts]
    .sort((a, b) =>
      a.date !== b.date
        ? a.date.localeCompare(b.date)
        : a.createdAt.localeCompare(b.createdAt)
    )
    .map((attempt) => ({ attempt, outcome: outcomeOf(attempt, settings) }));

  const windowSize = Math.min(MAX_WINDOW, Math.floor(scored.length / 2));
  const recent = scored.slice(-windowSize);
  const previous = scored.slice(-2 * windowSize, -windowSize);

  // Compare each difficulty only with itself, so moving on to harder questions
  // doesn't look like getting worse.
  let matched = 0;
  let change = 0;
  const byDifficulty = LEVELS.map((difficulty): DifficultyProgress => {
    const now = recent
      .filter((r) => r.attempt.difficulty === difficulty)
      .map((r) => r.outcome);
    const before = previous
      .filter((r) => r.attempt.difficulty === difficulty)
      .map((r) => r.outcome);
    const weight = Math.min(now.length, before.length);
    if (weight > 0) {
      matched += weight;
      change += weight * (averageScore(now) - averageScore(before));
    }
    return {
      difficulty,
      recentCount: now.length,
      recentOnTarget: now.filter((o) => o === "onTarget").length,
      previousCount: before.length,
      previousOnTarget: before.filter((o) => o === "onTarget").length,
    };
  });

  let trend: Trend | null = null;
  if (matched >= MIN_MATCHED) {
    const average = change / matched;
    trend =
      average >= TREND_THRESHOLD
        ? "better"
        : average <= -TREND_THRESHOLD
          ? "worse"
          : "steady";
  }

  const onTarget = recent.filter((r) => r.outcome === "onTarget").length;
  const slow = recent.filter((r) => r.outcome === "slow").length;
  const unsolved = windowSize - onTarget - slow;
  const share = onTarget / windowSize;
  const standing: Standing =
    share >= ON_POINT_SHARE ? "onPoint" : share >= CLOSE_SHARE ? "close" : "offTarget";
  const needed = Math.max(0, Math.ceil(ON_POINT_SHARE * windowSize) - onTarget);

  return {
    windowSize,
    recent,
    onTarget,
    slow,
    unsolved,
    standing,
    trend,
    byDifficulty,
    advice: buildAdvice(recent, slow, unsolved, needed),
  };
}

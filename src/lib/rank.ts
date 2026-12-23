import type { Level } from "@/lib/level";
import type { Attempt, Difficulty } from "@/lib/types";

/** Tiers from lowest to highest. `loss` is what an unsolved question costs there. */
export const TIERS = [
  { name: "Bronze", floor: 0, loss: 0, color: "#cd8f5f" },
  { name: "Silver", floor: 150, loss: 4, color: "#b9c2d3" },
  { name: "Gold", floor: 450, loss: 6, color: "#f2c46d" },
  { name: "Platinum", floor: 900, loss: 8, color: "#6fd3c7" },
  { name: "Diamond", floor: 1600, loss: 10, color: "#6fb3e8" },
  { name: "Crown", floor: 2600, loss: 12, color: "#c08bf5" },
  { name: "Ace", floor: 4000, loss: 14, color: "#f27d87" },
  { name: "Conqueror", floor: 6000, loss: 16, color: "#ff9f5a" },
] as const;

/** Tiers below this one are split into divisions 1, 2 and 3, climbing upwards. */
const FIRST_TIER_WITHOUT_DIVISIONS = 6;
const DIVISIONS = ["1", "2", "3"];

export const SOLVE_POINTS: Record<Level, number> = { 1: 12, 2: 20, 3: 28, 4: 38, 5: 50 };
/** Used when a question's level is unknown. */
export const FALLBACK_LEVEL: Record<Difficulty, Level> = { Easy: 1, Medium: 2, Hard: 4 };

/**
 * Fixed on purpose, instead of using the goals from Settings: changing a goal
 * would otherwise rewrite the whole rank.
 */
export const FAST_MINS: Record<Difficulty, number> = { Easy: 10, Medium: 25, Hard: 40 };
const FAST_BONUS = 0.5;
/** Share of the points for solving a question that was already solved before. */
const REPEAT_SHARE = 0.25;
export const STREAK_LENGTH = 3;
export const STREAK_BONUS = 5;

export interface RankPosition {
  points: number;
  tier: number;
  /** e.g. "Gold 2" */
  label: string;
  color: string;
  /** Start of the current step, and of the next one (null at the very top). */
  stepStart: number;
  nextAt: number | null;
  nextLabel: string | null;
}

export interface RankEntry {
  attempt: Attempt;
  /** What the attempt changed, after floors. */
  change: number;
  reasons: string[];
}

export interface RankResult extends RankPosition {
  peak: RankPosition;
  /** Oldest to newest. */
  entries: RankEntry[];
}

const STEPS = TIERS.flatMap((tier, i) => {
  if (i >= FIRST_TIER_WITHOUT_DIVISIONS) return [{ tier: i, at: tier.floor, label: tier.name as string }];
  const size = (TIERS[i + 1].floor - tier.floor) / DIVISIONS.length;
  return DIVISIONS.map((division, d) => ({
    tier: i,
    at: Math.round(tier.floor + d * size),
    label: `${tier.name} ${division}`,
  }));
});

export function rankAt(points: number): RankPosition {
  let index = 0;
  while (index + 1 < STEPS.length && points >= STEPS[index + 1].at) index++;
  const step = STEPS[index];
  const next = STEPS[index + 1] ?? null;
  return {
    points,
    tier: step.tier,
    label: step.label,
    color: TIERS[step.tier].color,
    stepStart: step.at,
    nextAt: next?.at ?? null,
    nextLabel: next?.label ?? null,
  };
}

/**
 * Replays every attempt in order. Nothing is stored, so editing or deleting an
 * attempt always leaves the rank correct.
 */
export function computeRank(attempts: Attempt[]): RankResult {
  const ordered = [...attempts].sort((a, b) =>
    a.date !== b.date
      ? a.date.localeCompare(b.date)
      : a.createdAt.localeCompare(b.createdAt)
  );

  const solvedBefore = new Set<string>();
  const entries: RankEntry[] = [];
  let points = 0;
  let peakPoints = 0;
  let streak = 0;

  for (const attempt of ordered) {
    const { tier } = rankAt(points);
    const before = points;
    const reasons: string[] = [];

    if (attempt.solved) {
      const key =
        attempt.problemNumber !== null
          ? String(attempt.problemNumber)
          : attempt.title.trim().toLowerCase();
      const level = attempt.level ?? FALLBACK_LEVEL[attempt.difficulty];
      let gain = SOLVE_POINTS[level];
      if (attempt.durationSeconds <= FAST_MINS[attempt.difficulty] * 60) {
        gain *= 1 + FAST_BONUS;
        reasons.push("fast solve");
      } else {
        reasons.push("solved");
      }
      streak += 1;
      if (solvedBefore.has(key)) {
        gain *= REPEAT_SHARE;
        reasons.push("repeat");
      } else if (streak >= STREAK_LENGTH) {
        gain += STREAK_BONUS;
        reasons.push(`${streak} in a row`);
      }
      solvedBefore.add(key);
      points += Math.round(gain);
    } else {
      streak = 0;
      reasons.push("unsolved");
      // A tier, once reached, is never lost.
      points = Math.max(TIERS[tier].floor, points - TIERS[tier].loss);
    }

    peakPoints = Math.max(peakPoints, points);
    entries.push({ attempt, change: points - before, reasons });
  }

  return { ...rankAt(points), peak: rankAt(peakPoints), entries };
}

export function formatChange(change: number): string {
  return change > 0 ? `+${change}` : change < 0 ? `−${-change}` : "0";
}

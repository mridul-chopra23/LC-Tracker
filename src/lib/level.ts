import type { Difficulty } from "@/lib/types";

/** Interview level, 1 (easiest) to 5 (hardest). */
export type Level = 1 | 2 | 3 | 4 | 5;

export const LEVELS: Record<Level, { name: string; description: string }> = {
  1: { name: "Warm-up", description: "Basics to get fluent with first" },
  2: { name: "Big Tech", description: "Phone screens and easier rounds" },
  3: { name: "FAANG", description: "Typical FAANG onsite question" },
  4: { name: "FAANG+", description: "The hardest FAANG rounds" },
  5: { name: "Quant", description: "Quant firms and contest-hard" },
};

export const LEVEL_IDS: Level[] = [1, 2, 3, 4, 5];

// Estimated contest rating, fitted to ~2,700 LeetCode contest problems with known
// ratings (zerotrac/leetcode_problem_rating). On held-out problems the estimate's
// rank correlation is 0.88, against 0.79 for Easy/Medium/Hard alone.
const BASE_RATING = 1720;
const DIFFICULTY_RATING: Record<Difficulty, number> = { Easy: 0, Medium: 295, Hard: 865 };
const RATING_PER_AC_POINT = -6.5;

/** Lowest rating of levels 2, 3, 4 and 5. */
const LEVEL_FLOORS = [1400, 1650, 1950, 2300];

export function estimateLevel(difficulty: Difficulty, acRate: number | null): Level | null {
  if (acRate === null) return null;
  const rating =
    BASE_RATING + DIFFICULTY_RATING[difficulty] + RATING_PER_AC_POINT * acRate;
  return (1 + LEVEL_FLOORS.filter((floor) => rating >= floor).length) as Level;
}

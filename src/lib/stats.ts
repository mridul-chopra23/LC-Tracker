import { Attempt, Difficulty, DifficultyStats } from "@/lib/types";
import { secondsToMinutes } from "@/lib/duration";

export const DIFFICULTIES: Difficulty[] = ["Easy", "Medium", "Hard"];

export const DIFFICULTY_COLORS: Record<Difficulty, string> = {
  Easy: "#7dd8a3",
  Medium: "#f2c46d",
  Hard: "#f27d87",
};

export function computeDifficultyStats(attempts: Attempt[]): DifficultyStats[] {
  const total = attempts.length;
  return DIFFICULTIES.map((difficulty) => {
    const group = attempts.filter((a) => a.difficulty === difficulty);
    const count = group.length;
    const solvedCount = group.filter((a) => a.solved).length;
    const totalSecs = group.reduce((acc, a) => acc + a.durationSeconds, 0);
    return {
      difficulty,
      count,
      solvedCount,
      proportion: total > 0 ? Math.round((count / total) * 100) : 0,
      successRate: count > 0 ? Math.round((solvedCount / count) * 100) : 0,
      avgMins: count > 0 ? secondsToMinutes(totalSecs / count) : 0,
    };
  });
}

export function computeOverallSummary(attempts: Attempt[]) {
  const total = attempts.length;
  const solved = attempts.filter((a) => a.solved).length;
  const totalSecs = attempts.reduce((acc, a) => acc + a.durationSeconds, 0);
  const avgMins = total > 0 ? secondsToMinutes(totalSecs / total) : 0;
  const successRate = total > 0 ? Math.round((solved / total) * 100) : 0;

  // Compute current active day streak (consecutive dates ending on latest attempt date)
  const uniqueDates = Array.from(new Set(attempts.map((a) => a.date))).sort();
  let currentStreak = 0;
  let longestStreak = 0;
  if (uniqueDates.length > 0) {
    let run = 1;
    longestStreak = 1;
    for (let i = 1; i < uniqueDates.length; i++) {
      const prev = new Date(`${uniqueDates[i - 1]}T00:00:00Z`).getTime();
      const curr = new Date(`${uniqueDates[i]}T00:00:00Z`).getTime();
      const diffDays = Math.round((curr - prev) / 86400000);
      if (diffDays === 1) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > longestStreak) longestStreak = run;
    }
    currentStreak = run;
  }

  return {
    total,
    solved,
    unsolved: total - solved,
    successRate,
    totalHours: Math.round((totalSecs / 3600) * 10) / 10,
    avgMins,
    currentStreak,
    longestStreak,
  };
}

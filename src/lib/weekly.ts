import { formatShortDate, secondsToMinutes } from "@/lib/duration";
import type { Attempt, Difficulty } from "@/lib/types";

export interface DifficultyWeekStat {
  count: number;
  solved: number;
  accuracy: number;
}

export interface DayWeekStat {
  isoDate: string;
  weekday: string;
  count: number;
  solved: number;
  accuracy: number;
}

export interface WeeklySummary {
  /** ISO Monday date YYYY-MM-DD (used as stable unique key) */
  weekStart: string;
  /** ISO Sunday date YYYY-MM-DD */
  weekEnd: string;
  /** e.g. "2026-W51" */
  isoWeekLabel: string;
  /** e.g. "14 Dec – 20 Dec" */
  rangeLabel: string;
  total: number;
  solved: number;
  unsolved: number;
  accuracy: number; // 0..100
  totalHours: number;
  avgMins: number;
  activeDays: number;
  byDifficulty: Record<Difficulty, DifficultyWeekStat>;
  days: DayWeekStat[];
  countDelta: number | null;
  accuracyDelta: number | null;
  attempts: Attempt[];
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function parseUtcDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function toIsoDate(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Return the Monday (ISO week start) YYYY-MM-DD for any YYYY-MM-DD date. */
export function getWeekStartMonday(isoDate: string): string {
  const dt = parseUtcDate(isoDate);
  const day = dt.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMon = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diffToMon);
  return toIsoDate(dt);
}

function getIsoWeekLabel(mondayIso: string): string {
  const dt = parseUtcDate(mondayIso);
  // Thursday in current week decides the ISO year & week number
  const thursday = new Date(dt.getTime());
  thursday.setUTCDate(dt.getUTCDate() + 3);
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const weekNum = Math.ceil(
    ((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7
  );
  return `${thursday.getUTCFullYear()}-W${String(weekNum).padStart(2, "0")}`;
}

export function buildWeeklySummaries(attempts: Attempt[]): WeeklySummary[] {
  const grouped = new Map<string, Attempt[]>();
  for (const a of attempts) {
    const start = getWeekStartMonday(a.date);
    const list = grouped.get(start) ?? [];
    list.push(a);
    grouped.set(start, list);
  }

  const weekStarts = Array.from(grouped.keys()).sort((a, b) => a.localeCompare(b));
  const summaries: WeeklySummary[] = [];

  for (let i = 0; i < weekStarts.length; i++) {
    const weekStart = weekStarts[i];
    const startDt = parseUtcDate(weekStart);
    const endDt = new Date(startDt.getTime());
    endDt.setUTCDate(startDt.getUTCDate() + 6);
    const weekEnd = toIsoDate(endDt);

    const list = [...(grouped.get(weekStart) ?? [])].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.createdAt.localeCompare(a.createdAt);
    });

    const total = list.length;
    const solved = list.filter((a) => a.solved).length;
    const unsolved = total - solved;
    const accuracy = total > 0 ? Math.round((solved / total) * 100) : 0;
    const totalSecs = list.reduce((sum, a) => sum + a.durationSeconds, 0);
    const activeDays = new Set(list.map((a) => a.date)).size;

    const byDifficulty: Record<Difficulty, DifficultyWeekStat> = {
      Easy: { count: 0, solved: 0, accuracy: 0 },
      Medium: { count: 0, solved: 0, accuracy: 0 },
      Hard: { count: 0, solved: 0, accuracy: 0 },
    };

    for (const a of list) {
      byDifficulty[a.difficulty].count += 1;
      if (a.solved) byDifficulty[a.difficulty].solved += 1;
    }
    for (const d of ["Easy", "Medium", "Hard"] as Difficulty[]) {
      const st = byDifficulty[d];
      st.accuracy = st.count > 0 ? Math.round((st.solved / st.count) * 100) : 0;
    }

    const days: DayWeekStat[] = WEEKDAYS.map((weekday, idx) => {
      const dt = new Date(startDt.getTime());
      dt.setUTCDate(startDt.getUTCDate() + idx);
      const isoDate = toIsoDate(dt);
      const dayItems = list.filter((a) => a.date === isoDate);
      const daySolved = dayItems.filter((a) => a.solved).length;
      return {
        isoDate,
        weekday,
        count: dayItems.length,
        solved: daySolved,
        accuracy:
          dayItems.length > 0 ? Math.round((daySolved / dayItems.length) * 100) : 0,
      };
    });

    const prev = i > 0 ? summaries[i - 1] : null;
    summaries.push({
      weekStart,
      weekEnd,
      isoWeekLabel: getIsoWeekLabel(weekStart),
      rangeLabel: `${formatShortDate(weekStart)} – ${formatShortDate(weekEnd)}`,
      total,
      solved,
      unsolved,
      accuracy,
      totalHours: Math.round((totalSecs / 3600) * 10) / 10,
      avgMins: total > 0 ? secondsToMinutes(totalSecs / total) : 0,
      activeDays,
      byDifficulty,
      days,
      countDelta: prev ? total - prev.total : null,
      accuracyDelta: prev ? accuracy - prev.accuracy : null,
      attempts: list,
    });
  }

  return summaries;
}

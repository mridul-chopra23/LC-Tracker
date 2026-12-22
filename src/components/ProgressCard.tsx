"use client";

import { useMemo } from "react";
import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import type { Attempt, ChartSettings } from "@/lib/types";
import {
  buildProgressReview,
  goalMinsFor,
  MIN_ATTEMPTS_FOR_REVIEW,
  type Outcome,
  type Standing,
  type Trend,
} from "@/lib/progress";
import { formatDurationClock } from "@/lib/duration";
import { DIFFICULTY_COLORS } from "@/lib/stats";

const GREEN = "#7dd8a3";
const AMBER = "#f2c46d";
const RED = "#f27d87";
const GREY = "#aeb5c5";

const TRENDS: Record<Trend, { label: string; color: string; icon: typeof Minus }> = {
  better: { label: "Getting better", color: GREEN, icon: TrendingUp },
  steady: { label: "Holding steady", color: GREY, icon: Minus },
  worse: { label: "Slipping", color: RED, icon: TrendingDown },
};

const STANDINGS: Record<Standing, { label: string; color: string }> = {
  onPoint: { label: "On point", color: GREEN },
  close: { label: "Nearly on point", color: AMBER },
  offTarget: { label: "Not on point yet", color: RED },
};

const OUTCOMES: Record<Outcome, { label: string; color: string }> = {
  onTarget: { label: "within goal", color: GREEN },
  slow: { label: "solved, over goal", color: AMBER },
  unsolved: { label: "unsolved", color: RED },
};

export function ProgressCard({
  attempts,
  settings,
  onSelectAttempt,
}: {
  attempts: Attempt[];
  settings: ChartSettings;
  onSelectAttempt?: (attempt: Attempt) => void;
}) {
  const review = useMemo(
    () => buildProgressReview(attempts, settings),
    [attempts, settings]
  );

  if (!review) {
    const left = MIN_ATTEMPTS_FOR_REVIEW - attempts.length;
    return (
      <section className="rounded-xl border border-[#232732] bg-[#14171f] p-5">
        <h3 className="text-sm font-semibold text-[#f1f3f7]">Your Progress</h3>
        <p className="mt-1 text-xs text-[#7d8597]">
          Log {left} more {left === 1 ? "attempt" : "attempts"} to see whether you&apos;re
          getting better.
        </p>
      </section>
    );
  }

  const { windowSize } = review;
  const trend = review.trend ? TRENDS[review.trend] : null;
  const TrendIcon = trend?.icon ?? Minus;
  const standing = STANDINGS[review.standing];
  const counts: Record<Outcome, number> = {
    onTarget: review.onTarget,
    slow: review.slow,
    unsolved: review.unsolved,
  };

  return (
    <section className="rounded-xl border border-[#232732] bg-[#14171f] p-5">
      <h3 className="text-sm font-semibold text-[#f1f3f7]">Your Progress</h3>
      <p className="text-xs text-[#7d8597]">
        Last {windowSize} questions vs the {windowSize} before, comparing each difficulty
        with itself
      </p>

      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span
              className="inline-flex items-center gap-2 text-lg font-semibold"
              style={{ color: trend?.color ?? GREY }}
            >
              <TrendIcon className="h-5 w-5" />
              {trend?.label ?? "Too early to compare"}
            </span>
            <span
              className="rounded-full border px-2.5 py-0.5 text-xs font-medium"
              style={{ color: standing.color, borderColor: `${standing.color}55` }}
            >
              {standing.label}
            </span>
          </div>

          <div className="mt-4 flex gap-1.5">
            {review.recent.map(({ attempt, outcome }) => {
              const label = `${attempt.title}: ${OUTCOMES[outcome].label} (${formatDurationClock(attempt.durationSeconds)})`;
              return (
                <button
                  key={attempt.id}
                  type="button"
                  title={label}
                  aria-label={label}
                  onClick={() => onSelectAttempt?.(attempt)}
                  className="h-6 flex-1 rounded transition hover:opacity-75"
                  style={{ backgroundColor: OUTCOMES[outcome].color }}
                />
              );
            })}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#8b93a7]">
            {(Object.keys(OUTCOMES) as Outcome[]).map((o) => (
              <span key={o} className="inline-flex items-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: OUTCOMES[o].color }}
                />
                {counts[o]} {OUTCOMES[o].label}
              </span>
            ))}
          </div>

          <p className="mt-4 text-xs leading-relaxed text-[#c5cad6]">{review.advice}</p>
        </div>

        <table className="w-full self-start text-xs">
          <thead>
            <tr className="border-b border-[#232732] text-left text-[#7d8597]">
              <th className="pb-2 font-medium">Solved within goal</th>
              <th className="pb-2 text-right font-medium">Before</th>
              <th className="pb-2 text-right font-medium">Now</th>
            </tr>
          </thead>
          <tbody>
            {review.byDifficulty.map((d) => (
              <tr key={d.difficulty} className="border-b border-[#1d212b] last:border-0">
                <td className="py-2.5 text-[#d8dce6]">
                  <span
                    className="mr-2 inline-block h-2 w-2 rounded-full"
                    style={{ backgroundColor: DIFFICULTY_COLORS[d.difficulty] }}
                  />
                  {d.difficulty}{" "}
                  <span className="text-[#7d8597]">
                    in {goalMinsFor(d.difficulty, settings)}m
                  </span>
                </td>
                <td className="py-2.5 text-right font-mono text-[#8b93a7] tabular-nums">
                  {d.previousCount ? `${d.previousOnTarget} of ${d.previousCount}` : "none"}
                </td>
                <td className="py-2.5 text-right font-mono text-white tabular-nums">
                  {d.recentCount ? `${d.recentOnTarget} of ${d.recentCount}` : "none"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

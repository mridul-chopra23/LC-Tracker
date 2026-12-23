"use client";

import { LEVEL_IDS, LEVELS } from "@/lib/level";
import {
  FAST_MINS,
  formatChange,
  SOLVE_POINTS,
  STREAK_BONUS,
  STREAK_LENGTH,
  TIERS,
  type RankResult,
} from "@/lib/rank";
import type { Attempt } from "@/lib/types";
import { RankEmblem } from "@/components/RankEmblem";

const RECENT = 5;

export function RankCard({
  rank,
  onSelectAttempt,
}: {
  rank: RankResult;
  onSelectAttempt?: (attempt: Attempt) => void;
}) {
  const { points, nextAt, stepStart, color } = rank;
  const filled =
    nextAt === null ? 100 : ((points - stepStart) / (nextAt - stepStart)) * 100;
  const recent = rank.entries.slice(-RECENT).reverse();

  return (
    <section className="rounded-xl border border-[#232732] bg-[#14171f] p-5">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div>
          <div className="flex items-center gap-4">
            <RankEmblem tier={rank.tier} size={68} />
            <div className="min-w-0 flex-1">
              <h3 className="text-xs text-[#8b93a7]">Your Rank</h3>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="text-xl font-bold" style={{ color }}>
                  {rank.label}
                </span>
                <span className="font-mono text-sm text-white tabular-nums">
                  {points.toLocaleString("en-US")} pts
                </span>
              </div>
              <div
                className="mt-2 h-2 overflow-hidden rounded-full bg-[#232732]"
                role="progressbar"
                aria-label="Progress to next rank"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(filled)}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-700"
                  style={{ width: `${filled}%`, backgroundColor: color }}
                />
              </div>
              <p className="mt-1.5 text-xs text-[#8b93a7]">
                {nextAt === null
                  ? "Top of the ladder. Nothing left to climb."
                  : `${nextAt - points} pts to ${rank.nextLabel}`}
                {rank.peak.label !== rank.label && ` · best ${rank.peak.label}`}
              </p>
            </div>
          </div>

          <ol className="mt-5 grid grid-cols-4 gap-y-3 sm:grid-cols-8">
            {TIERS.map((tier, i) => (
              <li
                key={tier.name}
                title={`${tier.name}: from ${tier.floor.toLocaleString("en-US")} pts`}
                aria-current={i === rank.tier ? "step" : undefined}
                className={`flex flex-col items-center gap-1 text-[10px] ${
                  i === rank.tier
                    ? "font-semibold text-white"
                    : i < rank.tier
                      ? "text-[#aeb5c5]"
                      : "text-[#7d8597]"
                }`}
              >
                <span className={i > rank.tier ? "opacity-35 grayscale" : ""}>
                  <RankEmblem tier={i} size={26} />
                </span>
                {tier.name}
              </li>
            ))}
          </ol>
        </div>

        <div>
          <h4 className="text-xs font-medium text-[#8b93a7]">Latest points</h4>
          {recent.length === 0 ? (
            <p className="mt-2 text-xs text-[#7d8597]">
              Solve your first question to start climbing.
            </p>
          ) : (
            <ul className="mt-1">
              {recent.map(({ attempt, change, reasons }) => (
                <li key={attempt.id} className="border-b border-[#1d212b] last:border-0">
                  <button
                    type="button"
                    onClick={() => onSelectAttempt?.(attempt)}
                    className="flex w-full items-center gap-3 py-2 text-left text-xs hover:opacity-80"
                  >
                    <span className="min-w-0 flex-1 truncate text-[#d8dce6]">
                      {attempt.title}
                    </span>
                    <span className="shrink-0 text-[11px] text-[#7d8597]">
                      {reasons.join(", ")}
                    </span>
                    <span
                      className="w-9 shrink-0 text-right font-mono font-semibold tabular-nums"
                      style={{
                        color: change > 0 ? "#7dd8a3" : change < 0 ? "#f27d87" : "#8b93a7",
                      }}
                    >
                      {formatChange(change)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <details className="mt-3 text-xs text-[#8b93a7]">
            <summary className="cursor-pointer font-medium text-[#aeb5c5] hover:text-white">
              How points work
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-4 leading-relaxed">
              <li>
                Solving earns points by level:{" "}
                {LEVEL_IDS.map((l) => `${LEVELS[l].name} ${SOLVE_POINTS[l]}`).join(", ")}.
              </li>
              <li>
                Half as much again for a fast solve: Easy in {FAST_MINS.Easy}m, Medium in{" "}
                {FAST_MINS.Medium}m, Hard in {FAST_MINS.Hard}m.
              </li>
              <li>
                +{STREAK_BONUS} on each new question from your {STREAK_LENGTH}rd solve in a row.
              </li>
              <li>Solving the same question again earns a quarter of the points.</li>
              <li>
                Unsolved questions are free in Bronze, then cost {TIERS[1].loss} to{" "}
                {TIERS[TIERS.length - 1].loss} points as you climb.
              </li>
              <li>You never drop out of a tier you have reached.</li>
            </ul>
          </details>
        </div>
      </div>
    </section>
  );
}

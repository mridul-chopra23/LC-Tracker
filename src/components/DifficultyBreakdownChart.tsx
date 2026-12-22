"use client";

import { useMemo } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Attempt } from "@/lib/types";
import { computeDifficultyStats, DIFFICULTY_COLORS } from "@/lib/stats";

export function DifficultyBreakdownChart({ attempts }: { attempts: Attempt[] }) {
  const stats = useMemo(() => computeDifficultyStats(attempts), [attempts]);
  const chartData = useMemo(
    () =>
      stats
        .filter((s) => s.count > 0)
        .map((s) => ({
          name: s.difficulty,
          value: s.count,
          proportion: s.proportion,
          successRate: s.successRate,
          color: DIFFICULTY_COLORS[s.difficulty],
        })),
    [stats]
  );

  return (
    <div className="flex flex-col rounded-xl border border-[#232732] bg-[#14171f] p-5">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-[#f1f3f7]">
            Difficulty Breakdown
          </h3>
          <p className="text-xs text-[#7d8597]">Attempt share by level</p>
        </div>
      </div>

      {attempts.length === 0 ? (
        <div className="flex h-64 items-center justify-center text-sm text-[#6d7486]">
          No attempts yet
        </div>
      ) : (
        <div className="relative h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={58}
                outerRadius={86}
                paddingAngle={2}
                stroke="#14171f"
                strokeWidth={2}
              >
                {chartData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const item = payload[0].payload as (typeof chartData)[number];
                  return (
                    <div className="rounded-lg border border-[#2c3140] bg-[#1a1e28] px-3 py-2 text-xs shadow-xl">
                      <div className="mb-1 flex items-center gap-1.5 font-semibold text-white">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        {item.name}
                      </div>
                      <div className="space-y-0.5 font-mono text-[#c5cad6] tabular-nums">
                        <div>
                          Count: <span className="text-white">{item.value}</span>
                        </div>
                        <div>
                          Share:{" "}
                          <span className="text-white">{item.proportion}%</span>
                        </div>
                        <div>
                          Solved:{" "}
                          <span className="text-white">{item.successRate}%</span>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-3xl font-bold text-white tabular-nums">
              {attempts.length}
            </span>
            <span className="text-[11px] uppercase tracking-wider text-[#7d8597]">
              attempts
            </span>
          </div>
        </div>
      )}

      <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[#232732] pt-3.5">
        {stats.map((s) => (
          <div
            key={s.difficulty}
            className="rounded-lg bg-[#191d26] px-2.5 py-2 text-center"
          >
            <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#aeb5c5]">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: DIFFICULTY_COLORS[s.difficulty] }}
              />
              {s.difficulty}
            </div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-white tabular-nums">
              {s.count}{" "}
              <span className="text-[11px] font-normal text-[#7d8597]">
                ({s.proportion}%)
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

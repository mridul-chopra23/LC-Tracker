"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Target,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { Attempt, Difficulty } from "@/lib/types";
import { DIFFICULTY_COLORS } from "@/lib/stats";
import { buildWeeklySummaries } from "@/lib/weekly";
import { AttemptsTable } from "@/components/AttemptsTable";

interface WeeklyReviewViewProps {
  attempts: Attempt[];
  onEdit: (attempt: Attempt) => void;
  onDelete: (id: string) => void;
  onToggleSolved: (attempt: Attempt) => void;
}

function DeltaPill({ value, suffix = "" }: { value: number | null; suffix?: string }) {
  if (value === null) {
    return <span className="text-[11px] text-[#6d7486]">First logged week</span>;
  }
  if (value === 0) {
    return <span className="text-[11px] text-[#8b93a7]">Same as prev week</span>;
  }
  const positive = value > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 font-mono text-[11px] font-medium ${
        positive ? "text-[#7dd8a3]" : "text-[#f27d87]"
      }`}
    >
      {positive ? (
        <TrendingUp className="h-3 w-3" />
      ) : (
        <TrendingDown className="h-3 w-3" />
      )}
      {positive ? `+${value}` : value}
      {suffix} vs prev week
    </span>
  );
}

function accuracyColor(pct: number): string {
  if (pct >= 70) return "#7dd8a3";
  if (pct >= 40) return "#f2c46d";
  return "#f27d87";
}

export function WeeklyReviewView({
  attempts,
  onEdit,
  onDelete,
  onToggleSolved,
}: WeeklyReviewViewProps) {
  // Ordered oldest -> newest for chart
  const weeks = useMemo(() => buildWeeklySummaries(attempts), [attempts]);
  const [selectedStart, setSelectedStart] = useState<string>("");

  useEffect(() => {
    if (weeks.length === 0) {
      setSelectedStart("");
      return;
    }
    if (!selectedStart || !weeks.some((w) => w.weekStart === selectedStart)) {
      setSelectedStart(weeks[weeks.length - 1].weekStart);
    }
  }, [weeks, selectedStart]);

  if (weeks.length === 0) {
    return (
      <div className="rounded-2xl border border-[#232732] bg-[#14171f] p-10 text-center">
        <CalendarDays className="mx-auto mb-3 h-7 w-7 text-[#6d7486]" />
        <h2 className="text-base font-semibold text-white">No weekly data yet</h2>
        <p className="mt-1 text-xs text-[#7d8597]">
          Log your first LeetCode attempt to generate your weekly count and accuracy review.
        </p>
      </div>
    );
  }

  const selectedIndex = Math.max(
    0,
    weeks.findIndex((w) => w.weekStart === selectedStart)
  );
  const activeWeek = weeks[selectedIndex];
  const weeksNewestFirst = [...weeks].reverse();

  const chartData = weeks.map((w) => ({
    weekStart: w.weekStart,
    label: w.rangeLabel,
    isoWeekLabel: w.isoWeekLabel,
    total: w.total,
    solved: w.solved,
    accuracy: w.accuracy,
  }));

  return (
    <div className="space-y-6">
      {/* Header & Week Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#232732] bg-gradient-to-br from-[#161a24] to-[#11141b] p-5">
        <div>
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4.5 w-4.5 text-[#7dd8a3]" />
            <h2 className="text-lg font-semibold text-white">Weekly Review</h2>
            <span className="rounded-full bg-[#1d2230] px-2 py-0.5 font-mono text-[11px] text-[#9ca3b5]">
              {activeWeek.isoWeekLabel}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#8b93a7]">
            Mon–Sun snapshot of how many questions you practiced and your solve accuracy.
          </p>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl border border-[#272c3a] bg-[#0f1218] p-1">
          <button
            type="button"
            disabled={selectedIndex <= 0}
            onClick={() => setSelectedStart(weeks[selectedIndex - 1].weekStart)}
            className="rounded-lg p-1.5 text-[#aeb5c5] transition hover:bg-[#1e2330] hover:text-white disabled:opacity-35"
            title="Previous week"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[140px] px-2 text-center font-mono text-xs font-medium text-white">
            {activeWeek.rangeLabel}
          </span>
          <button
            type="button"
            disabled={selectedIndex >= weeks.length - 1}
            onClick={() => setSelectedStart(weeks[selectedIndex + 1].weekStart)}
            className="rounded-lg p-1.5 text-[#aeb5c5] transition hover:bg-[#1e2330] hover:text-white disabled:opacity-35"
            title="Next week"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Selected Week KPIs */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#232732] bg-[#14171f] p-4">
          <div className="flex items-center justify-between text-xs text-[#8b93a7]">
            <span>Questions Attempted</span>
            <Target className="h-4 w-4 text-[#f2c46d]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
            {activeWeek.total}
          </div>
          <div className="mt-1">
            <DeltaPill value={activeWeek.countDelta} />
          </div>
        </div>

        <div className="rounded-xl border border-[#232732] bg-[#14171f] p-4">
          <div className="flex items-center justify-between text-xs text-[#8b93a7]">
            <span>Accuracy Rate</span>
            <CheckCircle2 className="h-4 w-4 text-[#7dd8a3]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className="font-mono text-2xl font-bold tabular-nums"
              style={{ color: accuracyColor(activeWeek.accuracy) }}
            >
              {activeWeek.accuracy}%
            </span>
            <span className="font-mono text-xs text-[#7d8597] tabular-nums">
              {activeWeek.solved}/{activeWeek.total} solved
            </span>
          </div>
          <div className="mt-1">
            <DeltaPill value={activeWeek.accuracyDelta} suffix="%" />
          </div>
        </div>

        <div className="rounded-xl border border-[#232732] bg-[#14171f] p-4">
          <div className="flex items-center justify-between text-xs text-[#8b93a7]">
            <span>Time & Consistency</span>
            <Clock className="h-4 w-4 text-[#7dd8a3]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold text-white tabular-nums">
              {activeWeek.totalHours}h
            </span>
            <span className="font-mono text-xs text-[#7d8597] tabular-nums">
              avg {activeWeek.avgMins}m
            </span>
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#aeb5c5]">
            {activeWeek.activeDays} / 7 active days
          </div>
        </div>

        <div className="rounded-xl border border-[#232732] bg-[#14171f] p-4">
          <div className="mb-2 text-xs text-[#8b93a7]">By Difficulty</div>
          <div className="space-y-1.5 font-mono text-xs tabular-nums">
            {(["Easy", "Medium", "Hard"] as Difficulty[]).map((d) => {
              const st = activeWeek.byDifficulty[d];
              return (
                <div key={d} className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-sans text-[#c5cad6]">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: DIFFICULTY_COLORS[d] }}
                    />
                    {d}
                  </span>
                  <span className="text-[#f1f3f7]">
                    {st.solved}/{st.count}{" "}
                    <span className="text-[11px] text-[#7d8597]">
                      ({st.count > 0 ? `${st.accuracy}%` : "—"})
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Mon–Sun Daily Breakdown Strip */}
      <section className="rounded-xl border border-[#232732] bg-[#14171f] p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">
            Daily Breakdown ({activeWeek.rangeLabel})
          </h3>
          <span className="text-xs text-[#7d8597]">Count & accuracy per day</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-7">
          {activeWeek.days.map((day) => {
            const active = day.count > 0;
            return (
              <div
                key={day.isoDate}
                className={`rounded-lg border p-3 text-center ${
                  active
                    ? "border-[#2a3142] bg-[#191d27]"
                    : "border-[#1f232e] bg-[#11141b]/60 opacity-60"
                }`}
              >
                <div className="text-[11px] font-medium text-[#8b93a7]">
                  {day.weekday}
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
                  {day.count}
                </div>
                <div
                  className="mt-0.5 font-mono text-[11px] tabular-nums"
                  style={{ color: active ? accuracyColor(day.accuracy) : "#5d6475" }}
                >
                  {active ? `${day.accuracy}%` : "—"}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Weekly Count & Accuracy Chart + History Table */}
      <section className="grid gap-6 lg:grid-cols-5">
        <div className="rounded-xl border border-[#232732] bg-[#14171f] p-5 lg:col-span-3">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Questions & Accuracy Over Time
              </h3>
              <p className="text-xs text-[#7d8597]">
                Bars = questions attempted · Line = accuracy % · Click a bar to inspect
              </p>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                onClick={(state) => {
                  const pt = state?.activePayload?.[0]?.payload as
                    | (typeof chartData)[number]
                    | undefined;
                  if (pt) setSelectedStart(pt.weekStart);
                }}
              >
                <CartesianGrid
                  stroke="#222633"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#7d8597", fontSize: 11 }}
                  axisLine={{ stroke: "#2a2f3d" }}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  allowDecimals={false}
                  tick={{ fill: "#7d8597", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 100]}
                  unit="%"
                  tick={{ fill: "#7d8597", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.03)" }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0].payload as (typeof chartData)[number];
                    return (
                      <div className="rounded-lg border border-[#2f3546] bg-[#191d27]/95 p-3 text-xs shadow-xl">
                        <div className="font-semibold text-white">{d.label}</div>
                        <div className="mt-1 space-y-0.5 font-mono text-[#aeb5c5] tabular-nums">
                          <div>
                            Attempted: <span className="text-white">{d.total}</span>
                          </div>
                          <div>
                            Solved: <span className="text-[#7dd8a3]">{d.solved}</span>
                          </div>
                          <div>
                            Accuracy:{" "}
                            <span style={{ color: accuracyColor(d.accuracy) }}>
                              {d.accuracy}%
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar
                  yAxisId="left"
                  dataKey="total"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={48}
                  style={{ cursor: "pointer" }}
                >
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.weekStart}
                      fill={
                        entry.weekStart === activeWeek.weekStart
                          ? "#f2c46d"
                          : "#2f384e"
                      }
                    />
                  ))}
                </Bar>
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="accuracy"
                  stroke="#7dd8a3"
                  strokeWidth={2.2}
                  dot={{ r: 4, fill: "#7dd8a3", stroke: "#14171f", strokeWidth: 1.5 }}
                  activeDot={{ r: 5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-[#232732] bg-[#14171f] lg:col-span-2">
          <div className="border-b border-[#232732] px-5 py-3.5">
            <h3 className="text-sm font-semibold text-white">All Weeks</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#232732] bg-[#11141b] text-[11px] font-medium uppercase tracking-wider text-[#7d8597]">
                  <th className="px-4 py-2.5">Week</th>
                  <th className="px-3 py-2.5 text-right">Count</th>
                  <th className="px-3 py-2.5 text-right">Solved</th>
                  <th className="px-4 py-2.5 text-right">Accuracy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1d212b] font-mono tabular-nums">
                {weeksNewestFirst.map((w) => {
                  const selected = w.weekStart === activeWeek.weekStart;
                  return (
                    <tr
                      key={w.weekStart}
                      onClick={() => setSelectedStart(w.weekStart)}
                      className={`cursor-pointer transition ${
                        selected ? "bg-[#1f2636]" : "hover:bg-[#191d27]"
                      }`}
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-sans">
                        <div className="font-medium text-white">{w.rangeLabel}</div>
                        <div className="font-mono text-[10px] text-[#7d8597]">
                          {w.isoWeekLabel}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right text-white">{w.total}</td>
                      <td className="px-3 py-3 text-right text-[#aeb5c5]">
                        {w.solved}
                      </td>
                      <td
                        className="px-4 py-3 text-right font-semibold"
                        style={{ color: accuracyColor(w.accuracy) }}
                      >
                        {w.accuracy}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Attempts logged in selected week */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-white">
          Questions in {activeWeek.rangeLabel} ({activeWeek.total})
        </h3>
        <AttemptsTable
          attempts={activeWeek.attempts}
          onEdit={onEdit}
          onDelete={onDelete}
          onToggleSolved={onToggleSolved}
        />
      </section>
    </div>
  );
}

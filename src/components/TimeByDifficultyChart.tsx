"use client";

import { useMemo, useState } from "react";
import {
  CartesianGrid,
  ComposedChart,
  Customized,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Attempt, ChartSettings, Difficulty } from "@/lib/types";
import {
  formatDisplayDate,
  formatDurationClock,
  formatShortDate,
  secondsToMinutes,
} from "@/lib/duration";
import { DIFFICULTIES, DIFFICULTY_COLORS } from "@/lib/stats";

interface ChartPoint {
  index: number;
  id: string;
  title: string;
  date: string;
  shortDate: string;
  loggedAt: string | null;
  difficulty: Difficulty;
  durationSeconds: number;
  mins: number;
  rawMins: number;
  solved: boolean;
  remarks: string;
  easyMins: number | null;
  mediumMins: number | null;
  hardMins: number | null;
}

interface CustomDotProps {
  cx?: number | null;
  cy?: number | null;
  payload?: ChartPoint;
  difficulty: Difficulty;
}

function AttemptDot({ cx, cy, payload, difficulty }: CustomDotProps) {
  // Each series is null for the other difficulties' attempts; those have no position.
  if (cx == null || cy == null || payload?.difficulty !== difficulty) return null;
  const color = DIFFICULTY_COLORS[difficulty];
  const isSolved = payload.solved;
  return (
    <circle
      cx={cx}
      cy={cy}
      r={5}
      fill={isSolved ? color : "#14171f"}
      stroke={color}
      strokeWidth={isSolved ? 1.5 : 2.2}
      style={{ cursor: "pointer" }}
    />
  );
}

interface DayGroup {
  date: string;
  label: string;
  first: number;
  count: number;
}

const AXIS_PADDING = 12;

/** Horizontal distance between neighbouring attempts. */
function slotWidth(axisWidth: number, attemptCount: number): number {
  return attemptCount > 1 ? (axisWidth - 2 * AXIS_PADDING) / (attemptCount - 1) : 0;
}

/** Clock time an attempt was logged, or null if that isn't a real time on its date. */
function formatLoggedTime(date: string, createdAt: string): string | null {
  // Seeded and imported attempts carry a placeholder time on an exact minute.
  if (createdAt.endsWith(":00.000Z")) return null;
  const logged = new Date(createdAt);
  if (Number.isNaN(logged.getTime())) return null;
  // Backdated attempts were logged on a different day than they were done.
  if (logged.toLocaleDateString("en-CA") !== date) return null;
  return logged.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/** Shades every other day so attempts from the same day read as one group. */
function DayBands({
  days,
  attemptCount,
  offset,
}: {
  days: DayGroup[];
  attemptCount: number;
  offset?: { left: number; top: number; width: number; height: number };
}) {
  if (!offset) return null;
  const step = slotWidth(offset.width, attemptCount);
  const left = offset.left;
  const right = left + offset.width;
  return (
    <g>
      {days.map((day, i) => {
        if (i % 2 === 1) return null;
        const start = left + AXIS_PADDING + (day.first - 1.5) * step;
        const x1 = i === 0 ? left : start;
        const x2 = i === days.length - 1 ? right : start + day.count * step;
        return (
          <rect
            key={day.date}
            className="day-band"
            x={x1}
            y={offset.top}
            width={Math.max(0, x2 - x1)}
            height={offset.height}
            fill="#ffffff"
            fillOpacity={0.025}
          />
        );
      })}
    </g>
  );
}

/** Date label centred under all of that day's attempts. */
function DayTick({
  x = 0,
  y = 0,
  width = 0,
  payload,
  days,
  attemptCount,
}: {
  x?: number;
  y?: number;
  width?: number;
  payload?: { value: number };
  days: DayGroup[];
  attemptCount: number;
}) {
  const day = days.find((d) => d.first === payload?.value);
  if (!day) return null;
  const centre = x + (slotWidth(width, attemptCount) * (day.count - 1)) / 2;
  return (
    <text x={centre} y={y} dy="0.71em" textAnchor="middle" fill="#7d8597" fontSize={11}>
      {day.label}
    </text>
  );
}

export function TimeByDifficultyChart({
  attempts,
  settings,
  onSelectAttempt,
}: {
  attempts: Attempt[];
  settings: ChartSettings;
  onSelectAttempt?: (attempt: Attempt) => void;
}) {
  const [visible, setVisible] = useState<Record<Difficulty, boolean>>({
    Easy: true,
    Medium: true,
    Hard: true,
  });
  const [showLines, setShowLines] = useState(false);

  const sortedAttempts = useMemo(
    () =>
      [...attempts].sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.createdAt.localeCompare(b.createdAt);
      }),
    [attempts]
  );

  const data: ChartPoint[] = useMemo(
    () =>
      sortedAttempts.map((a, idx) => {
        const rawMins = secondsToMinutes(a.durationSeconds);
        const capped = Math.min(rawMins, settings.yAxisCapMins);
        return {
          index: idx + 1,
          id: a.id,
          title: a.title,
          date: a.date,
          shortDate: formatShortDate(a.date),
          loggedAt: formatLoggedTime(a.date, a.createdAt),
          difficulty: a.difficulty,
          durationSeconds: a.durationSeconds,
          mins: capped,
          rawMins,
          solved: a.solved,
          remarks: a.remarks,
          easyMins: a.difficulty === "Easy" ? capped : null,
          mediumMins: a.difficulty === "Medium" ? capped : null,
          hardMins: a.difficulty === "Hard" ? capped : null,
        };
      }),
    [sortedAttempts, settings.yAxisCapMins]
  );

  // Attempts are already in the order they were logged, so each day is one run.
  const days: DayGroup[] = useMemo(() => {
    const groups: DayGroup[] = [];
    for (const pt of data) {
      const last = groups[groups.length - 1];
      if (last?.date === pt.date) last.count += 1;
      else
        groups.push({ date: pt.date, label: pt.shortDate, first: pt.index, count: 1 });
    }
    return groups;
  }, [data]);

  const toggleDifficulty = (d: Difficulty) => {
    setVisible((prev) => ({ ...prev, [d]: !prev[d] }));
  };

  return (
    <div className="flex flex-col rounded-xl border border-[#232732] bg-[#14171f] p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#f1f3f7]">
            Time by Difficulty
          </h3>
          <p className="text-xs text-[#7d8597]">
            Filled dots = solved · Hollow rings = unsolved · Dashed lines = goal
            targets · Shading groups each day, in the order logged
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {DIFFICULTIES.map((d) => {
            const active = visible[d];
            const goal =
              d === "Easy"
                ? settings.easyGoalMins
                : d === "Medium"
                ? settings.mediumGoalMins
                : settings.hardGoalMins;
            return (
              <button
                key={d}
                type="button"
                onClick={() => toggleDifficulty(d)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? "border-[#2e3444] bg-[#1b1f29] text-[#f1f3f7]"
                    : "border-transparent bg-[#181b23]/60 text-[#5d6475] opacity-60 hover:opacity-90"
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: DIFFICULTY_COLORS[d] }}
                />
                {d}
                <span className="font-mono text-[10px] text-[#7d8597]">
                  ({goal}m)
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setShowLines((v) => !v)}
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
              showLines
                ? "border-[#7dd8a3]/40 bg-[#7dd8a3]/10 text-[#7dd8a3]"
                : "border-[#2e3444] bg-[#1b1f29] text-[#8b93a7] hover:text-white"
            }`}
          >
            {showLines ? "Lines: On" : "Lines: Off"}
          </button>
        </div>
      </div>

      {data.length === 0 ? (
        <div className="flex h-72 items-center justify-center text-sm text-[#6d7486]">
          Log your first attempt to see timing trends.
        </div>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={data}
              margin={{ top: 10, right: 58, left: -8, bottom: 4 }}
              onClick={(state) => {
                if (!onSelectAttempt || !state?.activePayload?.[0]?.payload) return;
                const pt = state.activePayload[0].payload as ChartPoint;
                const found = sortedAttempts.find((a) => a.id === pt.id);
                if (found) onSelectAttempt(found);
              }}
            >
              <Customized
                component={<DayBands days={days} attemptCount={data.length} />}
              />
              <CartesianGrid
                stroke="#222633"
                strokeDasharray="3 3"
                vertical={false}
              />
              <XAxis
                dataKey="index"
                ticks={days.map((d) => d.first)}
                padding={{ left: AXIS_PADDING, right: AXIS_PADDING }}
                tickFormatter={(val: number) => {
                  const pt = data[val - 1];
                  return pt ? pt.shortDate : "";
                }}
                tick={<DayTick days={days} attemptCount={data.length} />}
                axisLine={{ stroke: "#2a2f3d" }}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                domain={[0, settings.yAxisCapMins]}
                tick={{ fill: "#7d8597", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                unit="m"
              />

              {visible.Easy && (
                <ReferenceLine
                  y={settings.easyGoalMins}
                  stroke={DIFFICULTY_COLORS.Easy}
                  strokeDasharray="5 5"
                  strokeOpacity={0.65}
                  label={{
                    value: `Easy ${settings.easyGoalMins}m`,
                    position: "right",
                    fill: DIFFICULTY_COLORS.Easy,
                    fontSize: 10,
                  }}
                />
              )}
              {visible.Medium && (
                <ReferenceLine
                  y={settings.mediumGoalMins}
                  stroke={DIFFICULTY_COLORS.Medium}
                  strokeDasharray="5 5"
                  strokeOpacity={0.65}
                  label={{
                    value: `Med ${settings.mediumGoalMins}m`,
                    position: "right",
                    fill: DIFFICULTY_COLORS.Medium,
                    fontSize: 10,
                  }}
                />
              )}
              {visible.Hard && (
                <ReferenceLine
                  y={settings.hardGoalMins}
                  stroke={DIFFICULTY_COLORS.Hard}
                  strokeDasharray="5 5"
                  strokeOpacity={0.65}
                  label={{
                    value: `Hard ${settings.hardGoalMins}m`,
                    position: "right",
                    fill: DIFFICULTY_COLORS.Hard,
                    fontSize: 10,
                  }}
                />
              )}

              <Tooltip
                cursor={{ stroke: "#3b4254", strokeDasharray: "3 3" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const pt = payload[0].payload as ChartPoint;
                  return (
                    <div className="max-w-xs rounded-lg border border-[#2f3546] bg-[#191d27]/95 p-3 text-xs shadow-2xl backdrop-blur">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span
                          className="inline-flex items-center gap-1.5 font-semibold"
                          style={{ color: DIFFICULTY_COLORS[pt.difficulty] }}
                        >
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{
                              backgroundColor: DIFFICULTY_COLORS[pt.difficulty],
                            }}
                          />
                          {pt.difficulty}
                        </span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                            pt.solved
                              ? "bg-[#7dd8a3]/15 text-[#7dd8a3]"
                              : "bg-[#f27d87]/15 text-[#f27d87]"
                          }`}
                        >
                          {pt.solved ? "Solved" : "Unsolved"}
                        </span>
                      </div>
                      <div className="font-medium text-white">{pt.title}</div>
                      <div className="mt-1.5 flex items-center gap-3 font-mono text-[#aeb5c5] tabular-nums">
                        <span>
                          {formatDisplayDate(pt.date)}
                          {pt.loggedAt && ` · ${pt.loggedAt}`}
                        </span>
                        <span className="text-white">
                          {formatDurationClock(pt.durationSeconds)} ({pt.rawMins}
                          m)
                        </span>
                      </div>
                      {pt.remarks && (
                        <p className="mt-2 line-clamp-3 border-t border-[#272c3a] pt-1.5 text-[11px] leading-relaxed text-[#9ca3b5]">
                          {pt.remarks}
                        </p>
                      )}
                    </div>
                  );
                }}
              />

              {visible.Easy && showLines && (
                <Line
                  type="monotone"
                  dataKey="easyMins"
                  stroke={DIFFICULTY_COLORS.Easy}
                  strokeWidth={1.75}
                  connectNulls
                  dot={false}
                  isAnimationActive={false}
                />
              )}
              {visible.Medium && showLines && (
                <Line
                  type="monotone"
                  dataKey="mediumMins"
                  stroke={DIFFICULTY_COLORS.Medium}
                  strokeWidth={1.75}
                  connectNulls
                  dot={false}
                  isAnimationActive={false}
                />
              )}
              {visible.Hard && showLines && (
                <Line
                  type="monotone"
                  dataKey="hardMins"
                  stroke={DIFFICULTY_COLORS.Hard}
                  strokeWidth={1.75}
                  connectNulls
                  dot={false}
                  isAnimationActive={false}
                />
              )}

              {visible.Easy && (
                <Scatter
                  name="Easy"
                  dataKey="easyMins"
                  fill={DIFFICULTY_COLORS.Easy}
                  isAnimationActive={false}
                  shape={(props: unknown) => (
                    <AttemptDot
                      {...(props as CustomDotProps)}
                      difficulty="Easy"
                    />
                  )}
                />
              )}
              {visible.Medium && (
                <Scatter
                  name="Medium"
                  dataKey="mediumMins"
                  fill={DIFFICULTY_COLORS.Medium}
                  isAnimationActive={false}
                  shape={(props: unknown) => (
                    <AttemptDot
                      {...(props as CustomDotProps)}
                      difficulty="Medium"
                    />
                  )}
                />
              )}
              {visible.Hard && (
                <Scatter
                  name="Hard"
                  dataKey="hardMins"
                  fill={DIFFICULTY_COLORS.Hard}
                  isAnimationActive={false}
                  shape={(props: unknown) => (
                    <AttemptDot
                      {...(props as CustomDotProps)}
                      difficulty="Hard"
                    />
                  )}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

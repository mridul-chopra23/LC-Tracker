"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Brain,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  Shuffle,
  Sparkles,
  Timer,
} from "lucide-react";
import type { BlindRecommendation, ChartSettings, CoachReport, Difficulty } from "@/lib/types";
import { getLeetCodeUrl } from "@/lib/duration";
import { DifficultyBadge } from "@/components/DifficultyBadge";

interface CoachViewProps {
  settings: ChartSettings;
  /** e.g. "Gold 2" */
  rankLabel: string;
  refreshToken: number;
  onStartBlindAttempt: (rec: BlindRecommendation) => void;
}

export function CoachView({
  settings,
  rankLabel,
  refreshToken,
  onStartBlindAttempt,
}: CoachViewProps) {
  const [report, setReport] = useState<CoachReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [difficulty, setDifficulty] = useState<"All" | Difficulty>("All");
  const [includePaid, setIncludePaid] = useState(false);
  const [seed, setSeed] = useState(1);
  const [skippedIds, setSkippedIds] = useState<number[]>([]);
  const [showTopicsList, setShowTopicsList] = useState(true);
  const [useOllama, setUseOllama] = useState(false);
  const [ollamaModel, setOllamaModel] = useState("llama3.2:1b");
  const [revealedMap, setRevealedMap] = useState<Record<number, string[]>>({});

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      sp.set("difficulty", difficulty);
      sp.set("count", "3");
      sp.set("includePaid", includePaid ? "1" : "0");
      sp.set("seed", String(seed));
      if (skippedIds.length > 0) sp.set("exclude", skippedIds.join(","));
      if (useOllama) {
        sp.set("useOllama", "1");
        sp.set("ollamaModel", ollamaModel.trim() || "llama3.2:1b");
      }

      const res = await fetch(`/api/coach?${sp.toString()}`);
      if (!res.ok) return;
      const data = (await res.json()) as { report: CoachReport };
      setReport(data.report);
    } finally {
      setLoading(false);
    }
  }, [difficulty, includePaid, seed, skippedIds, useOllama, ollamaModel]);

  useEffect(() => {
    void loadReport();
  }, [loadReport, refreshToken]);

  const handleShuffle = () => {
    setRevealedMap({});
    setSeed((s) => s + 7919);
  };

  const handleSkip = (id: number) => {
    setSkippedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const handleRevealTopics = async (id: number) => {
    const res = await fetch(`/api/coach/reveal?number=${id}`);
    if (!res.ok) return;
    const data = (await res.json()) as { topics: string[] };
    setRevealedMap((prev) => ({ ...prev, [id]: data.topics }));
  };

  const critical = report?.topics.filter((t) => t.urgency === "critical") ?? [];
  const needsPractice =
    report?.topics.filter((t) => t.urgency === "needs_practice") ?? [];
  const solid = report?.topics.filter((t) => t.urgency === "solid") ?? [];
  const maxScore = Math.max(
    1,
    ...(report?.topics.map((t) => t.needScore) ?? [1])
  );

  return (
    <div className="space-y-6">
      {/* Coach Briefing Card */}
      <div className="rounded-2xl border border-[#232732] bg-gradient-to-br from-[#161b26] via-[#131720] to-[#11141c] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#7dd8a3]/12 px-2.5 py-0.5 text-[11px] font-medium text-[#7dd8a3] ring-1 ring-[#7dd8a3]/30">
                <Brain className="h-3 w-3" /> Practice Coach
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#1d2230] px-2.5 py-0.5 font-mono text-[11px] text-[#aeb5c5]">
                <Timer className="h-3 w-3 text-[#f2c46d]" /> Goals: Easy {settings.easyGoalMins}m · Medium {settings.mediumGoalMins}m · Hard {settings.hardGoalMins}m
              </span>
              <span className="rounded-full bg-[#1d2230] px-2.5 py-0.5 text-[11px] text-[#9ca3b5]">
                {report?.engine === "ollama"
                  ? `Local LLM (${report.ollamaModel})`
                  : "Built-in Coach Engine"}
              </span>
            </div>

            <p className="mt-2 text-sm leading-relaxed text-[#e6e8ee]">
              {loading && !report ? "Analyzing your practice log..." : report?.summary}
            </p>
          </div>

          <button
            type="button"
            onClick={handleShuffle}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-[#2c3345] bg-[#1a202d] px-3.5 py-2 text-xs font-medium text-[#e6e8ee] transition hover:border-[#7dd8a3]/50 hover:text-white disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Shuffle className="h-3.5 w-3.5" />
            )}
            New Blind Picks
          </button>
        </div>

        {/* Summary pills + optional Ollama toggle */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#232732] pt-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 font-mono text-[#f27d87] tabular-nums">
              <span className="h-2 w-2 rounded-full bg-[#f27d87]" />
              {report?.counts.unsolvedAttempts ?? 0} unsolved
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[#f2c46d] tabular-nums">
              <span className="h-2 w-2 rounded-full bg-[#f2c46d]" />
              {report?.counts.overGoalSolvedAttempts ?? 0} solved over goal
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[#7dd8a3] tabular-nums">
              <span className="h-2 w-2 rounded-full bg-[#7dd8a3]" />
              {report?.counts.withinGoalSolvedAttempts ?? 0} solved within goal
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#7d8597]">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={useOllama}
                onChange={(e) => setUseOllama(e.target.checked)}
                className="accent-[#7dd8a3]"
              />
              <Sparkles className="h-3 w-3" />
              Use local Ollama LLM (optional)
            </label>
            {useOllama && (
              <input
                type="text"
                value={ollamaModel}
                onChange={(e) => setOllamaModel(e.target.value)}
                placeholder="llama3.2:1b"
                className="w-28 rounded border border-[#2a2f3e] bg-[#0f1218] px-2 py-0.5 font-mono text-[11px] text-white outline-none focus:border-[#7dd8a3]/50"
              />
            )}
          </div>
        </div>
      </div>

      {/* Blind Recommended Questions (TOP — Zero Topic Spoilers!) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <EyeOff className="h-4 w-4 text-[#7dd8a3]" />
              Blind Recommended Questions
            </h3>
            <p className="text-xs text-[#7d8597]">
              Chosen from your weak areas and matched to your rank ({rankLabel}), leaving out well-known questions that over 500K people have solved. Topics stay hidden.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#262b38] bg-[#14171f] px-2.5 py-1.5 text-[11px] text-[#9ca3b5]">
              <input
                type="checkbox"
                checked={includePaid}
                onChange={(e) => setIncludePaid(e.target.checked)}
                className="accent-[#7dd8a3]"
              />
              Include Premium
            </label>

            <div className="flex rounded-lg border border-[#272c3a] bg-[#0f1218] p-0.5 text-xs">
              {(["All", "Easy", "Medium", "Hard"] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDifficulty(d)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    difficulty === d
                      ? "bg-[#1f2431] text-white"
                      : "text-[#7d8597] hover:text-[#d8dce6]"
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>

            {skippedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSkippedIds([])}
                className="text-[11px] text-[#7d8597] hover:text-white"
              >
                Reset {skippedIds.length} skipped
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {(report?.recommendations ?? []).map((rec) => {
            const url = getLeetCodeUrl(rec.titleSlug);
            const revealedTopics = revealedMap[rec.frontendId];
            return (
              <div
                key={rec.frontendId}
                className="flex flex-col justify-between rounded-xl border border-[#252a38] bg-[#14171f] p-5 transition hover:border-[#343c50]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#7dd8a3]">
                      #{rec.frontendId}
                    </span>
                    <DifficultyBadge difficulty={rec.difficulty} compact />
                  </div>
                  <h4 className="mt-2.5 text-sm font-semibold leading-snug text-white">
                    {rec.title}
                  </h4>

                  <div className="mt-3">
                    {revealedTopics ? (
                      <div className="flex flex-wrap gap-1">
                        {revealedTopics.map((t) => (
                          <span
                            key={t}
                            className="rounded bg-[#1d2230] px-1.5 py-0.5 text-[10px] text-[#aeb5c5] ring-1 ring-[#2e3547]"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-[#2f3649] bg-[#10131a] px-2.5 py-1 text-[11px] text-[#7d8597]">
                        <EyeOff className="h-3 w-3" />
                        Topic hidden (blind)
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#1f2431] pt-3.5">
                  <button
                    type="button"
                    onClick={() => onStartBlindAttempt(rec)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#7dd8a3] px-3 py-1.5 text-xs font-semibold text-[#0d1117] transition hover:bg-[#95e2b5]"
                  >
                    <Play className="h-3 w-3" />
                    Start Blind
                  </button>
                  {url && (
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-[#2a2f3e] p-1.5 text-[#9ca3b5] transition hover:border-[#7dd8a3]/50 hover:text-white"
                      title="Open on LeetCode"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSkip(rec.frontendId)}
                    className="rounded-lg border border-[#2a2f3e] p-1.5 text-[#9ca3b5] transition hover:border-[#f2c46d]/50 hover:text-[#f2c46d]"
                    title="Skip & pick another"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                  {!revealedTopics && (
                    <button
                      type="button"
                      onClick={() => void handleRevealTopics(rec.frontendId)}
                      className="rounded-lg border border-[#2a2f3e] p-1.5 text-[#7d8597] transition hover:text-white"
                      title="Spoiler: reveal topics"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Topics Needing Practice Breakdown */}
      <section className="rounded-xl border border-[#232732] bg-[#14171f]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232732] px-5 py-3.5">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <ShieldAlert className="h-4 w-4 text-[#f27d87]" />
              Topics Needing Practice
            </h3>
            <p className="text-xs text-[#7d8597]">
              Unsolved = definitely needs practice · Solved over the goal for its difficulty = needs speed practice · Solved within goal = on track
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowTopicsList((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a2f3e] px-3 py-1.5 text-xs font-medium text-[#aeb5c5] transition hover:text-white"
          >
            {showTopicsList ? (
              <>
                <EyeOff className="h-3.5 w-3.5" /> Hide List
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" /> Show Topics ({(report?.topics ?? []).length})
              </>
            )}
          </button>
        </div>

        {showTopicsList && (
          <div className="space-y-5 p-5">
            {critical.length > 0 && (
              <div>
                <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#f27d87]">
                  Definitely Needs Practice ({critical.length})
                </h4>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {critical.map((t) => (
                    <div
                      key={t.topic}
                      className="rounded-lg border border-[#f27d87]/25 bg-[#f27d87]/6 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-white">
                          {t.topic}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-[#f27d87]">
                          avg {t.avgMins}m
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1e222e]">
                        <div
                          className="h-full rounded-full bg-[#f27d87]"
                          style={{
                            width: `${Math.max(12, Math.round((t.needScore / maxScore) * 100))}%`,
                          }}
                        />
                      </div>
                      <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-[#aeb5c5] tabular-nums">
                        <span>
                          {t.unsolvedCount} unsolved · {t.overGoalCount} over goal
                        </span>
                        <span>{t.withinGoalCount} within</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {needsPractice.length > 0 && (
              <div>
                <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#f2c46d]">
                  Needs Speed Practice ({needsPractice.length})
                </h4>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {needsPractice.map((t) => (
                    <div
                      key={t.topic}
                      className="rounded-lg border border-[#f2c46d]/25 bg-[#f2c46d]/6 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-white">
                          {t.topic}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-[#f2c46d]">
                          avg {t.avgMins}m
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1e222e]">
                        <div
                          className="h-full rounded-full bg-[#f2c46d]"
                          style={{
                            width: `${Math.max(12, Math.round((t.needScore / maxScore) * 100))}%`,
                          }}
                        />
                      </div>
                      <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-[#aeb5c5] tabular-nums">
                        <span>
                          {t.unsolvedCount} unsolved · {t.overGoalCount} over goal
                        </span>
                        <span>{t.withinGoalCount} within</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {solid.length > 0 && (
              <div>
                <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#7dd8a3]">
                  On Track ({solid.length})
                </h4>
                <div className="flex flex-wrap gap-2">
                  {solid.map((t) => (
                    <span
                      key={t.topic}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#7dd8a3]/25 bg-[#7dd8a3]/8 px-2.5 py-1 text-xs text-[#d8dce6]"
                    >
                      {t.topic}
                      <span className="font-mono text-[10px] text-[#7dd8a3]">
                        avg {t.avgMins}m
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {(report?.topics ?? []).length === 0 && !loading && (
              <p className="py-6 text-center text-sm text-[#6d7486]">
                Log attempts with synced topics to see which areas need practice.
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

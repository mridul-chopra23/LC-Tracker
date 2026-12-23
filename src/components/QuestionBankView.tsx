"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Clock,
  Database,
  ExternalLink,
  EyeOff,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Tags,
} from "lucide-react";
import {
  Difficulty,
  QuestionBankItem,
  QuestionBankStats,
  ProblemStatus,
  SyncStatus,
} from "@/lib/types";
import { getLeetCodeUrl } from "@/lib/duration";
import { DifficultyBadge } from "@/components/DifficultyBadge";
import { LevelBadge } from "@/components/LevelBadge";
import { estimateLevel } from "@/lib/level";

const COMPACT_NUMBER = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});

interface QuestionBankViewProps {
  onLogProblem: (problem: QuestionBankItem) => void;
  onSyncComplete: () => Promise<void>;
  /** Problems the user has logged. The rest are to do, and their levels stay hidden. */
  triedProblems: Map<number, "attempted" | "solved">;
}

const PAGE_SIZE = 30;

export function QuestionBankView({
  onLogProblem,
  onSyncComplete,
  triedProblems,
}: QuestionBankViewProps) {
  const [problems, setProblems] = useState<QuestionBankItem[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<QuestionBankStats>({
    totalProblems: 0,
    easyCount: 0,
    mediumCount: 0,
    hardCount: 0,
    topicCount: 0,
    lastSyncedAt: null,
  });
  const [topics, setTopics] = useState<string[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    state: "idle",
    fetched: 0,
    total: 0,
    startedAt: null,
    finishedAt: null,
    backfilledAttempts: 0,
    error: null,
  });

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [difficulties, setDifficulties] = useState<Difficulty[]>([]);
  const [status, setStatus] = useState<"All" | ProblemStatus>("All");
  const [topic, setTopic] = useState<string>("All");
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setDebouncedQuery(query);
      setPage(0);
    }, 200);
    return () => window.clearTimeout(id);
  }, [query]);

  const loadBank = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (debouncedQuery.trim()) sp.set("q", debouncedQuery.trim());
      if (difficulties.length > 0) sp.set("difficulty", difficulties.join(","));
      if (status !== "All") sp.set("status", status);
      if (topic !== "All") sp.set("topic", topic);
      sp.set("limit", String(PAGE_SIZE));
      sp.set("offset", String(page * PAGE_SIZE));

      const res = await fetch(`/api/question-bank?${sp.toString()}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        problems: QuestionBankItem[];
        total: number;
        stats: QuestionBankStats;
        topics: string[];
        syncStatus: SyncStatus;
      };
      // Logging an attempt can empty the last page of a status filter.
      if (data.problems.length === 0 && page > 0) {
        setPage(0);
        return;
      }
      setProblems(data.problems);
      setTotal(data.total);
      setStats(data.stats);
      setTopics(data.topics);
      setSyncStatus(data.syncStatus);
    } finally {
      setLoading(false);
    }
  }, [debouncedQuery, difficulties, status, topic, page]);

  // Also reload after an attempt is logged, since that changes problem statuses.
  useEffect(() => {
    void loadBank();
  }, [loadBank, triedProblems]);

  // Poll sync progress while running
  useEffect(() => {
    if (syncStatus.state !== "running") return;
    const id = window.setInterval(async () => {
      const res = await fetch("/api/question-bank/sync");
      if (!res.ok) return;
      const data = (await res.json()) as {
        syncStatus: SyncStatus;
        stats: QuestionBankStats;
      };
      setSyncStatus(data.syncStatus);
      setStats(data.stats);
      if (data.syncStatus.state === "success") {
        void loadBank();
        void onSyncComplete();
      }
    }, 800);
    return () => window.clearInterval(id);
  }, [syncStatus.state, loadBank, onSyncComplete]);

  const handleTriggerSync = async () => {
    const res = await fetch("/api/question-bank/sync", { method: "POST" });
    if (!res.ok) return;
    const data = (await res.json()) as { syncStatus: SyncStatus };
    setSyncStatus(data.syncStatus);
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const progressPct =
    syncStatus.total > 0
      ? Math.min(100, Math.round((syncStatus.fetched / syncStatus.total) * 100))
      : 0;

  return (
    <div className="space-y-5">
      {/* Header & Sync Card */}
      <div className="rounded-2xl border border-[#232732] bg-gradient-to-br from-[#161a24] to-[#11141b] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold text-white">
              LeetCode Question Bank
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#9ca3b5]">
              Shared by everyone using the app. When you log an attempt and type an LC #, title, difficulty, and topics auto-fill straight from this database (with live LeetCode fallback if missing).
            </p>
          </div>
          <button
            type="button"
            onClick={handleTriggerSync}
            disabled={syncStatus.state === "running"}
            className="inline-flex items-center gap-2 rounded-lg bg-[#7dd8a3] px-4 py-2 text-xs font-semibold text-[#0d1117] transition hover:bg-[#95e2b5] disabled:opacity-60"
          >
            {syncStatus.state === "running" ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Syncing {syncStatus.fetched}/{syncStatus.total || "..."}
              </>
            ) : (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                Sync from LeetCode
              </>
            )}
          </button>
        </div>

        {syncStatus.state === "running" && (
          <div className="mt-4 space-y-1.5">
            <div className="flex justify-between font-mono text-[11px] text-[#9ca3b5]">
              <span>Fetching problem bank from leetcode.com/graphql...</span>
              <span>{progressPct}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#232732]">
              <div
                className="h-full rounded-full bg-[#7dd8a3] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {syncStatus.state === "error" && syncStatus.error && (
          <div className="mt-4 rounded-lg border border-[#f27d87]/35 bg-[#f27d87]/10 px-3 py-2 text-xs text-[#f27d87]">
            Sync error: {syncStatus.error}
          </div>
        )}

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[#232732] bg-[#10131a] p-4">
            <div className="flex items-center gap-2 text-xs text-[#7d8597]">
              <Database className="h-3.5 w-3.5 text-[#7dd8a3]" />
              Cached Problems
            </div>
            <div className="mt-1 font-mono text-xl font-semibold text-white tabular-nums">
              {stats.totalProblems.toLocaleString()}
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-[#6d7486]">
              {stats.easyCount} E · {stats.mediumCount} M · {stats.hardCount} H
            </p>
          </div>

          <div className="rounded-xl border border-[#232732] bg-[#10131a] p-4">
            <div className="flex items-center gap-2 text-xs text-[#7d8597]">
              <Tags className="h-3.5 w-3.5 text-[#f2c46d]" />
              Topics Indexed
            </div>
            <div className="mt-1 font-mono text-xl font-semibold text-white tabular-nums">
              {stats.topicCount}
            </div>
            <p className="mt-0.5 text-[11px] text-[#6d7486]">
              Auto-linked to your attempts
            </p>
          </div>

          <div className="rounded-xl border border-[#232732] bg-[#10131a] p-4">
            <div className="flex items-center gap-2 text-xs text-[#7d8597]">
              <Clock className="h-3.5 w-3.5 text-[#f27d87]" />
              Last Sync
            </div>
            <div className="mt-1 text-sm font-semibold text-white">
              {stats.lastSyncedAt
                ? new Date(stats.lastSyncedAt).toLocaleString("en-GB", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "Not synced yet"}
            </div>
            <p className="mt-0.5 text-[11px] text-[#6d7486]">
              CLI: <code className="font-mono">npm run sync:lc</code>
            </p>
          </div>
        </div>
      </div>

      {/* Filters & Table */}
      <div className="overflow-hidden rounded-xl border border-[#232732] bg-[#14171f]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232732] px-5 py-3.5">
          <div className="relative min-w-[220px] max-w-sm flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6d7486]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by LC #, title, or topic..."
              className="w-full rounded-lg border border-[#272c3a] bg-[#0f1218] py-1.5 pl-9 pr-3 text-xs text-white placeholder-[#5d6475] outline-none transition focus:border-[#7dd8a3]/50"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as "All" | ProblemStatus);
                setPage(0);
              }}
              aria-label="Status"
              className="rounded-lg border border-[#272c3a] bg-[#0f1218] px-2.5 py-1.5 text-xs text-[#d8dce6] outline-none focus:border-[#7dd8a3]/50"
            >
              <option value="All">All Statuses</option>
              <option value="todo">To do</option>
              <option value="attempted">Attempted, not solved</option>
              <option value="solved">Solved</option>
            </select>

            <select
              value={topic}
              onChange={(e) => {
                setTopic(e.target.value);
                setPage(0);
              }}
              className="max-w-[180px] rounded-lg border border-[#272c3a] bg-[#0f1218] px-2.5 py-1.5 text-xs text-[#d8dce6] outline-none focus:border-[#7dd8a3]/50"
            >
              <option value="All">All Topics</option>
              {topics.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <div className="flex rounded-lg border border-[#272c3a] bg-[#0f1218] p-0.5 text-xs">
              {(["All", "Easy", "Medium", "Hard"] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={d === "All" ? difficulties.length === 0 : difficulties.includes(d)}
                  onClick={() => {
                    setDifficulties((prev) => {
                      if (d === "All") return [];
                      const next = prev.includes(d)
                        ? prev.filter((x) => x !== d)
                        : [...prev, d];
                      return next.length === 3 ? [] : next;
                    });
                    setPage(0);
                  }}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    (d === "All" ? difficulties.length === 0 : difficulties.includes(d))
                      ? "bg-[#1f2431] text-white"
                      : "text-[#7d8597] hover:text-[#d8dce6]"
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#232732] bg-[#11141b] text-[11px] font-medium uppercase tracking-wider text-[#7d8597]">
                <th className="py-3 pl-4">
                  <span className="sr-only">Status</span>
                </th>
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">Problem</th>
                <th className="px-4 py-3">Difficulty</th>
                <th className="px-4 py-3">Level</th>
                <th className="px-4 py-3">Topics</th>
                <th className="px-4 py-3 text-right">Accepted</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1d212b]">
              {loading && problems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-sm text-[#7d8597]">
                    Loading question bank...
                  </td>
                </tr>
              ) : problems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-sm text-[#6d7486]">
                    {stats.totalProblems === 0
                      ? 'Database is empty — click "Sync from LeetCode" above to pull all problems.'
                      : "No problems match your filters."}
                  </td>
                </tr>
              ) : (
                problems.map((p) => {
                  const url = getLeetCodeUrl(p.titleSlug);
                  const tried = triedProblems.get(p.frontendId);
                  return (
                    <tr
                      key={p.frontendId}
                      className="group transition hover:bg-[#191d27]"
                    >
                      <td className="w-4 py-3 pl-4">
                        {tried === "solved" && (
                          <CheckCircle2
                            className="h-4 w-4 text-[#7dd8a3]"
                            aria-label="Solved"
                          />
                        )}
                        {tried === "attempted" && (
                          <CircleDashed
                            className="h-4 w-4 text-[#f2c46d]"
                            aria-label="Attempted, not solved"
                          />
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[#aeb5c5] tabular-nums">
                        {p.frontendId}
                      </td>
                      <td className="max-w-xs px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-medium text-[#f1f3f7]">
                            {p.title}
                          </span>
                          {p.isPaidOnly && (
                            <span title="LeetCode Premium" className="text-[#f2c46d]">
                              <Lock className="h-3 w-3" />
                            </span>
                          )}
                          {url && (
                            <a
                              href={url}
                              target="_blank"
                              rel="noreferrer"
                              className="shrink-0 text-[#5d6475] opacity-0 transition hover:text-[#7dd8a3] group-hover:opacity-100"
                              title="Open on LeetCode"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <DifficultyBadge difficulty={p.difficulty} compact />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {tried ? (
                          <LevelBadge level={estimateLevel(p.difficulty, p.acRate)} />
                        ) : (
                          <span
                            className="inline-flex items-center gap-1.5 text-[11px] text-[#6d7486]"
                            title="Log an attempt to reveal this question's level"
                          >
                            <EyeOff className="h-3 w-3" /> Hidden
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {p.topics.slice(0, 3).map((t) => (
                            <span
                              key={t}
                              className="rounded bg-[#1c212e] px-1.5 py-0.5 text-[10px] text-[#9ca3b5] ring-1 ring-[#2a3142]"
                            >
                              {t}
                            </span>
                          ))}
                          {p.topics.length > 3 && (
                            <span
                              className="rounded bg-[#1c212e] px-1.5 py-0.5 text-[10px] text-[#7d8597]"
                              title={p.topics.slice(3).join(", ")}
                            >
                              +{p.topics.length - 3}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[#aeb5c5] tabular-nums">
                        {p.acRate !== null ? `${p.acRate.toFixed(1)}%` : "—"}
                        {p.acceptedCount !== null && p.submissionCount !== null && (
                          <div
                            className="text-[10px] text-[#6d7486]"
                            title={`${p.acceptedCount.toLocaleString()} accepted of ${p.submissionCount.toLocaleString()} submissions`}
                          >
                            {COMPACT_NUMBER.format(p.acceptedCount)} /{" "}
                            {COMPACT_NUMBER.format(p.submissionCount)}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onLogProblem(p)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#2c3345] bg-[#1a1f2b] px-2.5 py-1 text-[11px] font-medium text-[#e6e8ee] transition hover:border-[#7dd8a3]/50 hover:text-[#7dd8a3]"
                        >
                          <Plus className="h-3 w-3" /> Log
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {total > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-[#232732] px-5 py-3 text-xs text-[#8b93a7]">
            <span className="font-mono tabular-nums">
              Showing {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)} of{" "}
              {total.toLocaleString()}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="inline-flex items-center gap-1 rounded-md border border-[#2a2f3e] px-2.5 py-1 hover:bg-[#1e2330] disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <span className="px-2 font-mono tabular-nums">
                {page + 1} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded-md border border-[#2a2f3e] px-2.5 py-1 hover:bg-[#1e2330] disabled:opacity-40"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import {
  ArrowUpDown,
  CheckCircle2,
  Circle,
  ExternalLink,
  Pencil,
  Search,
  Trash2,
} from "lucide-react";
import { Attempt, Difficulty } from "@/lib/types";
import {
  formatDisplayDate,
  formatDurationClock,
  getLeetCodeUrl,
  secondsToMinutes,
} from "@/lib/duration";
import { DifficultyBadge } from "@/components/DifficultyBadge";
import { LevelBadge } from "@/components/LevelBadge";
import { LEVEL_IDS, LEVELS } from "@/lib/level";

type SortKey = "date" | "duration" | "difficulty" | "level" | "title" | "solved";
type SortDir = "asc" | "desc";

const DIFF_RANK: Record<Difficulty, number> = { Easy: 1, Medium: 2, Hard: 3 };

interface AttemptsTableProps {
  attempts: Attempt[];
  onEdit: (attempt: Attempt) => void;
  onDelete: (id: string) => void;
  onToggleSolved: (attempt: Attempt) => void;
  compact?: boolean;
}

export function AttemptsTable({
  attempts,
  onEdit,
  onDelete,
  onToggleSolved,
  compact = false,
}: AttemptsTableProps) {
  const [query, setQuery] = useState("");
  const [diffFilter, setDiffFilter] = useState<"All" | Difficulty>("All");
  const [levelFilter, setLevelFilter] = useState(0);
  const [solvedFilter, setSolvedFilter] = useState<"All" | "Solved" | "Unsolved">("All");
  const [topicFilter, setTopicFilter] = useState<string>("All");
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const availableTopics = useMemo(() => {
    const set = new Set<string>();
    for (const a of attempts) {
      for (const t of a.tags ?? []) set.add(t);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [attempts]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "date" || key === "duration" ? "desc" : "asc");
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = attempts.filter((a) => {
      if (diffFilter !== "All" && a.difficulty !== diffFilter) return false;
      if (levelFilter && a.level !== levelFilter) return false;
      if (solvedFilter === "Solved" && !a.solved) return false;
      if (solvedFilter === "Unsolved" && a.solved) return false;
      if (topicFilter !== "All" && !(a.tags ?? []).includes(topicFilter)) return false;
      if (q) {
        const hay = `${a.title} ${a.remarks} ${a.date} ${(a.tags ?? []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "date":
          cmp = a.date.localeCompare(b.date);
          if (cmp === 0) cmp = a.createdAt.localeCompare(b.createdAt);
          break;
        case "duration":
          cmp = a.durationSeconds - b.durationSeconds;
          break;
        case "difficulty":
          cmp = DIFF_RANK[a.difficulty] - DIFF_RANK[b.difficulty];
          break;
        case "level":
          cmp = (a.level ?? 0) - (b.level ?? 0);
          break;
        case "title":
          cmp = a.title.localeCompare(b.title);
          break;
        case "solved":
          cmp = Number(a.solved) - Number(b.solved);
          break;
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [attempts, query, diffFilter, levelFilter, solvedFilter, topicFilter, sortKey, sortDir]);

  const rows = compact ? filtered.slice(0, 6) : filtered;

  return (
    <div className="overflow-hidden rounded-xl border border-[#232732] bg-[#14171f]">
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232732] px-5 py-3.5">
          <div className="relative min-w-[220px] max-w-sm flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6d7486]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, #number, topic, or remarks..."
              className="w-full rounded-lg border border-[#272c3a] bg-[#0f1218] py-1.5 pl-9 pr-3 text-xs text-white placeholder-[#5d6475] outline-none transition focus:border-[#7dd8a3]/50"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(Number(e.target.value))}
              aria-label="Interview level"
              title="Estimated from difficulty and acceptance rate"
              className="rounded-lg border border-[#272c3a] bg-[#0f1218] px-2.5 py-1.5 text-xs text-[#d8dce6] outline-none focus:border-[#7dd8a3]/50"
            >
              <option value={0}>All Levels</option>
              {LEVEL_IDS.map((id) => (
                <option key={id} value={id}>
                  L{id} {LEVELS[id].name}
                </option>
              ))}
            </select>

            {availableTopics.length > 0 && (
              <select
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value)}
                className="rounded-lg border border-[#272c3a] bg-[#0f1218] px-2.5 py-1.5 text-xs text-[#d8dce6] outline-none focus:border-[#7dd8a3]/50"
              >
                <option value="All">All Topics</option>
                {availableTopics.map((topic) => (
                  <option key={topic} value={topic}>
                    {topic}
                  </option>
                ))}
              </select>
            )}

            <div className="flex rounded-lg border border-[#272c3a] bg-[#0f1218] p-0.5 text-xs">
              {(["All", "Easy", "Medium", "Hard"] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDiffFilter(d)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    diffFilter === d
                      ? "bg-[#1f2431] text-white"
                      : "text-[#7d8597] hover:text-[#d8dce6]"
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>

            <div className="flex rounded-lg border border-[#272c3a] bg-[#0f1218] p-0.5 text-xs">
              {(["All", "Solved", "Unsolved"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSolvedFilter(s)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    solvedFilter === s
                      ? "bg-[#1f2431] text-white"
                      : "text-[#7d8597] hover:text-[#d8dce6]"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>

            <span className="ml-1 font-mono text-[11px] text-[#7d8597] tabular-nums">
              {filtered.length}/{attempts.length}
            </span>
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#232732] bg-[#11141b] text-[11px] font-medium uppercase tracking-wider text-[#7d8597]">
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => handleSort("date")}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Date <ArrowUpDown className="h-3 w-3 opacity-60" />
                </button>
              </th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => handleSort("duration")}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Duration <ArrowUpDown className="h-3 w-3 opacity-60" />
                </button>
              </th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => handleSort("difficulty")}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Difficulty <ArrowUpDown className="h-3 w-3 opacity-60" />
                </button>
              </th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => handleSort("level")}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Level <ArrowUpDown className="h-3 w-3 opacity-60" />
                </button>
              </th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => handleSort("title")}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Title & Topics <ArrowUpDown className="h-3 w-3 opacity-60" />
                </button>
              </th>
              <th className="px-4 py-3">Remarks</th>
              <th className="px-4 py-3 text-center">
                <button
                  type="button"
                  onClick={() => handleSort("solved")}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  Solved <ArrowUpDown className="h-3 w-3 opacity-60" />
                </button>
              </th>
              {!compact && <th className="px-4 py-3 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1d212b]">
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={compact ? 7 : 8}
                  className="px-5 py-10 text-center text-sm text-[#6d7486]"
                >
                  No attempts match your filter.
                </td>
              </tr>
            ) : (
              rows.map((a) => {
                const hitCap = !a.solved && a.durationSeconds >= 3600;
                const lcUrl = getLeetCodeUrl(a.slug);
                const tags = a.tags ?? [];
                return (
                  <tr
                    key={a.id}
                    className="group transition hover:bg-[#191d27]"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[#aeb5c5] tabular-nums">
                      {formatDisplayDate(a.date)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums">
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                          hitCap
                            ? "bg-[#ef4444]/18 text-[#f87171] ring-1 ring-[#ef4444]/35"
                            : "text-[#e6e8ee]"
                        }`}
                        title={`${secondsToMinutes(a.durationSeconds)} mins`}
                      >
                        {formatDurationClock(a.durationSeconds)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <DifficultyBadge difficulty={a.difficulty} compact />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <LevelBadge level={a.level} />
                    </td>
                    <td className="max-w-sm px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-medium text-[#f1f3f7]">
                          {a.title}
                        </span>
                        {lcUrl && (
                          <a
                            href={lcUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="shrink-0 text-[#5d6475] opacity-0 transition hover:text-[#7dd8a3] group-hover:opacity-100"
                            title="Open on LeetCode"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                      {tags.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="rounded bg-[#1c212e] px-1.5 py-0.5 text-[10px] text-[#9ca3b5] ring-1 ring-[#2a3142]"
                            >
                              {tag}
                            </span>
                          ))}
                          {tags.length > 3 && (
                            <span
                              className="rounded bg-[#1c212e] px-1.5 py-0.5 text-[10px] text-[#7d8597]"
                              title={tags.slice(3).join(", ")}
                            >
                              +{tags.length - 3}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="max-w-sm px-4 py-3 text-[#9ca3b5]">
                      {a.remarks ? (
                        <p className="line-clamp-2 leading-relaxed">{a.remarks}</p>
                      ) : (
                        <span className="text-[#4c5363]">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => onToggleSolved(a)}
                        className="inline-flex items-center justify-center rounded-full p-1 transition hover:bg-[#232836]"
                        title={
                          a.solved ? "Mark as unsolved" : "Mark as solved"
                        }
                      >
                        {a.solved ? (
                          <CheckCircle2 className="h-4.5 w-4.5 text-[#7dd8a3]" />
                        ) : (
                          <Circle className="h-4.5 w-4.5 text-[#f27d87]/70" />
                        )}
                      </button>
                    </td>
                    {!compact && (
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1 opacity-75 transition group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => onEdit(a)}
                            className="rounded-md p-1.5 text-[#8b93a7] transition hover:bg-[#232836] hover:text-white"
                            title="Edit attempt"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(a.id)}
                            className="rounded-md p-1.5 text-[#8b93a7] transition hover:bg-[#f27d87]/15 hover:text-[#f27d87]"
                            title="Delete attempt"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

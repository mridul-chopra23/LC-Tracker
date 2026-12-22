"use client";

import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Database,
  Globe,
  Hash,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  X,
} from "lucide-react";
import { Attempt, AttemptInput, Difficulty, QuestionBankItem } from "@/lib/types";
import {
  formatDurationClock,
  parseDurationToSeconds,
  parseTitleMeta,
  todayIsoDate,
} from "@/lib/duration";
import { DIFFICULTIES, DIFFICULTY_COLORS } from "@/lib/stats";
import { DifficultyBadge } from "@/components/DifficultyBadge";

type LookupState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "found"; source: "database" | "leetcode"; problem: QuestionBankItem }
  | { kind: "error"; message: string };

interface AttemptModalProps {
  open: boolean;
  editing: Attempt | null;
  prefill?: QuestionBankItem | null;
  blindPrefill?: {
    frontendId: number;
    title: string;
    titleSlug: string;
    difficulty: Difficulty;
  } | null;
  onClose: () => void;
  onSave: (input: AttemptInput, id?: string) => Promise<void>;
}

export function AttemptModal({
  open,
  editing,
  prefill = null,
  blindPrefill = null,
  onClose,
  onSave,
}: AttemptModalProps) {
  const [date, setDate] = useState(todayIsoDate());
  const [lcNumber, setLcNumber] = useState("");
  const [title, setTitle] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>("Medium");
  const [durationText, setDurationText] = useState("");
  const [solved, setSolved] = useState(true);
  const [remarks, setRemarks] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const [slugOverride, setSlugOverride] = useState<string | null>(null);
  const [lookup, setLookup] = useState<LookupState>({ kind: "idle" });
  const [isBlind, setIsBlind] = useState(false);
  const [revealedBlind, setRevealedBlind] = useState(false);
  const [suggestions, setSuggestions] = useState<QuestionBankItem[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(-1);
  const [searchingTitle, setSearchingTitle] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Built-in practice stopwatch
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSecs, setElapsedSecs] = useState(0);

  const lastLookupRef = useRef<string>("");
  const skipTitleSearchRef = useRef<boolean>(false);
  const titleBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setDate(editing.date);
      setLcNumber(editing.problemNumber ? String(editing.problemNumber) : "");
      setTitle(editing.title);
      setDifficulty(editing.difficulty);
      setDurationText(formatDurationClock(editing.durationSeconds));
      setSolved(editing.solved);
      setRemarks(editing.remarks);
      setTags(editing.tags ?? []);
      setSlugOverride(editing.slug);
      setLookup({ kind: "idle" });
      lastLookupRef.current = editing.problemNumber ? String(editing.problemNumber) : "";
      skipTitleSearchRef.current = true;
      setIsBlind(false);
      setRevealedBlind(false);
    } else if (blindPrefill) {
      setDate(todayIsoDate());
      setLcNumber(String(blindPrefill.frontendId));
      setTitle(`${blindPrefill.frontendId}. ${blindPrefill.title}`);
      setDifficulty(blindPrefill.difficulty);
      setDurationText("");
      setSolved(true);
      setRemarks("");
      setTags([]); // Server auto-enriches real topics from SQLite on save!
      setSlugOverride(blindPrefill.titleSlug);
      setLookup({ kind: "idle" });
      lastLookupRef.current = String(blindPrefill.frontendId);
      skipTitleSearchRef.current = true;
      setIsBlind(true);
      setRevealedBlind(false);
    } else if (prefill) {
      setDate(todayIsoDate());
      setLcNumber(String(prefill.frontendId));
      setTitle(`${prefill.frontendId}. ${prefill.title}`);
      setDifficulty(prefill.difficulty);
      setDurationText("");
      setSolved(true);
      setRemarks("");
      setTags(prefill.topics ?? []);
      setSlugOverride(prefill.titleSlug);
      setLookup({ kind: "found", source: "database", problem: prefill });
      lastLookupRef.current = String(prefill.frontendId);
      skipTitleSearchRef.current = true;
      setIsBlind(false);
      setRevealedBlind(false);
    } else {
      setDate(todayIsoDate());
      setLcNumber("");
      setTitle("");
      setDifficulty("Medium");
      setDurationText("");
      setSolved(true);
      setRemarks("");
      setTags([]);
      setSlugOverride(null);
      setLookup({ kind: "idle" });
      lastLookupRef.current = "";
      skipTitleSearchRef.current = false;
      setIsBlind(false);
      setRevealedBlind(false);
    }
    setSuggestions([]);
    setShowSuggestions(false);
    setHighlightIdx(-1);
    setTagDraft("");
    setError(null);
    setTimerRunning(false);
    setElapsedSecs(0);
  }, [open, editing, prefill, blindPrefill]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setElapsedSecs((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const runLookup = async (raw: string) => {
    const cleaned = raw.trim();
    if (!/^\d+$/.test(cleaned)) {
      setLookup({ kind: "idle" });
      return;
    }
    if (lastLookupRef.current === cleaned && lookup.kind === "found") return;
    lastLookupRef.current = cleaned;
    setLookup({ kind: "loading" });

    try {
      const res = await fetch(
        `/api/question-bank/lookup?number=${encodeURIComponent(cleaned)}`
      );
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setLookup({
          kind: "error",
          message: data.error ?? `Problem #${cleaned} not found`,
        });
        return;
      }
      const data = (await res.json()) as {
        problem: QuestionBankItem;
        source: "database" | "leetcode";
      };
      // Only apply if user hasn't typed a different number while waiting
      if (lastLookupRef.current !== cleaned) return;
      const p = data.problem;
      skipTitleSearchRef.current = true;
      setSuggestions([]);
      setShowSuggestions(false);
      setTitle(`${p.frontendId}. ${p.title}`);
      setDifficulty(p.difficulty);
      setTags(p.topics);
      setSlugOverride(p.titleSlug);
      setLookup({ kind: "found", source: data.source, problem: p });
    } catch {
      if (lastLookupRef.current !== cleaned) return;
      setLookup({ kind: "error", message: "Lookup failed — try again" });
    }
  };

  // Debounced auto-lookup when user types a LeetCode problem number
  useEffect(() => {
    if (!open) return;
    const cleaned = lcNumber.trim();
    if (!cleaned || !/^\d+$/.test(cleaned)) {
      if (!cleaned) setLookup({ kind: "idle" });
      return;
    }
    // Skip redundant fetch if already populated by edit/prefill
    if (lastLookupRef.current === cleaned) return;

    const timer = window.setTimeout(() => {
      void runLookup(cleaned);
    }, 280);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lcNumber, open]);

  // Debounced title / keyword autocomplete search against local SQLite DB
  useEffect(() => {
    if (!open) return;
    if (skipTitleSearchRef.current) {
      skipTitleSearchRef.current = false;
      return;
    }

    const q = title.trim();
    if (q.length < 2 || /^\d+\.?\s*$/.test(q)) {
      setSuggestions([]);
      setShowSuggestions(false);
      setHighlightIdx(-1);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchingTitle(true);
      try {
        const res = await fetch(
          `/api/question-bank?q=${encodeURIComponent(q)}&limit=8`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { problems: QuestionBankItem[] };
        setSuggestions(data.problems);
        setShowSuggestions(data.problems.length > 0);
        setHighlightIdx(data.problems.length > 0 ? 0 : -1);
      } catch {
        // Ignore aborted requests
      } finally {
        setSearchingTitle(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [title, open]);

  // Close title suggestion dropdown on outside click
  useEffect(() => {
    if (!showSuggestions) return;
    const onMouseDown = (e: MouseEvent) => {
      if (titleBoxRef.current && !titleBoxRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    window.addEventListener("mousedown", onMouseDown);
    return () => window.removeEventListener("mousedown", onMouseDown);
  }, [showSuggestions]);

  if (!open) return null;

  const meta = parseTitleMeta(title);
  const displaySlug = slugOverride ?? meta.slug;

  const selectSuggestion = (p: QuestionBankItem) => {
    skipTitleSearchRef.current = true;
    lastLookupRef.current = String(p.frontendId);
    setLcNumber(String(p.frontendId));
    setTitle(`${p.frontendId}. ${p.title}`);
    setDifficulty(p.difficulty);
    setTags(p.topics);
    setSlugOverride(p.titleSlug);
    setLookup({ kind: "found", source: "database", problem: p });
    setSuggestions([]);
    setShowSuggestions(false);
    setHighlightIdx(-1);
  };

  const handleApplyTimer = () => {
    setTimerRunning(false);
    setDurationText(formatDurationClock(elapsedSecs));
  };

  const handleAddTag = () => {
    const clean = tagDraft.trim();
    if (!clean) return;
    if (!tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setTags((prev) => [...prev, clean]);
    }
    setTagDraft("");
  };

  const handleRemoveTag = (tag: string) => {
    setTags((prev) => prev.filter((t) => t !== tag));
  };

  const handleTitleChange = (val: string) => {
    setTitle(val);
    setSlugOverride(null);
    // Convenience: typing "2186" or "2186." in Title syncs the LC # input too
    const match = val.trim().match(/^(\d+)\.?\s*$/);
    if (match && match[1] !== lcNumber) {
      setLcNumber(match[1]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError("Please enter an LC # or problem title (e.g. 1. Two Sum).");
      return;
    }

    const parsedSeconds = parseDurationToSeconds(durationText);
    if (parsedSeconds === null) {
      setError("Enter duration as minutes (e.g. 18) or mm:ss (e.g. 12:40).");
      return;
    }

    const problemNumber = /^\d+$/.test(lcNumber.trim())
      ? Number.parseInt(lcNumber.trim(), 10)
      : meta.problemNumber;

    setSaving(true);
    try {
      await onSave(
        {
          date,
          title: title.trim(),
          problemNumber,
          slug: displaySlug,
          difficulty,
          durationSeconds: parsedSeconds,
          solved,
          remarks: remarks.trim(),
          tags,
        },
        editing?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save attempt.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="attempt-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#2a2f3e] bg-[#14171f] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#232732] px-6 py-4">
          <h2 id="attempt-modal-title" className="text-base font-semibold text-white">
            {editing ? "Edit Attempt" : "Log New Attempt"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#7d8597] transition hover:bg-[#1e2330] hover:text-white"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {/* Quick stopwatch helper */}
          {!editing && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#232732] bg-[#10131a] px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs text-[#9ca3b5]">
                <Timer className="h-4 w-4 text-[#7dd8a3]" />
                <span>Stopwatch</span>
                <span className="ml-1 font-mono text-sm font-semibold text-white tabular-nums">
                  {formatDurationClock(elapsedSecs)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTimerRunning((r) => !r)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#1d2230] px-2.5 py-1 text-xs font-medium text-[#e6e8ee] transition hover:bg-[#262c3e]"
                >
                  {timerRunning ? (
                    <>
                      <Pause className="h-3 w-3" /> Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3 w-3" /> Start
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setElapsedSecs(0);
                  }}
                  className="rounded-lg bg-[#1d2230] p-1.5 text-[#9ca3b5] transition hover:bg-[#262c3e] hover:text-white"
                  title="Reset stopwatch"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
                {elapsedSecs > 0 && (
                  <button
                    type="button"
                    onClick={handleApplyTimer}
                    className="rounded-lg bg-[#7dd8a3]/15 px-2.5 py-1 text-xs font-medium text-[#7dd8a3] transition hover:bg-[#7dd8a3]/25"
                  >
                    Use Time
                  </button>
                )}
              </div>
            </div>
          )}

          {/* LC # Auto-lookup + Title */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="sm:col-span-1">
              <label className="mb-1.5 flex items-center gap-1 text-xs font-medium text-[#aeb5c5]">
                <Hash className="h-3 w-3 text-[#7dd8a3]" />
                LC #
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={lcNumber}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^\d]/g, "");
                  setLcNumber(v);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && lcNumber.trim()) {
                    e.preventDefault();
                    lastLookupRef.current = "";
                    void runLookup(lcNumber);
                  }
                }}
                placeholder="2186"
                className="w-full rounded-lg border border-[#2a2f3e] bg-[#0f1218] px-3 py-2 font-mono text-sm text-white placeholder-[#565d70] outline-none transition focus:border-[#7dd8a3]/60"
                autoFocus={!editing && !prefill}
              />
            </div>

            <div className="relative sm:col-span-3" ref={titleBoxRef}>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-[#aeb5c5]">
                  Problem Title (search or auto-fill)
                </label>
                {(lookup.kind === "loading" || searchingTitle) && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#9ca3b5]">
                    <Loader2 className="h-3 w-3 animate-spin" /> Searching...
                  </span>
                )}
                {lookup.kind === "found" && !searchingTitle && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      lookup.source === "database"
                        ? "bg-[#7dd8a3]/12 text-[#7dd8a3]"
                        : "bg-[#f2c46d]/12 text-[#f2c46d]"
                    }`}
                  >
                    {lookup.source === "database" ? (
                      <Database className="h-2.5 w-2.5" />
                    ) : (
                      <Globe className="h-2.5 w-2.5" />
                    )}
                    {lookup.source === "database" ? "In DB" : "Fetched live"}
                  </span>
                )}
                {lookup.kind === "error" && !searchingTitle && (
                  <span className="text-[11px] text-[#f27d87]">{lookup.message}</span>
                )}
              </div>
              <input
                type="text"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                onFocus={() => {
                  if (suggestions.length > 0) setShowSuggestions(true);
                }}
                onKeyDown={(e) => {
                  if (!showSuggestions || suggestions.length === 0) return;
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setHighlightIdx((i) => (i + 1) % suggestions.length);
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setHighlightIdx((i) => (i - 1 + suggestions.length) % suggestions.length);
                  } else if (e.key === "Enter" && highlightIdx >= 0) {
                    e.preventDefault();
                    selectSuggestion(suggestions[highlightIdx]);
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    setShowSuggestions(false);
                  }
                }}
                placeholder="Type LC # or search title (e.g. Two Sum)"
                autoComplete="off"
                className="w-full rounded-lg border border-[#2a2f3e] bg-[#0f1218] px-3 py-2 text-sm text-white placeholder-[#565d70] outline-none transition focus:border-[#7dd8a3]/60"
              />

              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-20 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-[#2c3345] bg-[#161a24] p-1 shadow-2xl">
                  {suggestions.map((p, idx) => {
                    const active = idx === highlightIdx;
                    return (
                      <button
                        key={p.frontendId}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          selectSuggestion(p);
                        }}
                        onMouseEnter={() => setHighlightIdx(idx)}
                        className={`flex w-full items-start justify-between gap-2 rounded-lg px-3 py-2 text-left transition ${
                          active ? "bg-[#222838]" : "hover:bg-[#1d2230]"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-[#f1f3f7]">
                            <span className="mr-1.5 font-mono text-[#7dd8a3]">
                              {p.frontendId}.
                            </span>
                            {p.title}
                          </div>
                          {p.topics.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {p.topics.slice(0, 3).map((t) => (
                                <span
                                  key={t}
                                  className="rounded bg-[#11151e] px-1.5 py-0.5 text-[10px] text-[#8b93a7]"
                                >
                                  {t}
                                </span>
                              ))}
                              {p.topics.length > 3 && (
                                <span className="text-[10px] text-[#6d7486]">
                                  +{p.topics.length - 3}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="shrink-0 pt-0.5">
                          <DifficultyBadge difficulty={p.difficulty} compact />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {displaySlug && !(isBlind && !revealedBlind) && (
            <div className="-mt-2 flex items-center justify-between text-[11px] text-[#7d8597]">
              <span className="truncate">
                Slug: <span className="font-mono text-[#9ca3b5]">{displaySlug}</span>
              </span>
              {lookup.kind === "found" && lookup.problem.acRate !== null && (
                <span className="shrink-0 font-mono text-[#9ca3b5]">
                  AC {lookup.problem.acRate}%
                </span>
              )}
            </div>
          )}

          {/* Topics (hidden in Blind Mode until saved or explicitly revealed) */}
          {isBlind && !revealedBlind ? (
            <div className="flex items-center justify-between rounded-lg border border-dashed border-[#343b4f] bg-[#10131a] px-3.5 py-2.5">
              <div className="text-xs text-[#9ca3b5]">
                <span className="font-semibold text-[#f2c46d]">Blind Mode</span>{" "}
                — topics stay hidden while you solve (auto-saved when you log).
              </div>
              <button
                type="button"
                onClick={async () => {
                  setRevealedBlind(true);
                  if (lcNumber.trim()) {
                    lastLookupRef.current = "";
                    await runLookup(lcNumber);
                  }
                }}
                className="shrink-0 rounded-md border border-[#2c3345] px-2 py-1 text-[11px] font-medium text-[#aeb5c5] transition hover:text-white"
              >
                Reveal
              </button>
            </div>
          ) : (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-medium text-[#aeb5c5]">
                  Topics
                </label>
                {lookup.kind === "found" && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-[#7dd8a3]">
                    <CheckCircle2 className="h-3 w-3" /> Auto-filled
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#2a2f3e] bg-[#0f1218] p-2">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-md bg-[#1d2331] px-2 py-0.5 text-[11px] font-medium text-[#d8dce6] ring-1 ring-[#2c3345]"
                  >
                    {tag}
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(tag)}
                      className="text-[#7d8597] hover:text-white"
                      aria-label={`Remove topic ${tag}`}
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
                <div className="flex min-w-[120px] flex-1 items-center gap-1">
                  <input
                    type="text"
                    value={tagDraft}
                    onChange={(e) => setTagDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === ",") {
                        e.preventDefault();
                        handleAddTag();
                      }
                    }}
                    placeholder={tags.length === 0 ? "Auto-fills on LC # or add topic..." : "Add topic..."}
                    className="w-full bg-transparent px-1 py-0.5 text-xs text-white placeholder-[#565d70] outline-none"
                  />
                  {tagDraft.trim() && (
                    <button
                      type="button"
                      onClick={handleAddTag}
                      className="rounded p-0.5 text-[#7dd8a3] hover:bg-[#7dd8a3]/15"
                      aria-label="Add topic"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#aeb5c5]">
                Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-[#2a2f3e] bg-[#0f1218] px-3 py-2 text-sm text-white outline-none transition focus:border-[#7dd8a3]/60"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#aeb5c5]">
                Duration (mm:ss or mins)
              </label>
              <input
                type="text"
                value={durationText}
                onChange={(e) => setDurationText(e.target.value)}
                placeholder="e.g. 12:40 or 60"
                className="w-full rounded-lg border border-[#2a2f3e] bg-[#0f1218] px-3 py-2 font-mono text-sm text-white placeholder-[#565d70] outline-none transition focus:border-[#7dd8a3]/60"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#aeb5c5]">
                Difficulty
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {DIFFICULTIES.map((d) => {
                  const selected = difficulty === d;
                  const color = DIFFICULTY_COLORS[d];
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDifficulty(d)}
                      className={`rounded-lg border py-2 text-xs font-medium transition ${
                        selected
                          ? "bg-[#1c212d] text-white"
                          : "border-[#262b38] bg-[#0f1218] text-[#7d8597] hover:text-[#d8dce6]"
                      }`}
                      style={selected ? { borderColor: color, color } : undefined}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#aeb5c5]">
                Outcome
              </label>
              <button
                type="button"
                onClick={() => setSolved((s) => !s)}
                className={`flex w-full items-center justify-center gap-2 rounded-lg border py-2 text-xs font-semibold transition ${
                  solved
                    ? "border-[#7dd8a3]/50 bg-[#7dd8a3]/12 text-[#7dd8a3]"
                    : "border-[#f27d87]/50 bg-[#f27d87]/12 text-[#f27d87]"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    solved ? "bg-[#7dd8a3]" : "bg-[#f27d87]"
                  }`}
                />
                {solved ? "Solved" : "Unsolved / Timed Out"}
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#aeb5c5]">
              Remarks / Takeaways
            </label>
            <textarea
              rows={3}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Patterns used, edge cases, complexity notes, what to review..."
              className="w-full resize-none rounded-lg border border-[#2a2f3e] bg-[#0f1218] px-3 py-2 text-sm text-white placeholder-[#565d70] outline-none transition focus:border-[#7dd8a3]/60"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-[#f27d87]/40 bg-[#f27d87]/10 px-3 py-2 text-xs text-[#f27d87]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#2a2f3e] px-4 py-2 text-xs font-medium text-[#c5cad6] transition hover:bg-[#1e2330] hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#7dd8a3] px-4 py-2 text-xs font-semibold text-[#0d1117] transition hover:bg-[#95e2b5] disabled:opacity-50"
            >
              {saving
                ? "Saving..."
                : editing
                ? "Save Changes"
                : "Add Attempt"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

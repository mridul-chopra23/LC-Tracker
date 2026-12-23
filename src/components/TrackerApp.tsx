"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Brain,
  CalendarDays,
  CheckCircle2,
  Clock,
  Code2,
  Database,
  Flame,
  ListChecks,
  LogOut,
  Plus,
  Settings,
  Target,
} from "lucide-react";
import {
  Attempt,
  AttemptInput,
  AuthUser,
  BlindRecommendation,
  ChartSettings,
  QuestionBankItem,
  StoreData,
} from "@/lib/types";
import { computeOverallSummary } from "@/lib/stats";
import { buildWeeklySummaries } from "@/lib/weekly";
import { computeRank, formatChange, type RankPosition } from "@/lib/rank";
import { TimeByDifficultyChart } from "@/components/TimeByDifficultyChart";
import { ProgressCard } from "@/components/ProgressCard";
import { RankCard } from "@/components/RankCard";
import { RankEmblem } from "@/components/RankEmblem";
import { RankUpDialog } from "@/components/RankUpDialog";
import { DifficultyBreakdownChart } from "@/components/DifficultyBreakdownChart";
import { BreakdownTable } from "@/components/BreakdownTable";
import { AttemptsTable } from "@/components/AttemptsTable";
import { AttemptModal } from "@/components/AttemptModal";
import { CoachView } from "@/components/CoachView";
import { WeeklyReviewView } from "@/components/WeeklyReviewView";
import { QuestionBankView } from "@/components/QuestionBankView";
import { SettingsView } from "@/components/SettingsView";

type Tab = "overview" | "attempts" | "weekly" | "coach" | "bank" | "settings";

const NAV_ITEMS: { id: Tab; label: string; icon: typeof BarChart3 }[] = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "attempts", label: "Attempts", icon: ListChecks },
  { id: "weekly", label: "Weekly", icon: CalendarDays },
  { id: "coach", label: "Coach", icon: Brain },
  { id: "bank", label: "Question Bank", icon: Database },
  { id: "settings", label: "Settings", icon: Settings },
];

export function TrackerApp({
  initialData,
  user,
}: {
  initialData: StoreData;
  user: AuthUser;
}) {
  const router = useRouter();
  const [attempts, setAttempts] = useState<Attempt[]>(initialData.attempts);
  const [settings, setSettings] = useState<ChartSettings>(initialData.settings);
  const [activeTab, setActiveTab] = useState<Tab>("overview");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Attempt | null>(null);
  const [prefill, setPrefill] = useState<QuestionBankItem | null>(null);
  const [blindPrefill, setBlindPrefill] = useState<BlindRecommendation | null>(null);
  const [coachRefreshToken, setCoachRefreshToken] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [rankUp, setRankUp] = useState<RankPosition | null>(null);

  const triedProblems = useMemo(() => {
    const tried = new Map<number, "attempted" | "solved">();
    for (const a of attempts) {
      if (a.problemNumber === null) continue;
      if (a.solved) tried.set(a.problemNumber, "solved");
      else if (!tried.has(a.problemNumber)) tried.set(a.problemNumber, "attempted");
    }
    return tried;
  }, [attempts]);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  };

  const summary = useMemo(() => computeOverallSummary(attempts), [attempts]);
  const rank = useMemo(() => computeRank(attempts), [attempts]);

  /** Tells the user what a saved change did to their points, and celebrates a rank-up. */
  const announce = (msg: string, next: Attempt[]) => {
    const after = computeRank(next);
    const change = after.points - rank.points;
    notify(change === 0 ? msg : `${msg} · ${formatChange(change)} pts`);
    // Compare with the best rank so far, so winning back a lost division isn't celebrated again.
    if (after.stepStart > rank.peak.stepStart) setRankUp(after);
  };
  const latestWeek = useMemo(() => {
    const weeks = buildWeeklySummaries(attempts);
    return weeks.length > 0 ? weeks[weeks.length - 1] : null;
  }, [attempts]);

  const handleOpenAdd = () => {
    setEditing(null);
    setPrefill(null);
    setBlindPrefill(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (attempt: Attempt) => {
    setEditing(attempt);
    setPrefill(null);
    setBlindPrefill(null);
    setModalOpen(true);
  };

  const handleLogFromBank = (problem: QuestionBankItem) => {
    setEditing(null);
    setBlindPrefill(null);
    setPrefill(problem);
    setModalOpen(true);
  };

  const handleStartBlindAttempt = (rec: BlindRecommendation) => {
    setEditing(null);
    setPrefill(null);
    setBlindPrefill(rec);
    setModalOpen(true);
  };

  const handleRefreshAttempts = async () => {
    const res = await fetch("/api/attempts");
    if (!res.ok) return;
    const data = (await res.json()) as { attempts: Attempt[] };
    setAttempts(data.attempts);
    setCoachRefreshToken((t) => t + 1);
    notify("Question bank synced — attempt topics updated");
  };

  const handleSaveAttempt = async (input: AttemptInput, id?: string) => {
    if (id) {
      const res = await fetch(`/api/attempts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error("Could not update attempt");
      const { attempt } = (await res.json()) as { attempt: Attempt };
      setAttempts((prev) => prev.map((a) => (a.id === id ? attempt : a)));
      setCoachRefreshToken((t) => t + 1);
      announce("Attempt updated", attempts.map((a) => (a.id === id ? attempt : a)));
    } else {
      const res = await fetch("/api/attempts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error("Could not create attempt");
      const { attempt } = (await res.json()) as { attempt: Attempt };
      setAttempts((prev) => [...prev, attempt]);
      setCoachRefreshToken((t) => t + 1);
      announce("Attempt logged", [...attempts, attempt]);
    }
  };

  const handleToggleSolved = async (attempt: Attempt) => {
    const nextSolved = !attempt.solved;
    setAttempts((prev) =>
      prev.map((a) => (a.id === attempt.id ? { ...a, solved: nextSolved } : a))
    );
    const res = await fetch(`/api/attempts/${attempt.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ solved: nextSolved }),
    });
    if (!res.ok) {
      setAttempts((prev) =>
        prev.map((a) =>
          a.id === attempt.id ? { ...a, solved: attempt.solved } : a
        )
      );
      notify("Failed to update status");
      return;
    }
    announce(
      nextSolved ? "Marked solved" : "Marked unsolved",
      attempts.map((a) => (a.id === attempt.id ? { ...a, solved: nextSolved } : a))
    );
    setCoachRefreshToken((t) => t + 1);
  };

  const handleDeleteAttempt = async (id: string) => {
    const res = await fetch(`/api/attempts/${id}`, { method: "DELETE" });
    if (!res.ok) {
      notify("Failed to delete attempt");
      return;
    }
    setAttempts((prev) => prev.filter((a) => a.id !== id));
    setCoachRefreshToken((t) => t + 1);
    notify("Attempt removed");
  };

  const handleSaveSettings = async (next: ChartSettings) => {
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    });
    if (!res.ok) {
      notify("Failed to save settings");
      return;
    }
    const { settings: saved } = (await res.json()) as { settings: ChartSettings };
    setSettings(saved);
    setCoachRefreshToken((t) => t + 1);
    notify("Settings saved");
  };

  const handleImportAttempts = async (
    imported: AttemptInput[],
    mode: "append" | "replace"
  ) => {
    const res = await fetch("/api/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, attempts: imported }),
    });
    if (!res.ok) {
      notify("Import failed");
      return;
    }
    const data = (await res.json()) as { attempts: Attempt[] };
    setAttempts(data.attempts);
    setCoachRefreshToken((t) => t + 1);
    notify(`Imported ${imported.length} rows`);
  };

  const handleResetSeed = async () => {
    const res = await fetch("/api/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "reset" }),
    });
    if (!res.ok) {
      notify("Reset failed");
      return;
    }
    const data = (await res.json()) as StoreData;
    setAttempts(data.attempts);
    setSettings(data.settings);
    setCoachRefreshToken((t) => t + 1);
    notify("Restored seed data from Excel");
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.refresh();
  };

  const userInitial = (user.displayName || user.username || "?")[0].toUpperCase();

  return (
    <div className="min-h-screen bg-[#0d0f14]">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#20242f] bg-[#0d0f14]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#7dd8a3]/15 text-[#7dd8a3] ring-1 ring-[#7dd8a3]/30">
              <Code2 className="h-4.5 w-4.5" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-white">
                LC Tracker
              </h1>
              <p className="text-[11px] text-[#7d8597]">
                {user.displayName}&apos;s practice log
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1 rounded-xl border border-[#232732] bg-[#13161e] p-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-[#222735] text-white shadow-sm"
                      : "text-[#8b93a7] hover:text-[#e6e8ee]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("overview")}
              title={`${rank.label}, ${rank.points} pts`}
              aria-label={`Your rank: ${rank.label}`}
              className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs font-semibold transition hover:bg-[#13161e]"
              style={{ color: rank.color }}
            >
              <RankEmblem tier={rank.tier} size={22} />
              <span className="hidden whitespace-nowrap lg:inline">{rank.label}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenAdd}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#7dd8a3] px-3.5 py-2 text-xs font-semibold text-[#0d1117] transition hover:bg-[#95e2b5]"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Log Attempt</span>
            </button>

            <div className="flex items-center gap-2 rounded-lg border border-[#232732] bg-[#13161e] pl-1.5 pr-1 py-1">
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.displayName}
                  referrerPolicy="no-referrer"
                  className="h-6 w-6 rounded-md object-cover"
                />
              ) : (
                <div
                  className="flex h-6 w-6 items-center justify-center rounded-md bg-[#222735] font-mono text-[11px] font-semibold text-[#7dd8a3]"
                  title={`@${user.username}`}
                >
                  {userInitial}
                </div>
              )}
              <span className="hidden max-w-[90px] truncate text-xs font-medium text-[#d8dce6] md:inline">
                {user.displayName}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-md p-1 text-[#7d8597] transition hover:bg-[#222735] hover:text-[#f27d87]"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 py-6">
        {activeTab === "overview" && (
          <div className="space-y-6">
            {/* KPI row */}
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-[#232732] bg-[#14171f] p-4">
                <div className="flex items-center justify-between text-xs text-[#8b93a7]">
                  <span>Total Attempts</span>
                  <Target className="h-4 w-4 text-[#f2c46d]" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-bold text-white tabular-nums">
                    {summary.total}
                  </span>
                  <span className="text-xs text-[#7d8597]">
                    {summary.solved} solved · {summary.unsolved} unsolved
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-[#232732] bg-[#14171f] p-4">
                <div className="flex items-center justify-between text-xs text-[#8b93a7]">
                  <span>Success Rate</span>
                  <CheckCircle2 className="h-4 w-4 text-[#7dd8a3]" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-bold text-white tabular-nums">
                    {summary.successRate}%
                  </span>
                  <span className="text-xs text-[#7d8597]">across all levels</span>
                </div>
              </div>

              <div className="rounded-xl border border-[#232732] bg-[#14171f] p-4">
                <div className="flex items-center justify-between text-xs text-[#8b93a7]">
                  <span>Practice Time</span>
                  <Clock className="h-4 w-4 text-[#7dd8a3]" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-bold text-white tabular-nums">
                    {summary.totalHours}h
                  </span>
                  <span className="text-xs text-[#7d8597]">
                    avg {summary.avgMins}m / attempt
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-[#232732] bg-[#14171f] p-4">
                <div className="flex items-center justify-between text-xs text-[#8b93a7]">
                  <span>Active Streak</span>
                  <Flame className="h-4 w-4 text-[#f27d87]" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-bold text-white tabular-nums">
                    {summary.currentStreak}d
                  </span>
                  <span className="text-xs text-[#7d8597]">
                    best {summary.longestStreak}d
                  </span>
                </div>
              </div>
            </section>

            <RankCard rank={rank} onSelectAttempt={handleOpenEdit} />

            <ProgressCard
              attempts={attempts}
              settings={settings}
              onSelectAttempt={handleOpenEdit}
            />

            {/* Quick Weekly + Coach Callouts */}
            <section className="grid gap-4 md:grid-cols-2">
              <button
                type="button"
                onClick={() => setActiveTab("weekly")}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#232732] bg-gradient-to-r from-[#161a24] to-[#131720] px-5 py-4 text-left transition hover:border-[#f2c46d]/45"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#f2c46d]/12 text-[#f2c46d] ring-1 ring-[#f2c46d]/30">
                    <CalendarDays className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white">
                      {latestWeek
                        ? `Latest week: ${latestWeek.total} questions · ${latestWeek.accuracy}% accuracy`
                        : "Weekly Review"}
                    </div>
                    <div className="text-xs text-[#8b93a7]">
                      {latestWeek
                        ? `${latestWeek.rangeLabel} (${latestWeek.solved}/${latestWeek.total} solved)`
                        : "See question count and accuracy week by week."}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 text-xs font-semibold text-[#f2c46d]">
                  Weekly →
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("coach")}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#232732] bg-gradient-to-r from-[#161b26] to-[#131720] px-5 py-4 text-left transition hover:border-[#7dd8a3]/45"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#7dd8a3]/12 text-[#7dd8a3] ring-1 ring-[#7dd8a3]/30">
                    <Brain className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white">
                      Need a blind practice question?
                    </div>
                    <div className="text-xs text-[#8b93a7]">
                      Targets topics missed or over {settings.mediumGoalMins}m, topics hidden.
                    </div>
                  </div>
                </div>
                <span className="shrink-0 text-xs font-semibold text-[#7dd8a3]">
                  Coach →
                </span>
              </button>
            </section>

            {/* Primary Charts */}
            <section className="grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <TimeByDifficultyChart
                  attempts={attempts}
                  settings={settings}
                  onSelectAttempt={handleOpenEdit}
                />
              </div>
              <DifficultyBreakdownChart attempts={attempts} />
            </section>

            {/* Breakdown Table */}
            <section>
              <BreakdownTable attempts={attempts} />
            </section>

            {/* Recent Attempts Preview */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#f1f3f7]">
                  Recent Attempts
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab("attempts")}
                  className="text-xs font-medium text-[#7dd8a3] hover:underline"
                >
                  View all {attempts.length} →
                </button>
              </div>
              <AttemptsTable
                attempts={attempts}
                onEdit={handleOpenEdit}
                onDelete={handleDeleteAttempt}
                onToggleSolved={handleToggleSolved}
                compact
              />
            </section>
          </div>
        )}

        {activeTab === "attempts" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  All Attempts
                </h2>
                <p className="text-xs text-[#7d8597]">
                  Click the status circle to toggle solved, hover a title for the LeetCode link, or log a timed attempt.
                </p>
              </div>
            </div>
            <AttemptsTable
              attempts={attempts}
              onEdit={handleOpenEdit}
              onDelete={handleDeleteAttempt}
              onToggleSolved={handleToggleSolved}
            />
          </div>
        )}

        {activeTab === "weekly" && (
          <WeeklyReviewView
            attempts={attempts}
            onEdit={handleOpenEdit}
            onDelete={handleDeleteAttempt}
            onToggleSolved={handleToggleSolved}
          />
        )}

        {activeTab === "coach" && (
          <CoachView
            mediumGoalMins={settings.mediumGoalMins}
            rankLabel={rank.label}
            refreshToken={coachRefreshToken}
            onStartBlindAttempt={handleStartBlindAttempt}
          />
        )}

        {activeTab === "bank" && (
          <QuestionBankView
            onLogProblem={handleLogFromBank}
            onSyncComplete={handleRefreshAttempts}
            triedProblems={triedProblems}
          />
        )}

        {activeTab === "settings" && (
          <SettingsView
            settings={settings}
            attempts={attempts}
            onSaveSettings={handleSaveSettings}
            onImportAttempts={handleImportAttempts}
            onResetSeed={handleResetSeed}
          />
        )}
      </main>

      <AttemptModal
        open={modalOpen}
        editing={editing}
        prefill={prefill}
        blindPrefill={blindPrefill}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveAttempt}
      />

      <RankUpDialog rank={rankUp} onClose={() => setRankUp(null)} />

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-lg border border-[#2f3647] bg-[#1a1f2b] px-4 py-2.5 text-xs font-medium text-white shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}

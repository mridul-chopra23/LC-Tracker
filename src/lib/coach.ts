import { secondsToMinutes } from "@/lib/duration";
import { estimateLevel, type Level } from "@/lib/level";
import { goalMinsFor } from "@/lib/progress";
import { FALLBACK_LEVEL } from "@/lib/rank";
import type {
  Attempt,
  BlindRecommendation,
  ChartSettings,
  CoachReport,
  CoachUrgency,
  Difficulty,
  QuestionBankItem,
  TopicNeed,
} from "@/lib/types";

const DIFFICULTIES: Difficulty[] = ["Easy", "Medium", "Hard"];

function goalSecondsFor(attempt: Attempt, settings: ChartSettings): number {
  return goalMinsFor(attempt.difficulty, settings) * 60;
}

/**
 * Deterministic scoring rule. Each attempt is held to the goal time for its own
 * difficulty, so a 25-minute Easy is slow while a 35-minute Hard is on track:
 *  - Unsolved attempt    -> "Definitely needs practice" (+3.0 per topic)
 *  - Solved over goal    -> "Needs practice"            (+1.5 per topic, up to +2.2 if very slow)
 *  - Solved within goal  -> "On track"                  (-0.5 relief per topic, floored at 0)
 */
export function analyzeTopicNeeds(
  attempts: Attempt[],
  settings: ChartSettings
): TopicNeed[] {
  const buckets = new Map<
    string,
    {
      total: number;
      unsolved: number;
      overGoal: number;
      withinGoal: number;
      totalSecs: number;
      rawScore: number;
    }
  >();

  for (const a of attempts) {
    const topics = a.tags ?? [];
    if (topics.length === 0) continue;

    const goalSecs = goalSecondsFor(a, settings);
    let delta = 0;
    let isUnsolved = false;
    let isOverGoal = false;
    let isWithinGoal = false;

    if (!a.solved) {
      isUnsolved = true;
      delta = 3.0;
    } else if (a.durationSeconds > goalSecs) {
      isOverGoal = true;
      const ratio = a.durationSeconds / goalSecs;
      delta = Math.min(2.2, 1.5 + Math.max(0, ratio - 1) * 0.5);
    } else {
      isWithinGoal = true;
      delta = -0.5;
    }

    for (const topic of topics) {
      const b = buckets.get(topic) ?? {
        total: 0,
        unsolved: 0,
        overGoal: 0,
        withinGoal: 0,
        totalSecs: 0,
        rawScore: 0,
      };
      b.total += 1;
      b.totalSecs += a.durationSeconds;
      if (isUnsolved) b.unsolved += 1;
      if (isOverGoal) b.overGoal += 1;
      if (isWithinGoal) b.withinGoal += 1;
      b.rawScore += delta;
      buckets.set(topic, b);
    }
  }

  const list: TopicNeed[] = [];
  for (const [topic, b] of buckets.entries()) {
    const needScore = Math.max(0, Math.round(b.rawScore * 10) / 10);
    let urgency: CoachUrgency;
    if (b.unsolved > 0 && needScore >= 2.5) {
      urgency = "critical";
    } else if (b.unsolved > 0 || b.overGoal > 0) {
      urgency = needScore >= 4 ? "critical" : "needs_practice";
    } else {
      urgency = "solid";
    }

    list.push({
      topic,
      totalAttempts: b.total,
      unsolvedCount: b.unsolved,
      overGoalCount: b.overGoal,
      withinGoalCount: b.withinGoal,
      avgMins: b.total > 0 ? secondsToMinutes(b.totalSecs / b.total) : 0,
      needScore,
      urgency,
    });
  }

  return list.sort((a, b) => {
    const rank = { critical: 0, needs_practice: 1, solid: 2 };
    if (rank[a.urgency] !== rank[b.urgency]) return rank[a.urgency] - rank[b.urgency];
    if (b.needScore !== a.needScore) return b.needScore - a.needScore;
    if (b.unsolvedCount !== a.unsolvedCount) return b.unsolvedCount - a.unsolvedCount;
    return b.overGoalCount - a.overGoalCount;
  });
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Questions solved by this many people are well known, so they make poor blind practice. */
export const WELL_KNOWN_ACCEPTED = 500_000;
/** Below this, a question is obscure enough that popularity doesn't matter. */
const LITTLE_KNOWN_ACCEPTED = 10_000;

export function isWellKnown(p: QuestionBankItem): boolean {
  return p.acceptedCount !== null && p.acceptedCount >= WELL_KNOWN_ACCEPTED;
}

/** 1 for little-known questions, falling to 0.5 as they near the well-known cut-off. */
function freshnessFactor(p: QuestionBankItem): number {
  if (p.acceptedCount === null || p.acceptedCount <= LITTLE_KNOWN_ACCEPTED) return 1;
  const position =
    Math.log(p.acceptedCount / LITTLE_KNOWN_ACCEPTED) /
    Math.log(WELL_KNOWN_ACCEPTED / LITTLE_KNOWN_ACCEPTED);
  return 1 - 0.5 * Math.min(1, position);
}

/**
 * Share of picks from each question level, per rank tier from Bronze to Conqueror:
 * mostly the tier's own level, with some revision below it and a stretch above.
 */
const TIER_LEVEL_MIX: Partial<Record<Level, number>>[] = [
  { 1: 0.65, 2: 0.35 },
  { 1: 0.2, 2: 0.55, 3: 0.25 },
  { 2: 0.4, 3: 0.6 },
  { 2: 0.15, 3: 0.55, 4: 0.3 },
  { 3: 0.45, 4: 0.55 },
  { 3: 0.2, 4: 0.55, 5: 0.25 },
  { 4: 0.5, 5: 0.5 },
  { 4: 0.25, 5: 0.75 },
];

/** Draws a level from the tier's mix, or the nearest one that has questions. */
function drawLevel(available: Level[], tier: number, roll: number): Level {
  const mix = TIER_LEVEL_MIX[tier];
  const suited = available.filter((l) => mix[l] !== undefined);
  if (suited.length === 0) {
    const offBy = (l: Level) =>
      Math.min(...Object.keys(mix).map((m) => Math.abs(Number(m) - l)));
    return available.reduce((best, l) => (offBy(l) < offBy(best) ? l : best));
  }
  let left = roll * suited.reduce((sum, l) => sum + mix[l]!, 0);
  for (const l of suited) {
    left -= mix[l]!;
    if (left < 0) return l;
  }
  return suited[suited.length - 1];
}

/**
 * Picks unattempted questions from the Question Bank weighted by weak-topic overlap,
 * at a level that suits the user's rank.
 * Leaves out well-known questions, and prefers ones fewer people have solved.
 * Strips ALL topics & match reasons before returning so practice stays 100% blind.
 */
export function pickBlindRecommendations(params: {
  allProblems: QuestionBankItem[];
  attempts: Attempt[];
  topicNeeds: TopicNeed[];
  /** The user's rank tier, an index into TIERS. */
  tier: number;
  count: number;
  difficulty: "All" | Difficulty;
  includePaid: boolean;
  excludeIds: Set<number>;
  seed: number;
}): BlindRecommendation[] {
  const {
    allProblems,
    attempts,
    topicNeeds,
    tier,
    count,
    difficulty,
    includePaid,
    excludeIds,
    seed,
  } = params;

  const attemptedIds = new Set<number>();
  for (const a of attempts) {
    if (a.problemNumber !== null) attemptedIds.add(a.problemNumber);
  }

  const weakMap = new Map<string, number>();
  for (const t of topicNeeds) {
    if (t.urgency === "critical" || t.urgency === "needs_practice") {
      weakMap.set(t.topic, Math.max(0.5, t.needScore));
    }
  }

  // Fallback if user has no weak topics yet: pick evenly from all topics
  const hasWeakTopics = weakMap.size > 0;
  const rng = seededRandom(seed);

  interface ScoredCandidate {
    problem: QuestionBankItem;
    score: number;
    matchedTopics: string[];
  }

  const candidates: ScoredCandidate[] = [];
  for (const p of allProblems) {
    if (attemptedIds.has(p.frontendId)) continue;
    if (excludeIds.has(p.frontendId)) continue;
    if (!includePaid && p.isPaidOnly) continue;
    if (isWellKnown(p)) continue;
    if (difficulty !== "All" && p.difficulty !== difficulty) continue;

    // Filter out super-obscure very low acceptance outliers if no preference, keep broad pool
    const matchedTopics: string[] = [];
    let score = 0;

    if (hasWeakTopics) {
      for (const topic of p.topics) {
        const w = weakMap.get(topic);
        if (w !== undefined) {
          score += w;
          matchedTopics.push(topic);
        }
      }
      if (score <= 0) continue;

      // Normalize slightly so 8-tag problems don't dominate over focused 2-3 tag problems
      const tagCountPenalty = Math.max(1, Math.pow(p.topics.length / 2.5, 0.35));
      score = score / tagCountPenalty;

      // Favor a fair challenge: not extremely niche, and not solved by nearly everyone who tries
      if (p.acRate !== null && p.acRate >= 35 && p.acRate <= 65) {
        score *= 1.08;
      }
    } else {
      score = 1;
    }

    score *= freshnessFactor(p);

    // Add gentle deterministic shuffle jitter so "Shuffle" yields varied blind picks
    score *= 0.75 + rng() * 0.55;
    candidates.push({ problem: p, score, matchedTopics });
  }

  candidates.sort((a, b) => b.score - a.score);

  const byLevel = new Map<Level, ScoredCandidate[]>();
  for (const cand of candidates) {
    const { difficulty: d, acRate } = cand.problem;
    const level = estimateLevel(d, acRate) ?? FALLBACK_LEVEL[d];
    const pool = byLevel.get(level);
    if (pool) pool.push(cand);
    else byLevel.set(level, [cand]);
  }

  // Each pick draws a level that suits the rank, then takes the best match at that
  // level, preferring one that covers a new weak topic (silently!)
  const picked: ScoredCandidate[] = [];
  const coveredTopics = new Set<string>();
  while (picked.length < count && byLevel.size > 0) {
    const level = drawLevel([...byLevel.keys()].sort(), tier, rng());
    const pool = byLevel.get(level)!;
    const fresh = pool
      .slice(0, 80)
      .findIndex((c) => c.matchedTopics.some((t) => !coveredTopics.has(t)));
    const [cand] = pool.splice(Math.max(0, fresh), 1);
    if (pool.length === 0) byLevel.delete(level);
    picked.push(cand);
    for (const t of cand.matchedTopics) coveredTopics.add(t);
  }

  // Strip ALL topics and match metadata before returning to client
  return picked.map(({ problem }) => ({
    frontendId: problem.frontendId,
    title: problem.title,
    titleSlug: problem.titleSlug,
    difficulty: problem.difficulty,
    isPaidOnly: problem.isPaidOnly,
    isRetry: false,
  }));
}

export function buildCoachSummary(
  topicNeeds: TopicNeed[],
  settings: ChartSettings,
  attempts: Attempt[],
  recCount: number
): {
  summary: string;
  counts: CoachReport["counts"];
} {
  const unsolvedAttempts = attempts.filter((a) => !a.solved).length;
  const slowSolves = attempts.filter(
    (a) => a.solved && a.durationSeconds > goalSecondsFor(a, settings)
  );
  const overGoalSolvedAttempts = slowSolves.length;
  const withinGoalSolvedAttempts =
    attempts.length - unsolvedAttempts - overGoalSolvedAttempts;
  /** e.g. "2 Easy over 10m, 1 Medium over 25m" */
  const slowByDifficulty = DIFFICULTIES.map((d) => ({
    d,
    n: slowSolves.filter((a) => a.difficulty === d).length,
  }))
    .filter(({ n }) => n > 0)
    .map(({ d, n }) => `${n} ${d} over ${goalMinsFor(d, settings)}m`)
    .join(", ");

  const critical = topicNeeds.filter((t) => t.urgency === "critical");
  const needsPractice = topicNeeds.filter((t) => t.urgency === "needs_practice");
  const solid = topicNeeds.filter((t) => t.urgency === "solid");

  let summary: string;
  if (attempts.length === 0) {
    summary = `Log your first attempt to let the coach spot weak topics against your goal times and queue blind questions.`;
  } else if (critical.length > 0) {
    const topNames = critical
      .slice(0, 3)
      .map((t) => t.topic)
      .join(", ");
    const reasons = [
      unsolvedAttempts > 0 &&
        `${unsolvedAttempts} unsolved attempt${unsolvedAttempts === 1 ? "" : "s"}`,
      overGoalSolvedAttempts > 0 &&
        `${overGoalSolvedAttempts} solved too slowly (${slowByDifficulty})`,
    ]
      .filter(Boolean)
      .join(" and ");
    summary = `You definitely need practice on ${topNames} — you have ${reasons}. I queued ${recCount} blind question${recCount === 1 ? "" : "s"} below with topics hidden so you can practice cold pattern recognition.`;
  } else if (needsPractice.length > 0) {
    const topNames = needsPractice
      .slice(0, 3)
      .map((t) => t.topic)
      .join(", ");
    summary = `You're solving your problems, but too slowly on ${topNames} (${slowByDifficulty}). I picked ${recCount} blind question${recCount === 1 ? "" : "s"} to help tighten your speed without spoiling the topic.`;
  } else {
    summary = `Strong run — everything logged so far was solved within your goal time! Here ${recCount === 1 ? "is" : "are"} ${recCount} fresh blind pick${recCount === 1 ? "" : "s"} to keep sharp.`;
  }

  return {
    summary,
    counts: {
      criticalTopics: critical.length,
      needsPracticeTopics: needsPractice.length,
      solidTopics: solid.length,
      unsolvedAttempts,
      overGoalSolvedAttempts,
      withinGoalSolvedAttempts,
    },
  };
}

/**
 * Optional local small-LLM narration via Ollama (e.g. llama3.2:1b / qwen2.5:1.5b).
 * IMPORTANT: Never sends recommended question titles/topics to avoid spoilers.
 */
export async function tryOllamaNarration(params: {
  ollamaUrl: string;
  model: string;
  settings: ChartSettings;
  topicNeeds: TopicNeed[];
  counts: CoachReport["counts"];
  recCount: number;
}): Promise<string | null> {
  const { ollamaUrl, model, settings, topicNeeds, counts, recCount } = params;
  const topWeak = topicNeeds
    .filter((t) => t.urgency !== "solid")
    .slice(0, 6)
    .map(
      (t) =>
        `- ${t.topic}: ${t.unsolvedCount} unsolved, ${t.overGoalCount} solved over goal, ${t.withinGoalCount} solved within goal (avg ${t.avgMins}m)`
    )
    .join("\n");

  const prompt = `You are a concise LeetCode practice coach. Write 2-3 punchy sentences summarizing which topics need practice based on the user's goal times: Easy ${settings.easyGoalMins}m, Medium ${settings.mediumGoalMins}m, Hard ${settings.hardGoalMins}m.
Rules:
- Unsolved attempts mean they definitely need practice on those topics.
- Solved over the goal time for its difficulty means they need speed practice on those topics.
- End by noting you picked ${recCount} blind recommended questions below (do NOT mention any specific problem names or reveal which topic matches which question).

Stats: ${counts.unsolvedAttempts} unsolved, ${counts.overGoalSolvedAttempts} solved over goal, ${counts.withinGoalSolvedAttempts} solved within goal.
Weak topics:
${topWeak || "None — all solved within goal!"}`;

  try {
    const endpoint = `${ollamaUrl.replace(/\/$/, "")}/api/generate`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        options: { temperature: 0.4, num_predict: 140 },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { response?: string };
    const text = data.response?.trim();
    return text ? text : null;
  } catch {
    return null;
  }
}

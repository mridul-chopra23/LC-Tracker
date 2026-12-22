import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getSettings, listAttempts, searchProblems } from "@/lib/store";
import {
  analyzeTopicNeeds,
  buildCoachSummary,
  pickBlindRecommendations,
  tryOllamaNarration,
} from "@/lib/coach";
import type { CoachReport, Difficulty } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const rawDiff = searchParams.get("difficulty") ?? "All";
    const difficulty: "All" | Difficulty = ["Easy", "Medium", "Hard"].includes(rawDiff)
      ? (rawDiff as Difficulty)
      : "All";
    const count = Math.min(6, Math.max(1, Number(searchParams.get("count") ?? "3") || 3));
    const includePaid = searchParams.get("includePaid") === "1";
    const seed = Number(searchParams.get("seed") ?? Date.now()) || Date.now();
    const excludeParam = searchParams.get("exclude") ?? "";
    const excludeIds = new Set(
      excludeParam
        .split(",")
        .map((s) => Number.parseInt(s.trim(), 10))
        .filter((n) => Number.isInteger(n) && n > 0)
    );

    const useOllama = searchParams.get("useOllama") === "1";
    const ollamaUrl =
      searchParams.get("ollamaUrl")?.trim() ||
      process.env.OLLAMA_URL ||
      "http://127.0.0.1:11434";
    const ollamaModel =
      searchParams.get("ollamaModel")?.trim() ||
      process.env.OLLAMA_MODEL ||
      "llama3.2:1b";

    const [attempts, settings] = await Promise.all([
      listAttempts(user.id),
      getSettings(user.id),
    ]);
    const topicNeeds = analyzeTopicNeeds(attempts, settings.mediumGoalMins);

    // Load full local SQLite question bank (fast — ~4k rows) for blind recommendation scoring
    const { problems: allProblems } = searchProblems({ limit: 10000, offset: 0 });
    const recommendations = pickBlindRecommendations({
      allProblems,
      attempts,
      topicNeeds,
      count,
      difficulty,
      includePaid,
      excludeIds,
      seed,
    });

    const { summary: builtinSummary, counts } = buildCoachSummary(
      topicNeeds,
      settings.mediumGoalMins,
      attempts,
      recommendations.length
    );

    let summary = builtinSummary;
    let engine: CoachReport["engine"] = "builtin";
    let usedModel: string | null = null;

    if (useOllama) {
      const llmText = await tryOllamaNarration({
        ollamaUrl,
        model: ollamaModel,
        mediumGoalMins: settings.mediumGoalMins,
        topicNeeds,
        counts,
        recCount: recommendations.length,
      });
      if (llmText) {
        summary = llmText;
        engine = "ollama";
        usedModel = ollamaModel;
      }
    }

    const report: CoachReport = {
      summary,
      engine,
      ollamaModel: usedModel,
      mediumGoalMins: settings.mediumGoalMins,
      generatedAt: new Date().toISOString(),
      counts,
      topics: topicNeeds,
      recommendations,
    };

    return NextResponse.json({ report });
  } catch (err) {
    console.error("GET /api/coach failed:", err);
    return NextResponse.json(
      { error: "Failed to generate practice coach report" },
      { status: 500 }
    );
  }
}

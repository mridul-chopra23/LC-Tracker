import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  getLatestSyncLog,
  getQuestionBankStats,
  listAllTopics,
  searchProblems,
} from "@/lib/store";
import { getCurrentSyncStatus } from "@/lib/leetcode";
import { DIFFICULTIES } from "@/lib/stats";
import type { ProblemStatus } from "@/lib/types";

const STATUSES: ProblemStatus[] = ["todo", "attempted", "solved"];

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") ?? undefined;
    // Comma-separated, e.g. "Medium,Hard"
    const requested = (searchParams.get("difficulty") ?? "").split(",");
    const difficulties = DIFFICULTIES.filter((d) => requested.includes(d));
    const status = STATUSES.find((s) => s === searchParams.get("status"));
    const topic = searchParams.get("topic") ?? undefined;
    const limit = Number(searchParams.get("limit") ?? "40");
    const offset = Number(searchParams.get("offset") ?? "0");

    const [{ problems, total }, stats, topics, syncStatus, latestLog] =
      await Promise.all([
        searchProblems({
          q,
          difficulties,
          status: status && { userId: user.id, value: status },
          topic,
          limit: Number.isFinite(limit) ? limit : 40,
          offset: Number.isFinite(offset) ? offset : 0,
        }),
        getQuestionBankStats(),
        listAllTopics(),
        getCurrentSyncStatus(),
        getLatestSyncLog(),
      ]);

    return NextResponse.json({
      problems,
      total,
      stats,
      topics,
      syncStatus,
      latestLog,
    });
  } catch (err) {
    console.error("GET /api/question-bank failed:", err);
    return NextResponse.json(
      { error: "Failed to query question bank" },
      { status: 500 }
    );
  }
}

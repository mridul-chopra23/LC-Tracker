import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getProblemByNumber, upsertProblems } from "@/lib/store";
import { fetchProblemByNumberFromLeetCode } from "@/lib/leetcode";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const rawNum = searchParams.get("number") ?? searchParams.get("id") ?? "";
  const num = Number.parseInt(rawNum.trim(), 10);
  const allowRemote = searchParams.get("remote") !== "0";

  if (!Number.isInteger(num) || num <= 0) {
    return NextResponse.json(
      { error: "Provide a valid positive LeetCode problem number" },
      { status: 400 }
    );
  }

  try {
    // 1. Check local SQLite database first (instant).
    const cached = getProblemByNumber(num);
    if (cached) {
      return NextResponse.json({ problem: cached, source: "database" });
    }

    if (!allowRemote) {
      return NextResponse.json(
        { error: `Problem #${num} is not in local database`, problem: null },
        { status: 404 }
      );
    }

    // 2. Fallback to live LeetCode GraphQL lookup and cache in SQLite.
    const fetched = await fetchProblemByNumberFromLeetCode(num);
    if (!fetched) {
      return NextResponse.json(
        { error: `Problem #${num} not found on LeetCode`, problem: null },
        { status: 404 }
      );
    }

    upsertProblems([fetched]);
    return NextResponse.json({ problem: fetched, source: "leetcode" });
  } catch (err) {
    console.error(`GET /api/question-bank/lookup?number=${num} failed:`, err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to look up problem",
      },
      { status: 502 }
    );
  }
}

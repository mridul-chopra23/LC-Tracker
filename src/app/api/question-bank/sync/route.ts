import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getLatestSyncLog, getQuestionBankStats } from "@/lib/store";
import { getCurrentSyncStatus, startFullQuestionBankSync } from "@/lib/leetcode";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({
    syncStatus: getCurrentSyncStatus(),
    stats: getQuestionBankStats(),
    latestLog: getLatestSyncLog(),
  });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const wait = searchParams.get("wait") === "1";

  const promise = startFullQuestionBankSync();
  if (wait) {
    const syncStatus = await promise;
    return NextResponse.json({
      syncStatus,
      stats: getQuestionBankStats(),
      latestLog: getLatestSyncLog(),
    });
  }

  return NextResponse.json(
    {
      syncStatus: getCurrentSyncStatus(),
      stats: getQuestionBankStats(),
    },
    { status: 202 }
  );
}

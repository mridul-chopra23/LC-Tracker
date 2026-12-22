import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getLatestSyncLog, getQuestionBankStats } from "@/lib/store";
import {
  beginQuestionBankSync,
  getCurrentSyncStatus,
  runQuestionBankSync,
} from "@/lib/leetcode";

export const dynamic = "force-dynamic";
// A full sync outlives the response, so give the function time to finish it.
export const maxDuration = 300;

async function report() {
  const [syncStatus, stats, latestLog] = await Promise.all([
    getCurrentSyncStatus(),
    getQuestionBankStats(),
    getLatestSyncLog(),
  ]);
  return { syncStatus, stats, latestLog };
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await report());
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const wait = searchParams.get("wait") === "1";

  const logId = await beginQuestionBankSync();
  if (logId !== null) {
    if (wait) {
      await runQuestionBankSync(logId);
    } else {
      // Keeps the serverless function alive after the response is sent.
      after(() => runQuestionBankSync(logId));
    }
  }

  return NextResponse.json(await report(), { status: wait ? 200 : 202 });
}

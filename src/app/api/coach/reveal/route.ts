import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getProblemByNumber } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Explicit opt-in endpoint to reveal topics after solving a blind recommendation. */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const num = Number.parseInt(searchParams.get("number") ?? "", 10);
  if (!Number.isInteger(num) || num <= 0) {
    return NextResponse.json({ error: "Invalid problem number" }, { status: 400 });
  }
  const problem = await getProblemByNumber(num);
  if (!problem) {
    return NextResponse.json({ error: "Problem not found" }, { status: 404 });
  }
  return NextResponse.json({
    frontendId: problem.frontendId,
    title: problem.title,
    difficulty: problem.difficulty,
    topics: problem.topics,
    acRate: problem.acRate,
  });
}

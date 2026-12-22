import { NextResponse } from "next/server";
import {
  countUnclaimedAttempts,
  countUsers,
  getCurrentUser,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  return NextResponse.json({
    user,
    hasUsers: (await countUsers()) > 0,
    unclaimedAttempts: await countUnclaimedAttempts(),
  });
}

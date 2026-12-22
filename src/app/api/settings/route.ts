import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { getSettings, updateSettings } from "@/lib/store";

const settingsSchema = z.object({
  easyGoalMins: z.number().min(1).max(240).optional(),
  mediumGoalMins: z.number().min(1).max(240).optional(),
  hardGoalMins: z.number().min(1).max(240).optional(),
  yAxisCapMins: z.number().min(10).max(360).optional(),
});

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const settings = await getSettings(user.id);
    return NextResponse.json({ settings });
  } catch (err) {
    console.error("GET /api/settings failed:", err);
    return NextResponse.json({ error: "Failed to load settings" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = await request.json();
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid settings", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const settings = await updateSettings(user.id, parsed.data);
    return NextResponse.json({ settings });
  } catch (err) {
    console.error("PUT /api/settings failed:", err);
    return NextResponse.json({ error: "Failed to save settings" }, { status: 500 });
  }
}

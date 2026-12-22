import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { createAttempt, listAttempts } from "@/lib/store";

const attemptSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  durationSeconds: z.number().min(0).max(86400),
  difficulty: z.enum(["Easy", "Medium", "Hard"]),
  title: z.string().min(1, "Title is required").max(300),
  problemNumber: z.number().int().positive().nullable().optional(),
  slug: z.string().max(300).nullable().optional(),
  remarks: z.string().max(4000).optional(),
  solved: z.boolean(),
  tags: z.array(z.string()).optional(),
});

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const attempts = await listAttempts(user.id);
    return NextResponse.json({ attempts });
  } catch (err) {
    console.error("GET /api/attempts failed:", err);
    return NextResponse.json({ error: "Failed to load attempts" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = await request.json();
    const parsed = attemptSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid attempt data", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const attempt = await createAttempt(user.id, parsed.data);
    return NextResponse.json({ attempt }, { status: 201 });
  } catch (err) {
    console.error("POST /api/attempts failed:", err);
    return NextResponse.json({ error: "Failed to create attempt" }, { status: 500 });
  }
}

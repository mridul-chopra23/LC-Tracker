import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { replaceAttempts, resetToSeed } from "@/lib/store";

const importSchema = z.object({
  mode: z.enum(["append", "replace", "reset"]).default("append"),
  attempts: z
    .array(
      z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        durationSeconds: z.number().min(0).max(86400),
        difficulty: z.enum(["Easy", "Medium", "Hard"]),
        title: z.string().min(1).max(300),
        remarks: z.string().max(4000).optional(),
        solved: z.boolean(),
      })
    )
    .optional(),
});

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = await request.json();
    const parsed = importSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid import payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    if (parsed.data.mode === "reset") {
      const store = await resetToSeed(user.id);
      return NextResponse.json(store);
    }

    const attempts = await replaceAttempts(
      user.id,
      parsed.data.attempts ?? [],
      parsed.data.mode
    );
    return NextResponse.json({ attempts, count: attempts.length });
  } catch (err) {
    console.error("POST /api/import failed:", err);
    return NextResponse.json({ error: "Failed to import attempts" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { deleteAttempt, updateAttempt } from "@/lib/store";

const patchSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  durationSeconds: z.number().min(0).max(86400).optional(),
  difficulty: z.enum(["Easy", "Medium", "Hard"]).optional(),
  title: z.string().min(1).max(300).optional(),
  problemNumber: z.number().int().positive().nullable().optional(),
  slug: z.string().max(300).nullable().optional(),
  remarks: z.string().max(4000).optional(),
  solved: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid update payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const attempt = await updateAttempt(user.id, id, parsed.data);
    if (!attempt) {
      return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
    }
    return NextResponse.json({ attempt });
  } catch (err) {
    console.error("PATCH /api/attempts/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update attempt" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { id } = await context.params;
    const removed = await deleteAttempt(user.id, id);
    if (!removed) {
      return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/attempts/[id] failed:", err);
    return NextResponse.json({ error: "Failed to delete attempt" }, { status: 500 });
  }
}

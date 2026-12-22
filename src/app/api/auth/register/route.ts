import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildSessionCookieOptions,
  createSession,
  findUserByUsername,
  registerUser,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters")
    .max(32, "Username must be 32 characters or less")
    .regex(
      /^[a-zA-Z0-9._-]+$/,
      "Username can only use letters, numbers, dots, underscores, or hyphens"
    ),
  displayName: z.string().trim().max(48).optional(),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .max(128),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      const firstErr =
        parsed.error.issues[0]?.message ?? "Invalid registration details";
      return NextResponse.json({ error: firstErr }, { status: 400 });
    }

    const existing = await findUserByUsername(parsed.data.username);
    if (existing) {
      return NextResponse.json(
        { error: "That username is already taken" },
        { status: 409 }
      );
    }

    const { user, claimedAttempts } = await registerUser({
      username: parsed.data.username,
      displayName: parsed.data.displayName || parsed.data.username,
      password: parsed.data.password,
    });

    const { token, expiresAt } = await createSession(user.id);
    const response = NextResponse.json(
      { user, claimedAttempts },
      { status: 201 }
    );
    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      buildSessionCookieOptions(expiresAt, request)
    );
    return response;
  } catch (err) {
    console.error("POST /api/auth/register failed:", err);
    return NextResponse.json(
      { error: "Failed to create account" },
      { status: 500 }
    );
  }
}

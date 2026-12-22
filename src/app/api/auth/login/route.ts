import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildSessionCookieOptions,
  createSession,
  findUserByUsername,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from "@/lib/auth";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Username is required"),
  password: z.string().min(1, "Password is required"),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Enter both username and password" },
        { status: 400 }
      );
    }

    const found = await findUserByUsername(parsed.data.username);
    if (!found || !verifyPassword(parsed.data.password, found.passwordHash)) {
      return NextResponse.json(
        { error: "Invalid username or password" },
        { status: 401 }
      );
    }

    const { token, expiresAt } = await createSession(found.id);
    const response = NextResponse.json({
      user: {
        id: found.id,
        username: found.username,
        displayName: found.displayName,
        createdAt: found.createdAt,
      },
    });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      buildSessionCookieOptions(expiresAt, request)
    );
    return response;
  } catch (err) {
    console.error("POST /api/auth/login failed:", err);
    return NextResponse.json(
      { error: "Sign in failed" },
      { status: 500 }
    );
  }
}

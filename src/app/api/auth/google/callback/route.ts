import crypto from "crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  buildSessionCookieOptions,
  createSession,
  findOrCreateGoogleUser,
  getAppOrigin,
  GOOGLE_OAUTH_COOKIE_NAME,
  isGoogleAuthConfigured,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(request: Request) {
  const origin = getAppOrigin(request);
  const url = new URL(request.url);
  const clearOAuthCookie = (res: NextResponse) => {
    res.cookies.set(GOOGLE_OAUTH_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return res;
  };

  if (!isGoogleAuthConfigured()) {
    return clearOAuthCookie(
      NextResponse.redirect(`${origin}/?auth_error=google_not_configured`)
    );
  }

  const oauthErr = url.searchParams.get("error");
  if (oauthErr) {
    return clearOAuthCookie(
      NextResponse.redirect(`${origin}/?auth_error=google_cancelled`)
    );
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) {
    return clearOAuthCookie(
      NextResponse.redirect(`${origin}/?auth_error=google_invalid_callback`)
    );
  }

  const cookieStore = await cookies();
  const rawOauth = cookieStore.get(GOOGLE_OAUTH_COOKIE_NAME)?.value;
  if (!rawOauth) {
    return clearOAuthCookie(
      NextResponse.redirect(`${origin}/?auth_error=google_state_expired`)
    );
  }

  let savedState = "";
  let codeVerifier = "";
  try {
    const parsed = JSON.parse(rawOauth) as { state?: string; codeVerifier?: string };
    savedState = parsed.state ?? "";
    codeVerifier = parsed.codeVerifier ?? "";
  } catch {
    return clearOAuthCookie(
      NextResponse.redirect(`${origin}/?auth_error=google_state_invalid`)
    );
  }

  if (!savedState || !codeVerifier || !safeEqual(state, savedState)) {
    return clearOAuthCookie(
      NextResponse.redirect(`${origin}/?auth_error=google_state_mismatch`)
    );
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
        code,
        code_verifier: codeVerifier,
        grant_type: "authorization_code",
        redirect_uri: `${origin}/api/auth/google/callback`,
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (!tokenRes.ok) {
      console.error("Google token exchange failed:", await tokenRes.text());
      return clearOAuthCookie(
        NextResponse.redirect(`${origin}/?auth_error=google_token_failed`)
      );
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      return clearOAuthCookie(
        NextResponse.redirect(`${origin}/?auth_error=google_token_failed`)
      );
    }

    const profileRes = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        signal: AbortSignal.timeout(12000),
      }
    );

    if (!profileRes.ok) {
      return clearOAuthCookie(
        NextResponse.redirect(`${origin}/?auth_error=google_profile_failed`)
      );
    }

    const profile = (await profileRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!profile.sub || !profile.email || !profile.email_verified) {
      return clearOAuthCookie(
        NextResponse.redirect(`${origin}/?auth_error=google_email_unverified`)
      );
    }

    const { user } = await findOrCreateGoogleUser({
      sub: profile.sub,
      email: profile.email,
      name: profile.name ?? profile.email.split("@")[0],
      picture: profile.picture ?? null,
    });

    const { token, expiresAt } = await createSession(user.id);
    const response = NextResponse.redirect(`${origin}/`);
    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      buildSessionCookieOptions(expiresAt, request)
    );
    return clearOAuthCookie(response);
  } catch (err) {
    console.error("Google OAuth callback error:", err);
    return clearOAuthCookie(
      NextResponse.redirect(`${origin}/?auth_error=google_failed`)
    );
  }
}

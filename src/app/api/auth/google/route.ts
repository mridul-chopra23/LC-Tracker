import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  getAppOrigin,
  GOOGLE_OAUTH_COOKIE_NAME,
  isGoogleAuthConfigured,
} from "@/lib/auth";

export async function GET(request: Request) {
  const origin = getAppOrigin(request);

  if (!isGoogleAuthConfigured()) {
    return NextResponse.redirect(`${origin}/?auth_error=google_not_configured`);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID!.trim();
  const redirectUri = `${origin}/api/auth/google/callback`;

  // CSRF state + PKCE (S256)
  const state = crypto.randomBytes(24).toString("base64url");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("prompt", "select_account");

  const response = NextResponse.redirect(authUrl.toString());
  const isHttps = origin.startsWith("https://");
  response.cookies.set(
    GOOGLE_OAUTH_COOKIE_NAME,
    JSON.stringify({ state, codeVerifier }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 600, // 10 minutes
    }
  );
  return response;
}

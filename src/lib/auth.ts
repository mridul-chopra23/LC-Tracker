import crypto from "crypto";
import { cookies } from "next/headers";
import { getDb, type Statement } from "@/lib/db";
import type { AuthUser } from "@/lib/types";

export const SESSION_COOKIE_NAME = "lc_session";
export const GOOGLE_OAUTH_COOKIE_NAME = "lc_google_oauth";
const SESSION_TTL_DAYS = 30;

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(":");
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, "hex");
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export async function countUsers(): Promise<number> {
  const db = await getDb();
  const row = await db.get("SELECT COUNT(*) AS count FROM users") as { count: number } | undefined;
  return Number(row?.count ?? 0);
}

export async function countUnclaimedAttempts(): Promise<number> {
  const db = await getDb();
  const row = await db.get("SELECT COUNT(*) AS count FROM attempts WHERE user_id IS NULL") as { count: number } | undefined;
  return Number(row?.count ?? 0);
}

export async function findUserByUsername(
  username: string
): Promise<(AuthUser & { passwordHash: string }) | null> {
  const db = await getDb();
  const row = await db.get("SELECT id, username, display_name, email, avatar_url, password_hash, created_at FROM users WHERE LOWER(username) = LOWER(?)", username.trim());
  if (!row) return null;
  return {
    id: String(row.id),
    username: String(row.username),
    displayName: String(row.display_name),
    email: row.email ? String(row.email) : null,
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    passwordHash: String(row.password_hash),
    createdAt: String(row.created_at),
  };
}

/**
 * Statements that hand pre-existing single-user attempts & chart goals to a new user.
 * Run in the same batch as the user's INSERT: they only act if it is the sole account.
 */
function claimOrphanDataStatements(userId: string): Statement[] {
  return [
    {
      sql: `
        UPDATE attempts SET user_id = ?
        WHERE user_id IS NULL AND (SELECT COUNT(*) FROM users) = 1
      `,
      args: [userId],
    },
    {
      sql: `
        INSERT OR IGNORE INTO user_settings (user_id, key, value)
        SELECT ?, key, value FROM settings
        WHERE key IN ('easyGoalMins', 'mediumGoalMins', 'hardGoalMins', 'yAxisCapMins')
          AND (SELECT COUNT(*) FROM users) = 1
      `,
      args: [userId],
    },
  ];
}

async function generateUniqueUsername(base: string): Promise<string> {
  const db = await getDb();
  const cleaned =
    base
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, "")
      .replace(/^[^a-z0-9]+/, "")
      .slice(0, 24) || "user";

  const candidateBase = cleaned.length >= 3 ? cleaned : `${cleaned}user`;
  let candidate = candidateBase;
  let suffix = 2;
  while (
    await db.get(
      "SELECT 1 FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1",
      candidate
    )
  ) {
    candidate = `${candidateBase.slice(0, 28)}${suffix}`;
    suffix += 1;
  }
  return candidate;
}

/**
 * Link or create a user from a verified Google OpenID profile.
 * If this is the very first user on the instance, claims any orphan local data.
 */
export async function findOrCreateGoogleUser(params: {
  sub: string;
  email: string;
  name: string;
  picture?: string | null;
}): Promise<{ user: AuthUser; claimedAttempts: number }> {
  const db = await getDb();
  const now = new Date().toISOString();
  const normalizedEmail = params.email.trim().toLowerCase();
  const displayName = params.name.trim() || normalizedEmail.split("@")[0];
  const picture = params.picture?.trim() || null;

  // 1. Existing Google account link
  const existingLink = await db.get(`
      SELECT u.id, u.username, u.display_name, u.email, u.avatar_url, u.created_at
      FROM oauth_accounts oa
      INNER JOIN users u ON u.id = oa.user_id
      WHERE oa.provider = 'google' AND oa.provider_account_id = ?
    `, params.sub);

  if (existingLink) {
    const id = String(existingLink.id);
    if (picture && picture !== existingLink.avatar_url) {
      await db.run("UPDATE users SET avatar_url = ? WHERE id = ?", picture, id);
    }
    return {
      user: {
        id,
        username: String(existingLink.username),
        displayName: String(existingLink.display_name),
        email: existingLink.email ? String(existingLink.email) : normalizedEmail,
        avatarUrl: picture ?? (existingLink.avatar_url ? String(existingLink.avatar_url) : null),
        createdAt: String(existingLink.created_at),
      },
      claimedAttempts: 0,
    };
  }

  // 2. Link to existing user with the same verified email
  const byEmail = await db.get(
    "SELECT id, username, display_name, email, avatar_url, created_at FROM users WHERE LOWER(email) = LOWER(?)",
    normalizedEmail
  );

  if (byEmail) {
    const id = String(byEmail.id);
    const statements: Statement[] = [
      {
        sql: `
          INSERT OR IGNORE INTO oauth_accounts (provider, provider_account_id, user_id, email, created_at)
          VALUES ('google', ?, ?, ?, ?)
        `,
        args: [params.sub, id, normalizedEmail, now],
      },
    ];
    if (picture && !byEmail.avatar_url) {
      statements.push({
        sql: "UPDATE users SET avatar_url = ? WHERE id = ?",
        args: [picture, id],
      });
    }
    await db.batch(statements);
    return {
      user: {
        id,
        username: String(byEmail.username),
        displayName: String(byEmail.display_name),
        email: normalizedEmail,
        avatarUrl: picture ?? (byEmail.avatar_url ? String(byEmail.avatar_url) : null),
        createdAt: String(byEmail.created_at),
      },
      claimedAttempts: 0,
    };
  }

  // 3. Create brand-new user account
  const id = crypto.randomUUID();
  const username = await generateUniqueUsername(
    normalizedEmail.split("@")[0] || displayName
  );
  // Unusable password sentinel so password login can never match an OAuth-only account
  const unusableHash = `oauth:google:${crypto.randomBytes(24).toString("hex")}`;

  const results = await db.batch([
    {
      sql: `
        INSERT INTO users (id, username, display_name, email, avatar_url, password_hash, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      args: [id, username, displayName, normalizedEmail, picture, unusableHash, now],
    },
    {
      sql: `
        INSERT INTO oauth_accounts (provider, provider_account_id, user_id, email, created_at)
        VALUES ('google', ?, ?, ?, ?)
      `,
      args: [params.sub, id, normalizedEmail, now],
    },
    ...claimOrphanDataStatements(id),
  ]);

  return {
    user: {
      id,
      username,
      displayName,
      email: normalizedEmail,
      avatarUrl: picture,
      createdAt: now,
    },
    claimedAttempts: results[2].rowsAffected,
  };
}

export function isGoogleAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

export function getAppOrigin(request: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    (request.url.startsWith("https://") ? "https" : "http");
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host")?.trim();
  if (host) return `${proto}://${host}`;
  return new URL(request.url).origin;
}

/**
 * Create a user account. If this is the very first user on the instance,
 * automatically claim any pre-existing single-user attempts & chart settings.
 */
export async function registerUser(params: {
  username: string;
  displayName: string;
  password: string;
}): Promise<{ user: AuthUser; claimedAttempts: number }> {
  const db = await getDb();
  const id = crypto.randomUUID();
  const username = params.username.trim();
  const displayName = params.displayName.trim() || username;
  const passwordHash = hashPassword(params.password);
  const now = new Date().toISOString();

  const results = await db.batch([
    {
      sql: `
        INSERT INTO users (id, username, display_name, password_hash, created_at)
        VALUES (?, ?, ?, ?, ?)
      `,
      args: [id, username, displayName, passwordHash, now],
    },
    ...claimOrphanDataStatements(id),
  ]);

  return {
    user: { id, username, displayName, createdAt: now },
    claimedAttempts: results[1].rowsAffected,
  };
}

export async function createSession(userId: string): Promise<{
  token: string;
  expiresAt: Date;
}> {
  const db = await getDb();
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_DAYS * 86400 * 1000);

  // Opportunistically clean expired sessions
  await db.run("DELETE FROM sessions WHERE expires_at <= ?", now.toISOString());

  await db.run(`
    INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
    VALUES (?, ?, ?, ?)
  `, tokenHash, userId, now.toISOString(), expiresAt.toISOString());

  return { token, expiresAt };
}

export async function deleteSessionByToken(token: string | undefined): Promise<void> {
  if (!token) return;
  const db = await getDb();
  await db.run("DELETE FROM sessions WHERE token_hash = ?", hashToken(token));
}

export async function getUserFromSessionToken(token: string | undefined): Promise<AuthUser | null> {
  if (!token) return null;
  const db = await getDb();
  const now = new Date().toISOString();
  const row = await db.get(`
      SELECT u.id, u.username, u.display_name, u.email, u.avatar_url, u.created_at
      FROM sessions s
      INNER JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ?
    `, hashToken(token), now);

  if (!row) return null;
  return {
    id: String(row.id),
    username: String(row.username),
    displayName: String(row.display_name),
    email: row.email ? String(row.email) : null,
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    createdAt: String(row.created_at),
  };
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  return getUserFromSessionToken(token);
}

export function buildSessionCookieOptions(expiresAt: Date, request?: Request) {
  const isHttps =
    request?.headers.get("x-forwarded-proto") === "https" ||
    request?.url.startsWith("https://") === true;
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttps,
    path: "/",
    expires: expiresAt,
  };
}

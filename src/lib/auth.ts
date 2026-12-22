import crypto from "crypto";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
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

export function countUsers(): number {
  const db = getDb();
  const row = db
    .prepare("SELECT COUNT(*) AS count FROM users")
    .get() as { count: number } | undefined;
  return Number(row?.count ?? 0);
}

export function countUnclaimedAttempts(): number {
  const db = getDb();
  const row = db
    .prepare("SELECT COUNT(*) AS count FROM attempts WHERE user_id IS NULL")
    .get() as { count: number } | undefined;
  return Number(row?.count ?? 0);
}

export function findUserByUsername(
  username: string
): (AuthUser & { passwordHash: string }) | null {
  const db = getDb();
  const row = db
    .prepare(
      "SELECT id, username, display_name, email, avatar_url, password_hash, created_at FROM users WHERE LOWER(username) = LOWER(?)"
    )
    .get(username.trim());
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

function claimOrphanDataForFirstUser(userId: string): number {
  const db = getDb();
  const claimRes = db
    .prepare("UPDATE attempts SET user_id = ? WHERE user_id IS NULL")
    .run(userId);
  const legacyKeys = [
    "easyGoalMins",
    "mediumGoalMins",
    "hardGoalMins",
    "yAxisCapMins",
  ];
  const getLegacy = db.prepare("SELECT value FROM settings WHERE key = ?");
  const putUserSetting = db.prepare(
    "INSERT OR IGNORE INTO user_settings (user_id, key, value) VALUES (?, ?, ?)"
  );
  for (const key of legacyKeys) {
    const row = getLegacy.get(key) as { value?: string } | undefined;
    if (row?.value) {
      putUserSetting.run(userId, key, String(row.value));
    }
  }
  return claimRes.changes;
}

function generateUniqueUsername(base: string): string {
  const db = getDb();
  const cleaned =
    base
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, "")
      .replace(/^[^a-z0-9]+/, "")
      .slice(0, 24) || "user";

  const candidateBase = cleaned.length >= 3 ? cleaned : `${cleaned}user`;
  let candidate = candidateBase;
  let suffix = 2;
  const check = db.prepare(
    "SELECT 1 FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1"
  );
  while (check.get(candidate)) {
    candidate = `${candidateBase.slice(0, 28)}${suffix}`;
    suffix += 1;
  }
  return candidate;
}

/**
 * Link or create a user from a verified Google OpenID profile.
 * If this is the very first user on the instance, claims any orphan local data.
 */
export function findOrCreateGoogleUser(params: {
  sub: string;
  email: string;
  name: string;
  picture?: string | null;
}): { user: AuthUser; claimedAttempts: number } {
  const db = getDb();
  const now = new Date().toISOString();
  const normalizedEmail = params.email.trim().toLowerCase();
  const displayName = params.name.trim() || normalizedEmail.split("@")[0];
  const picture = params.picture?.trim() || null;

  // 1. Existing Google account link
  const existingLink = db
    .prepare(`
      SELECT u.id, u.username, u.display_name, u.email, u.avatar_url, u.created_at
      FROM oauth_accounts oa
      INNER JOIN users u ON u.id = oa.user_id
      WHERE oa.provider = 'google' AND oa.provider_account_id = ?
    `)
    .get(params.sub);

  if (existingLink) {
    const id = String(existingLink.id);
    if (picture && picture !== existingLink.avatar_url) {
      db.prepare("UPDATE users SET avatar_url = ? WHERE id = ?").run(picture, id);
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

  let claimedAttempts = 0;

  db.exec("BEGIN");
  try {
    // 2. Link to existing user with the same verified email
    const byEmail = db
      .prepare(
        "SELECT id, username, display_name, email, avatar_url, created_at FROM users WHERE LOWER(email) = LOWER(?)"
      )
      .get(normalizedEmail);

    if (byEmail) {
      const id = String(byEmail.id);
      db.prepare(`
        INSERT OR IGNORE INTO oauth_accounts (provider, provider_account_id, user_id, email, created_at)
        VALUES ('google', ?, ?, ?, ?)
      `).run(params.sub, id, normalizedEmail, now);

      if (picture && !byEmail.avatar_url) {
        db.prepare("UPDATE users SET avatar_url = ? WHERE id = ?").run(picture, id);
      }
      db.exec("COMMIT");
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
    const existingUsers = Number(
      (db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number })
        .count
    );
    const id = crypto.randomUUID();
    const username = generateUniqueUsername(normalizedEmail.split("@")[0] || displayName);
    // Unusable password sentinel so password login can never match an OAuth-only account
    const unusableHash = `oauth:google:${crypto.randomBytes(24).toString("hex")}`;

    db.prepare(`
      INSERT INTO users (id, username, display_name, email, avatar_url, password_hash, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, username, displayName, normalizedEmail, picture, unusableHash, now);

    db.prepare(`
      INSERT INTO oauth_accounts (provider, provider_account_id, user_id, email, created_at)
      VALUES ('google', ?, ?, ?, ?)
    `).run(params.sub, id, normalizedEmail, now);

    if (existingUsers === 0) {
      claimedAttempts = claimOrphanDataForFirstUser(id);
    }

    db.exec("COMMIT");
    return {
      user: {
        id,
        username,
        displayName,
        email: normalizedEmail,
        avatarUrl: picture,
        createdAt: now,
      },
      claimedAttempts,
    };
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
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
export function registerUser(params: {
  username: string;
  displayName: string;
  password: string;
}): { user: AuthUser; claimedAttempts: number } {
  const db = getDb();
  const id = crypto.randomUUID();
  const username = params.username.trim();
  const displayName = params.displayName.trim() || username;
  const passwordHash = hashPassword(params.password);
  const now = new Date().toISOString();

  let claimedAttempts = 0;

  db.exec("BEGIN");
  try {
    const existingUsers = Number(
      (db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number })
        .count
    );

    db.prepare(`
      INSERT INTO users (id, username, display_name, password_hash, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, username, displayName, passwordHash, now);

    if (existingUsers === 0) {
      const claimRes = db
        .prepare("UPDATE attempts SET user_id = ? WHERE user_id IS NULL")
        .run(id);
      claimedAttempts = claimRes.changes;

      // Copy existing global chart goal settings to the first user
      const legacyKeys = [
        "easyGoalMins",
        "mediumGoalMins",
        "hardGoalMins",
        "yAxisCapMins",
      ];
      const getLegacy = db.prepare("SELECT value FROM settings WHERE key = ?");
      const putUserSetting = db.prepare(
        "INSERT OR IGNORE INTO user_settings (user_id, key, value) VALUES (?, ?, ?)"
      );
      for (const key of legacyKeys) {
        const row = getLegacy.get(key) as { value?: string } | undefined;
        if (row?.value) {
          putUserSetting.run(id, key, String(row.value));
        }
      }
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return {
    user: { id, username, displayName, createdAt: now },
    claimedAttempts,
  };
}

export function createSession(userId: string): {
  token: string;
  expiresAt: Date;
} {
  const db = getDb();
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_DAYS * 86400 * 1000);

  // Opportunistically clean expired sessions
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now.toISOString());

  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
    VALUES (?, ?, ?, ?)
  `).run(tokenHash, userId, now.toISOString(), expiresAt.toISOString());

  return { token, expiresAt };
}

export function deleteSessionByToken(token: string | undefined): void {
  if (!token) return;
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
}

export function getUserFromSessionToken(token: string | undefined): AuthUser | null {
  if (!token) return null;
  const db = getDb();
  const now = new Date().toISOString();
  const row = db
    .prepare(`
      SELECT u.id, u.username, u.display_name, u.email, u.avatar_url, u.created_at
      FROM sessions s
      INNER JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ?
    `)
    .get(hashToken(token), now);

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

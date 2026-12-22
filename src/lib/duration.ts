/**
 * Helpers for parsing and formatting durations (mm:ss or plain minutes),
 * LeetCode problem titles/slugs, and Excel dates.
 */

export function parseTitleMeta(rawTitle: string): {
  problemNumber: number | null;
  cleanTitle: string;
  slug: string | null;
} {
  const trimmed = rawTitle.trim();
  const match = trimmed.match(/^(\d+)\.\s*(.+)$/);
  const problemNumber = match ? Number.parseInt(match[1], 10) : null;
  const cleanTitle = match ? match[2].trim() : trimmed;

  const slug = cleanTitle
    ? cleanTitle
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, "")
        .trim()
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-")
    : null;

  return { problemNumber, cleanTitle, slug };
}

export function getLeetCodeUrl(slug: string | null): string | null {
  if (!slug) return null;
  return `https://leetcode.com/problems/${slug}/`;
}

/**
 * Parse a user-entered duration string into exact seconds.
 * Supports:
 *   "7"      -> 420 (7 mins)
 *   "12.5"   -> 750 (12.5 mins)
 *   "03:04"  -> 184 (3m 4s)
 *   "40:42"  -> 2442 (40m 42s)
 *   "1:05:30"-> 3930 (1h 5m 30s)
 */
export function parseDurationToSeconds(input: string): number | null {
  const value = input.trim();
  if (!value) return null;

  if (value.includes(":")) {
    const parts = value.split(":").map((p) => Number(p.trim()));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) {
      const [mins, secs] = parts;
      if (secs >= 60) return null;
      return Math.round(mins * 60 + secs);
    }
    if (parts.length === 3) {
      const [hrs, mins, secs] = parts;
      if (mins >= 60 || secs >= 60) return null;
      return Math.round(hrs * 3600 + mins * 60 + secs);
    }
    return null;
  }

  const mins = Number(value);
  if (!Number.isFinite(mins) || mins < 0) return null;
  return Math.round(mins * 60);
}

/** Exact decimal minutes rounded to 1 decimal place (matches Summary sheet). */
export function secondsToMinutes(seconds: number): number {
  return Math.round((seconds / 60) * 10) / 10;
}

/** Compact clock display: "03:04", "40:42", "60:00" or "7m" style option. */
export function formatDurationClock(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatDurationShort(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (secs === 0) return `${mins}m`;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatDisplayDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts.map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatShortDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts.map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** Convert an Excel serial date number to ISO YYYY-MM-DD */
export function excelSerialToIsoDate(serial: number): string {
  const utcDays = Math.floor(serial - 25569);
  const utcMs = utcDays * 86400 * 1000;
  const date = new Date(utcMs);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Convert an Excel Duration cell matching Mridul LC.xlsx's convention:
 *  - Plain number >= 5 -> minutes (e.g. 7, 18, 40, 60)
 *  - Fractional Excel time < 5 (e.g. 03:04 typed as hh:mm) -> hours*24 treated as minutes
 *  - String with ":" -> parsed as mm:ss (or hh:mm:ss)
 */
export function parseExcelDurationCell(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (raw % 1 !== 0 && raw < 5) {
      // Matches Summary sheet formula: IF((MOD(B,1)<>0)*(B<5), B*24, B)
      const mins = raw * 24;
      return Math.round(mins * 60);
    }
    return Math.round(raw * 60);
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    // Handle Excel formatted "40:42:00" representing 40m 42s
    const matchHhMmZero = trimmed.match(/^(\d+):(\d{2}):00$/);
    if (matchHhMmZero) {
      const m = Number.parseInt(matchHhMmZero[1], 10);
      const s = Number.parseInt(matchHhMmZero[2], 10);
      if (s < 60) return m * 60 + s;
    }
    const parsed = parseDurationToSeconds(trimmed);
    if (parsed !== null) return parsed;
  }
  return 0;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

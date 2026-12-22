import * as XLSX from "xlsx";
import {
  excelSerialToIsoDate,
  formatDurationClock,
  parseExcelDurationCell,
  secondsToMinutes,
} from "@/lib/duration";
import { Attempt, AttemptInput, ChartSettings, Difficulty } from "@/lib/types";
import { computeDifficultyStats } from "@/lib/stats";

function normalizeDifficulty(raw: unknown): Difficulty | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  if (v === "easy") return "Easy";
  if (v === "medium") return "Medium";
  if (v === "hard") return "Hard";
  return null;
}

function normalizeSolved(raw: unknown): boolean {
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "number") return raw !== 0;
  if (typeof raw === "string") {
    const v = raw.trim().toLowerCase();
    return v === "true" || v === "yes" || v === "1" || v === "solved";
  }
  return false;
}

function normalizeDate(raw: unknown): string | null {
  if (typeof raw === "number" && raw > 20000) {
    return excelSerialToIsoDate(raw);
  }
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, "0");
    const d = String(raw.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, "0");
      const d = String(parsed.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
  }
  return null;
}

/**
 * Parse an uploaded .xlsx / .xls / .csv workbook in Mridul LC.xlsx format.
 * Reads the "Attempts" sheet if present, otherwise the first sheet.
 */
export function parseSpreadsheetAttempts(buffer: ArrayBuffer): AttemptInput[] {
  const wb = XLSX.read(buffer, { type: "array" });
  const sheetName =
    wb.SheetNames.find((n) => n.toLowerCase() === "attempts") ?? wb.SheetNames[0];
  if (!sheetName) return [];
  const sheet = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
    raw: true,
  });

  const parsed: AttemptInput[] = [];
  for (const row of rows) {
    const keys = Object.keys(row);
    const findVal = (patterns: string[]): unknown => {
      const k = keys.find((key) =>
        patterns.some((p) => key.toLowerCase().includes(p))
      );
      return k ? row[k] : undefined;
    };

    const title = String(findVal(["title", "problem"]) ?? "").trim();
    if (!title) continue;

    const date = normalizeDate(findVal(["date"]));
    const difficulty = normalizeDifficulty(findVal(["difficulty"]));
    if (!date || !difficulty) continue;

    const durationSeconds = parseExcelDurationCell(
      findVal(["duration", "time", "mins"])
    );
    const remarks = String(findVal(["remarks", "notes", "note"]) ?? "").trim();
    const solved = normalizeSolved(findVal(["solved", "status"]));

    parsed.push({
      date,
      durationSeconds,
      difficulty,
      title,
      remarks,
      solved,
    });
  }

  return parsed;
}

/** Export attempts + summary stats to an .xlsx file matching the original structure */
export function exportAttemptsToExcel(
  attempts: Attempt[],
  settings: ChartSettings
): void {
  const attemptRows = attempts.map((a) => ({
    Date: a.date,
    "Duration (mm:ss)": formatDurationClock(a.durationSeconds),
    "Duration (mins)": secondsToMinutes(a.durationSeconds),
    Difficulty: a.difficulty,
    Title: a.title,
    Remarks: a.remarks,
    Solved: a.solved,
  }));

  const stats = computeDifficultyStats(attempts);
  const total = attempts.length;
  const solvedTotal = attempts.filter((a) => a.solved).length;
  const summaryRows = [
    {
      Breakdown: "Count",
      Easy: stats[0].count,
      Medium: stats[1].count,
      Hard: stats[2].count,
      Total: total,
    },
    {
      Breakdown: "Proportion (%)",
      Easy: `${stats[0].proportion}%`,
      Medium: `${stats[1].proportion}%`,
      Hard: `${stats[2].proportion}%`,
      Total: total > 0 ? "100%" : "0%",
    },
    {
      Breakdown: "Success rate (%)",
      Easy: `${stats[0].successRate}%`,
      Medium: `${stats[1].successRate}%`,
      Hard: `${stats[2].successRate}%`,
      Total: total > 0 ? `${Math.round((solvedTotal / total) * 100)}%` : "0%",
    },
    {
      Breakdown: "Goal (mins)",
      Easy: settings.easyGoalMins,
      Medium: settings.mediumGoalMins,
      Hard: settings.hardGoalMins,
      Total: `Cap: ${settings.yAxisCapMins}m`,
    },
  ];

  const wb = XLSX.utils.book_new();
  const attemptsSheet = XLSX.utils.json_to_sheet(attemptRows);
  attemptsSheet["!cols"] = [
    { wch: 13 },
    { wch: 15 },
    { wch: 15 },
    { wch: 11 },
    { wch: 52 },
    { wch: 48 },
    { wch: 9 },
  ];
  XLSX.utils.book_append_sheet(wb, attemptsSheet, "Attempts");

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  summarySheet["!cols"] = [
    { wch: 18 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, summarySheet, "Summary");

  XLSX.writeFile(wb, `lc-tracker-export-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

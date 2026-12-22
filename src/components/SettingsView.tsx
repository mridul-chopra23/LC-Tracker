"use client";

import { useEffect, useRef, useState } from "react";
import { Download, RotateCcw, Save, Upload } from "lucide-react";
import { Attempt, ChartSettings } from "@/lib/types";
import { exportAttemptsToExcel, parseSpreadsheetAttempts } from "@/lib/excel";

interface SettingsViewProps {
  settings: ChartSettings;
  attempts: Attempt[];
  onSaveSettings: (next: ChartSettings) => Promise<void>;
  onImportAttempts: (
    fileAttempts: ReturnType<typeof parseSpreadsheetAttempts>,
    mode: "append" | "replace"
  ) => Promise<void>;
  onResetSeed: () => Promise<void>;
}

export function SettingsView({
  settings,
  attempts,
  onSaveSettings,
  onImportAttempts,
  onResetSeed,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<ChartSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [importMode, setImportMode] = useState<"append" | "replace">("replace");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveSettings(draft);
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseSpreadsheetAttempts(buf);
      if (parsed.length === 0) {
        alert("No valid rows found in that file.");
        return;
      }
      await onImportAttempts(parsed, importMode);
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-[#232732] bg-[#14171f] p-6"
      >
        <h2 className="text-base font-semibold text-white">Chart Settings</h2>
        <p className="mt-1 text-xs text-[#7d8597]">
          Matches the goal target lines and Y-axis cap from your spreadsheet&apos;s Summary sheet.
        </p>

        <div className="mt-5 grid grid-cols-2 gap-4">
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#aeb5c5]">
              <span className="h-2 w-2 rounded-full bg-[#7dd8a3]" />
              Easy Goal (mins)
            </label>
            <input
              type="number"
              min={1}
              max={240}
              value={draft.easyGoalMins}
              onChange={(e) =>
                setDraft((d) => ({ ...d, easyGoalMins: Number(e.target.value) }))
              }
              className="w-full rounded-lg border border-[#2a2f3e] bg-[#0f1218] px-3 py-2 font-mono text-sm text-white outline-none focus:border-[#7dd8a3]/60"
            />
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#aeb5c5]">
              <span className="h-2 w-2 rounded-full bg-[#f2c46d]" />
              Medium Goal (mins)
            </label>
            <input
              type="number"
              min={1}
              max={240}
              value={draft.mediumGoalMins}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  mediumGoalMins: Number(e.target.value),
                }))
              }
              className="w-full rounded-lg border border-[#2a2f3e] bg-[#0f1218] px-3 py-2 font-mono text-sm text-white outline-none focus:border-[#f2c46d]/60"
            />
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#aeb5c5]">
              <span className="h-2 w-2 rounded-full bg-[#f27d87]" />
              Hard Goal (mins)
            </label>
            <input
              type="number"
              min={1}
              max={240}
              value={draft.hardGoalMins}
              onChange={(e) =>
                setDraft((d) => ({ ...d, hardGoalMins: Number(e.target.value) }))
              }
              className="w-full rounded-lg border border-[#2a2f3e] bg-[#0f1218] px-3 py-2 font-mono text-sm text-white outline-none focus:border-[#f27d87]/60"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#aeb5c5]">
              Y-Axis Cap (mins)
            </label>
            <input
              type="number"
              min={10}
              max={360}
              value={draft.yAxisCapMins}
              onChange={(e) =>
                setDraft((d) => ({ ...d, yAxisCapMins: Number(e.target.value) }))
              }
              className="w-full rounded-lg border border-[#2a2f3e] bg-[#0f1218] px-3 py-2 font-mono text-sm text-white outline-none focus:border-[#7dd8a3]/60"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#7dd8a3] px-4 py-2 text-xs font-semibold text-[#0d1117] transition hover:bg-[#95e2b5] disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? "Saving..." : "Save Settings"}
        </button>
      </form>

      <div className="space-y-4 rounded-2xl border border-[#232732] bg-[#14171f] p-6">
        <div>
          <h2 className="text-base font-semibold text-white">
            Spreadsheet Import & Export
          </h2>
          <p className="mt-1 text-xs text-[#7d8597]">
            Import your <code className="font-mono">.xlsx</code> / <code className="font-mono">.csv</code> file anytime or export a backup with Attempts + Summary sheets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <div className="flex rounded-lg border border-[#272c3a] bg-[#0f1218] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setImportMode("replace")}
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                importMode === "replace"
                  ? "bg-[#1f2431] text-white"
                  : "text-[#7d8597] hover:text-white"
              }`}
            >
              Replace all
            </button>
            <button
              type="button"
              onClick={() => setImportMode("append")}
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                importMode === "append"
                  ? "bg-[#1f2431] text-white"
                  : "text-[#7d8597] hover:text-white"
              }`}
            >
              Append rows
            </button>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-[#2c3140] bg-[#1b1f29] px-3.5 py-2 text-xs font-medium text-[#e6e8ee] transition hover:border-[#7dd8a3]/50 hover:text-white"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Excel
          </button>

          <button
            type="button"
            onClick={() => exportAttemptsToExcel(attempts, settings)}
            className="inline-flex items-center gap-2 rounded-lg border border-[#2c3140] bg-[#1b1f29] px-3.5 py-2 text-xs font-medium text-[#e6e8ee] transition hover:border-[#7dd8a3]/50 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            Export Excel
          </button>
        </div>

        <div className="border-t border-[#232732] pt-4">
          <p className="mb-3 text-xs text-[#7d8597]">
            Load the 19 sample attempts from{" "}
            <span className="text-[#c5cad6]">Mridul LC.xlsx</span> into{" "}
            <strong className="text-[#d8dce6]">your account only</strong>?
          </p>
          <button
            type="button"
            onClick={() => {
              if (
                window.confirm(
                  "Replace your account's attempts and goal settings with the sample Excel data? Other users are unaffected."
                )
              ) {
                void onResetSeed();
              }
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-[#f27d87]/35 bg-[#f27d87]/10 px-3.5 py-2 text-xs font-medium text-[#f27d87] transition hover:bg-[#f27d87]/20"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to Excel Seed Data
          </button>
        </div>
      </div>
    </div>
  );
}

# LC Tracker

A clean, dark-mode LeetCode practice tracker built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and **Recharts**, seeded directly from `Mridul LC.xlsx`.

## Features Included

- **Overview Dashboard**
  - KPI cards: Total Attempts, Success Rate, Practice Time, Active Streak
  - **Time by Difficulty** chart (scatter + optional trend lines) with editable horizontal goal lines (`Easy: 10m`, `Medium: 25m`, `Hard: 40m`) and Y-axis cap (`120m`). Filled dots = solved, hollow rings = unsolved.
  - **Difficulty Breakdown** donut chart with counts and proportions
  - **Breakdown Summary** table (`Count`, `Proportion`, `Success rate`, `Avg time`)
- **Attempts Log**
  - Seeded with all 19 attempts from `Mridul LC.xlsx`
  - Built-in **Stopwatch** inside the Log Attempt modal
  - Enter durations as `mm:ss` (e.g. `12:40`) or plain minutes (e.g. `18`, `60`)
  - Search, filter by difficulty/outcome, sort any column, quick-toggle solved status, edit/delete
  - Direct LeetCode links generated from problem titles
- **Spreadsheet Import / Export & Settings**
  - Import `.xlsx` / `.xls` / `.csv` files (matching `Mridul LC.xlsx`'s format) in replace or append mode
  - Export backups to `.xlsx` with `Attempts` and `Summary` sheets
  - Edit goal target lines & Y-axis cap (persisted on disk in `data/store.json`)
  - Reset back to the seeded Excel data anytime
- **Question Bank (Ready for Next Phase)**
  - Clean placeholder view + `/api/question-bank` scaffold ready for scheduled LeetCode GraphQL syncing

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Project Structure

- `src/data/seed.ts` — Exact 19 attempts & default chart settings from `Mridul LC.xlsx`
- `src/lib/types.ts` — Shared TypeScript models (`Attempt`, `ChartSettings`, `QuestionBankItem`)
- `src/lib/store.ts` — Server-side persistence layer (JSON file now; cleanly isolated to swap in SQLite/Prisma/Postgres later)
- `src/lib/duration.ts` — Duration (`mm:ss` / minutes / Excel time), date, and LeetCode slug helpers
- `src/lib/excel.ts` — `.xlsx` import/export matching the original spreadsheet format
- `src/lib/stats.ts` — Difficulty breakdown, success rate, average time, and streak calculations
- `src/app/api/*` — REST routes for attempts CRUD, settings, bulk import/reset, and question-bank placeholder

# LC Tracker

A clean, dark-mode LeetCode practice tracker built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and **Recharts**, seeded directly from `Mridul LC.xlsx`.

## Features Included

- **Overview Dashboard**
  - KPI cards: Total Attempts, Success Rate, Practice Time, Active Streak
  - **Time by Difficulty** chart (scatter + optional trend lines) with editable horizontal goal lines (`Easy: 10m`, `Medium: 25m`, `Hard: 40m`) and Y-axis cap (`120m`). Filled dots = solved, hollow rings = unsolved.
  - **Difficulty Breakdown** donut chart with counts and proportions
  - **Breakdown Summary** table (`Count`, `Proportion`, `Success rate`, `Avg time`)
  - **Rank**: points for each solve, climbing from Bronze to Conqueror (rules in `src/lib/rank.ts`)
- **Attempts Log**
  - Seeded with all 19 attempts from `Mridul LC.xlsx`
  - Built-in **Stopwatch** inside the Log Attempt modal
  - Enter durations as `mm:ss` (e.g. `12:40`) or plain minutes (e.g. `18`, `60`)
  - Search, filter by difficulty/outcome, sort any column, quick-toggle solved status, edit/delete
  - Direct LeetCode links generated from problem titles
- **Spreadsheet Import / Export & Settings**
  - Import `.xlsx` / `.xls` / `.csv` files (matching `Mridul LC.xlsx`'s format) in replace or append mode
  - Export backups to `.xlsx` with `Attempts` and `Summary` sheets
  - Edit goal target lines & Y-axis cap (saved per user)
  - Reset back to the seeded Excel data anytime
- **Question Bank (Ready for Next Phase)**
  - Clean placeholder view + `/api/question-bank` scaffold ready for scheduled LeetCode GraphQL syncing

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Deploying to Vercel

Vercel can't keep a database file on disk, so the live site stores its data in [Turso](https://turso.tech) (hosted SQLite).

1. Create a Turso database, then copy its URL and an auth token into `.env.local` as `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
2. Run `npm run db:push` once to copy `data/lc-tracker.db` into it. Do this before anyone signs in on the live site.
3. In Vercel, set `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `APP_URL` (the site's public address), then redeploy.
4. In Google Cloud Console, add `<APP_URL>/api/auth/google/callback` as an authorized redirect URI.

While the Turso variables are set in `.env.local`, `npm run dev` uses the live database too. Remove them to go back to the local file.

## Project Structure

- `src/data/seed.ts` — Exact 19 attempts & default chart settings from `Mridul LC.xlsx`
- `src/lib/types.ts` — Shared TypeScript models (`Attempt`, `ChartSettings`, `QuestionBankItem`)
- `src/lib/db.ts` — Database connection and schema (Turso, or a local SQLite file)
- `src/lib/store.ts` — Queries for attempts, settings and the question bank
- `src/lib/duration.ts` — Duration (`mm:ss` / minutes / Excel time), date, and LeetCode slug helpers
- `src/lib/excel.ts` — `.xlsx` import/export matching the original spreadsheet format
- `src/lib/stats.ts` — Difficulty breakdown, success rate, average time, and streak calculations
- `src/app/api/*` — REST routes for attempts CRUD, settings, bulk import/reset, and question-bank placeholder

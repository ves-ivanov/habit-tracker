# habit-tracker

Small offline habit tracker web app — Vite + TypeScript, no backend, no framework.

[![CI](https://github.com/ves-ivanov/habit-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/ves-ivanov/habit-tracker/actions/workflows/ci.yml)

## What it does

- Add, rename and delete habits, each with a weekly target (1–7 days per week).
- Check in (or undo a check-in) for today with one click.
- Per habit, see the current and longest streak, this week's progress against
  the target, and a 12-week heatmap of check-ins.

Everything runs in the browser; there is no account and no server.

## Where your data lives

> **Status:** the storage layer below is implemented and tested in
> `src/storage/`, but it is not wired into the UI yet — `src/main.ts` still
> keeps state in memory and there are no Export/Import buttons. Hooking it up
> is the remaining integration step.

- **localStorage** — state is saved automatically in the browser under the key
  `habit-tracker:state` (a versioned `{ version, data }` JSON envelope). It is
  per browser and per site, so clearing site data deletes it. If the saved
  data can't be read, it is moved to `habit-tracker:state:corrupt` instead of
  being silently discarded, and the app starts empty.
- **Export** — downloads all habits and check-ins as
  `habit-tracker-YYYY-MM-DD.json`. Use it for backups or to move to another
  browser/device.
- **Import** — loads a previously exported JSON file (max 5 MB). The file is
  validated (and upgraded from older schema versions) first; an invalid file is
  rejected and your current data is left untouched. A valid import replaces
  the current data.

## Getting started

Requires Node.js 22+.

```sh
npm install
npm run dev        # open the printed local URL
```

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Start the Vite dev server with hot reload |
| `npm run build` | Type-check and build the production bundle into `dist/` |
| `npm run preview` | Serve the built `dist/` locally |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm test` | Run unit tests once (Vitest) |
| `npm run test:watch` | Run Vitest in watch mode |

CI (`.github/workflows/ci.yml`) runs `npm ci`, typecheck, lint, tests and build
on every pull request and on pushes to `main`.

## Layout

- `src/core/` — pure TS habit logic (no DOM), unit-tested:
  - `dates.ts` — timezone-safe local `YYYY-MM-DD` date helpers
  - `habits.ts` — `AppState` types and pure add/edit/delete/check-in transitions
  - `stats.ts` — current/longest streak, weekly completion, 12-week heatmap (streak semantics documented at the top)
- `src/storage/` — persistence:
  - `schema.ts` — versioned, validated (de)serialization with migrations
  - `local.ts` — localStorage load/save
  - `file.ts` — JSON export/import
- `src/ui/` — vanilla DOM UI (`app.ts`), store and formatting helpers
- `src/main.ts` — entry point

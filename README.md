# habit-tracker

Small offline habit tracker web app — Vite + TypeScript, no backend, no framework.

## Development

```sh
npm install
npm run dev        # start dev server
npm test           # run unit tests (Vitest)
npm run typecheck  # tsc --noEmit
npm run lint       # eslint
npm run build      # production build to dist/
```

## Layout

- `src/core/` — pure TS habit logic (no DOM), unit-tested:
  - `dates.ts` — timezone-safe local `YYYY-MM-DD` date helpers
  - `habits.ts` — `AppState` types and pure add/edit/delete/check-in transitions
  - `stats.ts` — current/longest streak, weekly completion, 12-week heatmap (streak semantics documented at the top)
- `src/main.ts` — UI entry point

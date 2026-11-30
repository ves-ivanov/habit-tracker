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

- `src/core/` — pure TS habit logic (no DOM), unit-tested
- `src/main.ts` — UI entry point

# Architecture

| Component            | Choice and reason                                                                                                                   |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Web app              | Preact and TypeScript keep the UI small and typed.                                                                                  |
| Build                | Vite serves the dev app and produces static assets with a relative base for GitHub Pages.                                           |
| Score I/O and player | alphaTab handles import, engraving and synthesis. Its Vite plugin bundles the worker, worklet, notation font and SoundFont locally. |
| Package management   | pnpm workspaces share a pinned lockfile across the app and engine.                                                                  |
| Verification         | Vitest checks the framework-free engine. Playwright MCP drives the real file chooser, renderer and player.                          |

The browser reads a File into memory and passes bytes to alphaTab's ScoreLoader. The UI keeps the imported score and selected track index. The rules package clones the score before editing, and the compare player renders either model. The engine operates on alphaTab's score model so it can preserve metadata, voices, rhythm and playback semantics without round-tripping an intermediate format. If re-fingering needs an intermediate representation, use a passage-level graph and write positions back to the model only after validating the path.

| SPEC | Modules                                                                                          |
| ---- | ------------------------------------------------------------------------------------------------ |
| F1   | `apps/web/src/import-score.ts`, upload controls in `app.tsx`                                     |
| F2   | `app.tsx`, level dispatch in `packages/engine/src/index.ts`                                      |
| F3   | `packages/engine/src/index.ts`, `arrange.test.ts`, `fixtures/`                                   |
| F4   | `app.tsx`, `score-player.tsx`                                                                    |
| F5   | Planned browser download adapter. The local fixture generator exercises alphaTab's GP7 exporter. |
| F6   | `apps/web/vite.config.ts`, `.github/workflows/`, client-side file handling                       |

Runtime fetches should be limited to static assets from the app origin. Keep imports and arrangements ephemeral. Keep generated media and input binaries out of Git.

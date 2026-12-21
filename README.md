# Easy Arrange

Open a Guitar Pro or MusicXML tab and compare the original with an ornament-free practice version. File contents stay in browser memory. The first slice removes turns and mordents for beginner and intermediate, and gives you the unmodified score at the original level.

Try it at [rh00000.github.io/easy-arrange](https://rh00000.github.io/easy-arrange/).

## Run locally

Use Node.js 22.12+ and pnpm 9.15.0.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the URL printed by Vite. To try the original four-bar study, run `pnpm fixture:gp` and choose `.generated/ornament-study.gp` in the app.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Use `pnpm format` to format the project and `pnpm preview` to preview the build. The GitHub Pages workflow uses `apps/web/dist`. Enable GitHub Actions as the Pages source on a repository with Pages support.

See [SPEC.md](docs/SPEC.md) for acceptance criteria and [PLAN.md](docs/PLAN.md) for milestones.

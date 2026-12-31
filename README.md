# Easy Arrange

Open a Guitar Pro or MusicXML guitar tab, get a Beginner or Intermediate version that keeps the timing, and compare it with the original. You can change the playback speed, turn on a metronome with an optional count-in, loop bars, change the guitar tone and download the arrangement as a Guitar Pro 7 file. Files are read in your browser and never uploaded. The site counts visits with [GoatCounter](https://www.goatcounter.com/), without cookies.

Difficulty grades are estimates and haven't been checked by guitarists yet. Bars that are still too hard are flagged with the reasons.

Try it at [rh00000.github.io/easy-arrange](https://rh00000.github.io/easy-arrange/). There's a sample if you don't have a tab file. Send feedback through [this form](https://docs.google.com/forms/d/e/1FAIpQLSdFnGo6D4Qc6-cOrFdCpUZ5qzq98vmH24c064Y5DjxXhOSqWg/viewform), which needs no account, or [GitHub issues](https://github.com/RH00000/easy-arrange/issues/new).

## Run locally

Use Node.js 22.12+ and pnpm 9.15.0.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the URL printed by Vite. To try the original four-bar study, run `pnpm fixture:gp` and choose `.generated/fixtures/ornament-study.gp` in the app.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Use `pnpm format` to format the project and `pnpm preview` to preview the build. The GitHub Pages workflow uses `apps/web/dist`. Enable GitHub Actions as the Pages source on a repository with Pages support.

See [SPEC.md](docs/SPEC.md) for acceptance criteria.

## Licence

Easy Arrange is available under the [MIT licence](LICENSE), copyright Richard Huang. It uses [alphaTab](https://github.com/CoderLine/alphaTab) (MPL-2.0), and its bundled fonts and soundfont keep their own licences.

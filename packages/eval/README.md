# Evaluation

Measures whether the arranger's output suits each level and still sounds like the song. Three separate parts share only files.

| Part      | Folder    | Reads                                            | Writes                                                                       |
| --------- | --------- | ------------------------------------------------ | ---------------------------------------------------------------------------- |
| Corpus    | `corpus/` | the web                                          | `manifest.json` (committed), songs in `.generated/corpus/` (never committed) |
| Runner    | `src/`    | manifest, songs, arranger                        | `.generated/eval/runs/<run>/`                                                |
| Evaluator | `score/`  | manifest, songs, runner output, `docs/LEVELS.md` | `.generated/eval/reports/<run>.json`                                         |

`score/` must never import the arranger (`packages/engine`) or the app. Otherwise the arranger would be grading itself.

## Manifest

`corpus/manifest.json` is an array with one entry per song. All paths are relative to `.generated/corpus/`.

| Field                                             | Meaning                                                                                                                                                                                                   |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                              | Short unique slug, also the output folder name                                                                                                                                                            |
| `title`, `creator`                                | Song and composer or artist                                                                                                                                                                               |
| `kind`                                            | `real` (written by a person) or `synthetic`                                                                                                                                                               |
| `file`, `format`, `sha256`                        | Location, extension without the dot, hash of the bytes                                                                                                                                                    |
| `source`, `license`, `licenseStatus`, `retrieved` | URL, license or terms as stated, `clear` or `unclear`, date                                                                                                                                               |
| `tracks`                                          | Guitar parts to arrange, at most 3 with clearly different roles: `{ index, name, style, strings, tuning, capo }`. `index` is alphaTab's track index. `style` is `riff`, `chords`, `solo` or `fingerstyle` |
| `genre`, `bars`, `tempo`                          | Descriptive facts from the parsed score                                                                                                                                                                   |
| `features`                                        | Any of `alternate-tuning`, `capo`, `seven-string`, `odd-meter`, `tuplets`, `tempo-change`, `repeats`, `ties`, `grace-notes`, `multi-voice`, `empty-bars`, `pickup`                                        |
| `publishedGrade`                                  | Optional `{ system, grade, band, url }` with `band` one of `beginner`, `intermediate`, `advanced`                                                                                                         |
| `expect`                                          | `reject` for corrupt files that the app must refuse. Leave out otherwise                                                                                                                                  |
| `split`                                           | `dev` or `heldout`, assigned per song                                                                                                                                                                     |

## Run folder

`.generated/eval/runs/<run>/<variant>/<song id>/<track index>/` holds one part's output. `<variant>` is `default` (the switches as a user first finds them: off up to v1, on since) or `switches` (Thin out fast melody and Easier chords on, One strum per chord off).

- `beginner.gp`, `intermediate.gp`: the downloaded file a user would get, a single-track Guitar Pro 7 score. The track index in this file is 0.
- `meta.json`: `{ "levels": { "beginner": Level, "intermediate": Level } }` with `Level` being `{ "status": "ok" | "not-offered" | "error", "error"?: string, "ms": number, "flaggedBars": number[] }`. `flaggedBars` are the one-based bars the app warns are still too hard.

The app doesn't offer a target when it thinks the original is already easy enough. The player then plays the original, so score the original for that level. The advanced player always gets the original.

A run also has `run.json` (split, song list, arranger version, and `failures` for songs that hung or crashed). A file the app refuses to open gets `default/<song id>/import-error.json`.

`corpus/picks.json` is the hand-chosen list. `node packages/eval/corpus/build-manifest.mjs` checks each file and rebuilds the manifest from it.

## Rating by ear

`node packages/eval/rating/pick.ts <old run> <new run>` chooses 20 passages and writes `.generated/human-check/passages.json`. It needs both runs, and the new run's report. `node packages/eval/rating/serve.ts` then serves the blind rating page at http://127.0.0.1:4180. Ratings are saved to `.generated/human-check/ratings.json` as they are made. `a` in `passages.json` says which version was shown as A.

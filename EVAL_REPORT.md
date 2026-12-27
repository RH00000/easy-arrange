# Arrangement evaluation report

Measured on 26 December 2026, before branch `eval` was merged. Old means `main` before the merge, new means `eval` with default settings. Scores run from 0 to 100, and real songs and synthetic tests are kept apart.

## Result

Arrangements now fit their level much better, and most of the song is kept. The held-out songs, which were never used to improve the arranger, improved about as much as the dev songs.

| Real songs             | Old total | New total | Old level fit | New level fit | Old faithfulness | New faithfulness |
| ---------------------- | --------: | --------: | ------------: | ------------: | ---------------: | ---------------: |
| Dev, Beginner          |      41.5 |      57.0 |          29.7 |          45.1 |             99.5 |             93.3 |
| Dev, Intermediate      |      64.3 |      74.9 |          54.1 |          65.1 |             99.9 |             97.2 |
| Held-out, Beginner     |      41.3 |      54.4 |          31.2 |          44.5 |             99.7 |             93.3 |
| Held-out, Intermediate |      64.4 |      75.1 |          51.7 |          65.0 |            100.0 |             97.2 |

The new version is easier to play but not finished. By the evaluator's measure, most whole songs are still too hard for their level:

| Songs that fully fit their level |   Old |   New |
| -------------------------------- | ----: | ----: |
| Dev, Beginner                    |  2.5% |  4.4% |
| Dev, Intermediate                | 17.9% | 16.7% |
| Held-out, Beginner               |  3.6% |  1.8% |
| Held-out, Intermediate           | 11.5% | 16.1% |

Within dev songs, bars that are clearly too hard fell from 7,837 to 5,746 of 14,099 at Beginner, and from 4,356 to 2,559 at Intermediate.

Total is a mix of level fit and faithfulness that drops sharply when either is poor. [docs/EVALUATOR.md](docs/EVALUATOR.md) explains it, and [docs/LEVELS.md](docs/LEVELS.md) has the limits.

## By style

A song can have parts in more than one style.

### Dev, 132 real songs

| Level        | Style       | Songs | Old total | New total | New level fit | New faithfulness |
| ------------ | ----------- | ----: | --------: | --------: | ------------: | ---------------: |
| Beginner     | chords      |    36 |      42.8 |      56.4 |          44.4 |             94.6 |
| Beginner     | fingerstyle |    62 |      48.3 |      61.7 |          50.3 |             94.3 |
| Beginner     | riff        |    37 |      38.6 |      59.4 |          46.6 |             93.7 |
| Beginner     | solo        |    34 |      33.1 |      48.6 |          34.9 |             92.3 |
| Intermediate | chords      |    36 |      70.4 |      73.1 |          61.5 |             98.1 |
| Intermediate | fingerstyle |    62 |      72.6 |      81.7 |          73.9 |             98.5 |
| Intermediate | riff        |    37 |      56.9 |      74.6 |          64.6 |             96.0 |
| Intermediate | solo        |    34 |      53.9 |      66.0 |          54.2 |             95.6 |

### Held-out, 55 real songs

| Level        | Style       | Songs | Old total | New total | New level fit | New faithfulness |
| ------------ | ----------- | ----: | --------: | --------: | ------------: | ---------------: |
| Beginner     | chords      |    13 |      40.6 |      53.0 |          40.3 |             93.7 |
| Beginner     | fingerstyle |    26 |      37.3 |      50.6 |          41.4 |             94.1 |
| Beginner     | riff        |    17 |      53.3 |      65.1 |          53.4 |             94.6 |
| Beginner     | solo        |    11 |      35.3 |      47.4 |          40.7 |             89.8 |
| Intermediate | chords      |    13 |      65.3 |      71.4 |          59.2 |             97.6 |
| Intermediate | fingerstyle |    26 |      65.2 |      78.2 |          67.9 |             98.2 |
| Intermediate | riff        |    17 |      72.5 |      76.1 |          67.2 |             98.2 |
| Intermediate | solo        |    11 |      50.8 |      68.5 |          58.8 |             93.3 |

### Synthetic tests

These are generated or hand-made scores. The held-out groups are too small to read much into.

| Set      | Level        | Songs | Old total | New total |
| -------- | ------------ | ----: | --------: | --------: |
| Dev      | Beginner     |    15 |      72.0 |      77.9 |
| Dev      | Intermediate |    15 |      75.6 |      81.9 |
| Held-out | Beginner     |     7 |      67.0 |      75.0 |
| Held-out | Intermediate |     7 |      72.7 |      87.5 |

## Better or worse, part by part

| Real parts at each level | Up by more than 1 | Down by more than 1 | Little change |
| ------------------------ | ----------------: | ------------------: | ------------: |
| Dev, 338                 |               210 |                  19 |           109 |
| Held-out, 134            |                92 |                   7 |            35 |

The five biggest drops on dev:

- Wind in the Willows, Intermediate, -21.7. Some bars ended up with full barre chords.
- EGSet12 piece 1, Beginner, -18.7. Full F shapes became open E shapes with a capo. The evaluator counts six plucked notes as harder, but a beginner may find it easier. It is on the rating page.
- The Cure, solo, Beginner, -10.9. It loses its capo and sits at frets 11 and 12.
- Solo in G, Intermediate, -9.5. The held-chord fix below brings it back up by 12.7.
- Carulli op. 241 no. 18, Intermediate, -9.5.

## What changed in the arranger

| Change                                                                                         | Beginner | Intermediate |
| ---------------------------------------------------------------------------------------------- | -------: | -----------: |
| Both simplify switches start on, with safer and more musical chord swaps (approved by Richard) |     +7.8 |         +1.6 |
| Fast notes are thinned by speed at the song's tempo and by how much each note matters          |     +3.4 |         +5.5 |
| Fingering is chosen for the whole part, so the hand moves less and ringing notes keep ringing  |     +2.4 |         +2.4 |
| Inner notes are left out of fingerstyle chords that are too hard to hold                       |     +1.4 |         +0.3 |

The steps are changes in dev total, measured before the last evaluator fix below, so they don't add up exactly to the table above. MusicXML timing and a crash in the switches were fixed too. With both switches off, the old behavior stays except for the new fingering and those fixes.

Three more ideas were built and left out because they gained too little or hurt the music: steadier beginner strumming, extra time around hand jumps, and slower chord changes. The stopping rule was three merged fixes in a row with no meaningful gain. These three were never merged, so this follows the purpose of the rule and not its exact wording.

## Hard failures

A hard failure is something nobody can play, or a broken file.

- **Dev, default settings:** none. The old version had 7.
- **Held-out, default settings:** two parts in the final run. Both were fixed afterwards.
  - Every Breath You Take, Beginner, bars 43, 47 and 51 needed five fingers. This was new. Easier chords struck a held chord again under a new tune note, in a different grip.
  - Sor op. 60 no. 6, Beginner, bars 10, 19 and 28. A split bar came out four times too long in the download. The live app still does this. Guitar Pro 7 files can only mark the first bar as short, so later short bars now get a meter of their real length.

They were looked at only after the final held-out run, so the held-out scores in this report are from before the fixes and weren't measured again. After the fixes those two parts score 82 and 86 instead of 0.

The held-chord fix also helps dev songs: chords that lost all their ties went from 129 to 1, and dev totals moved from 57.0 to 57.1 at Beginner and 74.9 to 75.0 at Intermediate. The other tables show the scores before it.

## The 10 worst dev cases

| Case                   | Level        |  Old |  New | Why                                                                                  |
| ---------------------- | ------------ | ---: | ---: | ------------------------------------------------------------------------------------ |
| Brouwer, Estudio 6     | Intermediate | 19.3 | 19.3 | The app grades it Intermediate and offers nothing. Eight notes a second in this file |
| Carcassi op. 60 no. 7  | Intermediate | 19.3 | 19.3 | Same                                                                                 |
| EGSet12 piece 1        | Beginner     | 40.5 | 21.8 | Six notes at once. Possibly a scoring error, see above                               |
| Tears                  | Beginner     | 11.7 | 22.2 | Chords change too often                                                              |
| Venture, lead          | Intermediate |  4.5 | 22.9 | Constant string skips                                                                |
| Playing God            | Beginner     |  8.7 | 23.1 | High on the neck, harmonics, many hand shifts                                        |
| Dawn of Infinity, lead | Beginner     |  6.0 | 23.4 | High on the neck and fast hand jumps                                                 |
| Epic                   | Beginner     | 22.3 | 26.4 | Fast riff with string skips                                                          |
| Get Lucky              | Intermediate | 28.8 | 28.8 | Not offered. Constant sixteenth strums                                               |
| Cliffs of Dover        | Beginner     | 10.0 | 29.4 | High on the neck. Faithfulness is only 79                                            |

## What the evaluator can't judge

- **Feel, tone and groove.** It counts notes, chords and rhythm. It doesn't know if a thinned riff still feels good.
- **Ringing notes.** It ignores whether a note rings on or is cut off.
- **Exact difficulty.** Many limits in LEVELS.md are my judgment, not published numbers. On short graded pieces it picks the right level for 18 of 25, and for 5 of 11 held-out ones, though never more than one level off. It is weakest between Intermediate and Advanced: all five held-out Intermediate pieces came out as Advanced. The held-out figure is from before the second bug fix below.
- **Hand jumps.** It times them from one note's start to the next, which is more lenient than LEVELS.md.
- **What is worth keeping.** It scores 98.7% of deliberately bad arrangements clearly lower, but misses a few, such as 8 of 97 with the bass removed.
- **The songs.** Some styles have few songs, about 32 files may have automatically written frets, and `sor-op6-11` is scored against rounded timing.

The evaluator had two bugs, found by the agents improving the arranger and confirmed with examples: repeated wide grips counted as new chords, and single notes counted as chord changes. Both were fixed, no limits were changed, and old and new were rescored each time. No arranger rule was written after the second fix and before the held-out run. Afterwards the bar check was changed once more: a short bar may get a meter that fits its real length. That doesn't change any dev score.

Held-out songs weren't fully unseen. An early check of the evaluator printed how it graded 11 published pieces, some of them held-out. No held-out arrangement was scored before the final run.

## What to do next

1. **Rate the 20 passages.** Nobody has listened to the new arrangements yet. Run `node packages/eval/rating/serve.ts` and open http://127.0.0.1:4180.
2. **Release the split-bar fix.** Users of the live app can already get downloads with bars that are too long.
3. **Decide whether to offer Intermediate for more songs.** The app grades 76 of 169 real dev parts as Intermediate already, so it offers no simplification there, although the evaluator finds many of them too hard.
4. **Decide whether a beginner's tune may move down an octave.** Playing high on the neck is the most common cause left at Beginner.
5. **Replace the held-out songs** before the next round, since these have now been looked at.

## Running it again

`pnpm eval` runs the current arranger on every dev song, scores it and compares it with the old version in about a minute. `pnpm eval:quick` uses 24 songs. The songs are local only. [packages/eval/README.md](packages/eval/README.md) covers the rest.

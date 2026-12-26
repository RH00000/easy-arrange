# Evaluator

Scores what a player would get from the arranger against the original song. It lives in `packages/eval/score/`, reads only files, and never imports the arranger. A test enforces that. Limits come from [LEVELS.md](LEVELS.md).

```
node packages/eval/score/score.ts <run> [--variant default|switches]
node packages/eval/score/compare.ts <runA> <runB>
node packages/eval/score/show.ts <run> <songId> <track> <level> [--bars 5-12] [--variant switches]
node packages/eval/score/validate.ts [--run baseline] [--heldout]
```

Held-out runs report averages only. Per-case results go to `<run>.heldout-details.json`, and `show.ts` refuses held-out songs.

## What it measures

**Hard failures** set the total to 0: a refused good file, crash, arranger error, file that won't reopen, changed bar count, meter, bar length or tempo, over- or underfull bar, impossible string or fret, or an unplayable grip, leap or speed. A bar that is shorter than its own meter may get a new meter if it lasts exactly as long. A problem already at the same place in the original is counted apart as `inherited` and doesn't zero the case. A case without output counts as 0 in every component, so component averages drop with crashes.

**Difficulty** is on the scale of published grades: up to 3 beginner, up to 5 intermediate, then advanced. Every measurement (notes per second, shifts, stretch, barres, chord changes and so on) is interpolated between the limits in LEVELS.md. A bar's grade is its worst measurement plus 0.25 for each other one within a grade of it, at most 1 in total. A song's grade mixes its median bar and its 95th percentile bar. The hardest bar is always reported with its reason.

**Faithfulness** compares each bar with the original:

- Melody: the top line, or the root of power-chord riffs. In fingerstyle, notes under a ringing higher note don't count. Beats, long notes, peaks and phrase edges weigh most. An octave move keeps 85%, a moved onset 60%.
- Bass: the lowest notes at chord changes, or the low line in fingerstyle.
- Harmony: root, third and seventh matter, the fifth hardly does, doublings don't.
- Rhythm: beats and changes weigh double, repeated strums half. Added onsets cost.
- Wrong notes: pitch classes the original doesn't have around that moment.
- Hook: the opening two bars and the most repeated one- or two-bar figure. It is 20% of the result.

When the original is faster than the level allows, notes outside the skeleton weigh a quarter.

**Level fit** gives a bar 1 up to half a grade above the level's top, and half as much for each grade beyond that. It mixes the average bar (50%), the 95th percentile (30%) and the hardest bar (20%). It also drops when a hard song becomes far too easy for the level, when bars that already fit are changed, and when the result is harder than the original.

**Total** = 100 × harmonic mean of faithfulness² and level fit. Neither can make up for the other. Faithfulness is squared because a song with half its notes gone is much less than half a song. This was decided after the unsquared version let randomly thinned dev arrangements score too well.

Averages run over a song's tracks first, then over songs. Real and synthetic songs are never mixed.

## Frozen parameters

- Extra per further limit 0.25, band edges 3.5 and 5.5: as first set.
- 95th percentile weight 0.3: chosen by a grid search on the dev graded pieces (first guess 0.6).
- Relaxed after looking at dev disagreements: three fingerstyle limits (notes plucked together, fretted bass under melody, hand position) by about a grade, because LEVELS.md takes them from sight-reading tables. Held notes can't count as more than a 100 mm stretch, because players let go early.

## Validation, 2026-12-26

Measured with `validate.ts --run baseline --heldout`. The dev numbers were measured again after the fix that stopped counting single notes as chord changes. The held-out row is from before it.

| Published grades        | Pieces | Spearman | Right band | Within one band |
| ----------------------- | ------ | -------- | ---------- | --------------- |
| Dev, classical          | 25     | 0.71     | 18         | 25              |
| Held-out, classical     | 11     | 0.42     | 5          | 11              |
| Full rock songs, in dev | 2      | –        | 2          | 2               |

**The held-out result is weak, and it isn't fully blind.** All five held-out intermediate pieces come out advanced. An early `validate.ts` also printed the held-out pieces before the parameters were frozen. The changes were argued from dev pieces, but a clean test needs newly graded pieces. The two rock songs are graded in Trinity's simplified arrangement, not the full tab, so they were left out of the calibration.

Disagreements, published to measured:

- Dev: Brouwer 1 (RCM 3 → 4.6), Brouwer 2 (RCM 3 → 4.3), Brouwer 6 (RCM 6 → 9.1), Brouwer 11 (RCM 6 → 5.8), Carcassi op. 60 no. 7 (RCM 5 → 8.8), Sor op. 35 no. 22 (RCM 6 → 2.7), Sor op. 6 no. 11 (RCM 8 → 4.6).
- Held-out: Spanish Romance (RCM 5 → 7.2), Un día de noviembre (RCM 7 → 5.0), Brouwer 3 (RCM 5 → 7.2), Brouwer 7 (RCM 6 → 7.9), Carcassi op. 60 no. 10 (RCM 5 → 6.2), Adelita (RCM 6 → 5.6).

The largest misses are fast picking patterns. Brouwer 6 and Carcassi 60/7 run at 120 and 115 BPM in these files, so they really are about 8 notes a second there. Some files probably kept their editor's default tempo. The parameters weren't changed for this.

The grades separate beginner from advanced pieces. They don't reliably separate intermediate from advanced ones.

Damaged versions must lose at least 5 points in the total and in the damaged element. The starting point is the better of original and arrangement, if it scores at least 50.

| Damage                           | Passed  | Mean total | Mean damaged element |
| -------------------------------- | ------- | ---------- | -------------------- |
| random fingering                 | 206/207 | 76 → 6     | 65 → 6               |
| everything on one string         | 201/207 | 76 → 12    | 65 → 10              |
| half the notes gone              | 198/208 | 76 → 43    | 100 → 60             |
| 80% of the notes gone            | 208/208 | 76 → 13    | 100 → 27             |
| transposed by a semitone         | 208/208 | 76 → 0     | 100 → 3              |
| rhythm scrambled                 | 208/208 | 76 → 14    | 100 → 32             |
| only the first bar kept          | 208/208 | 76 → 2     | 100 → 7              |
| all rests                        | 208/208 | 76 → 0     | 100 → 0              |
| bar deleted                      | 208/208 | 76 → 0     | 100 → 22             |
| one open string throughout       | 208/208 | 76 → 10    | 100 → 20             |
| melody removed                   | 84/84   | 80 → 19    | 100 → 12             |
| bass removed                     | 89/97   | 79 → 43    | 100 → 21             |
| hard original returned unchanged | 15/20   | 60 → 43    | 45 → 28              |

Overall 2249 of 2279 pass (98.7%). 160 cases had no starting point that good.

Changes that keep the music may cost only a little faithfulness. They were applied to dev originals.

| Change                            | Passed  | Allowed loss | Mean faithfulness |
| --------------------------------- | ------- | ------------ | ----------------- |
| repeated strums halved            | 54/55   | 15           | 96.6              |
| tuned down, same sounding pitch   | 184/184 | 1            | 100.0             |
| same pitches in a lower position  | 127/127 | 1            | 100.0             |
| octave doublings dropped          | 52/52   | 5            | 100.0             |
| bends replaced by the target note | 11/11   | 3            | 99.7              |
| barre chords in open voicing      | 5/5     | 12           | 99.1              |

Exercises written easy to hard come out in order and in the right level in all four styles.

Why the remaining trials fail:

- Half gone, bass removed: often the starting point was still too hard, so deleting notes also made it more playable. Parts that repeat one note lose little from deletion.
- One string: the part was on one string already, or got easier that way.
- Hard original unchanged: the arrangement used as the starting point was hardly easier than the original. In all four, its level fit is only 5 points or less better.

## What it can't judge

- Tone, feel, fatigue, hand size, or whether a passage is fun.
- Whether a fingering is the one a teacher would choose. It judges the frets in the file, and some MusicXML files have frets assigned by software.
- A wrong tempo in the source, which shifts the grade.
- A fingerstyle melody in an inner voice or the bass, and a tune that moves between tracks.
- Fast picking patterns read as too hard, so intermediate fingerstyle may be judged too strictly. Trust the change between two runs more than the band.
- Rock and pop bands rest on LEVELS.md and the exercises, since only two such songs have a published grade.
- Meter, swing and the number of different chords in a section aren't part of the grade.

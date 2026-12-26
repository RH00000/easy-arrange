# Guitar difficulty levels

Limits for an evaluator that is independent of the arranger. Sources accessed 2026-12-26.

**Tags.** `[S#]` = the source states it, or the number is arithmetic on what it states (shown in section 3). `[S#→J]` = the source gives a fact or a direction and the number is my judgment. `[J]` = judgment only. A limit without a plain `[S#]` is not sourced. Page numbers are PDF pages.

**Independence.** No limit was derived from a piece in `packages/eval/corpus/graded-pieces.json`. Limits come from technical tests, parameter tables, chord lists and papers. Section 1 uses 12 of those pieces only to compare two exam boards.

## 1. Level mapping

| Level        | ABRSM, Trinity, LCM/RGT, Rockschool | RCM           | Basis                                                 |
| ------------ | ----------------------------------- | ------------- | ----------------------------------------------------- |
| Beginner     | Debut/Initial/Step to Grade 3       | Preparatory–3 | Grades 1–3 = RQF Level 1, labelled Foundation [S3 p8] |
| Intermediate | Grades 4–5                          | 4–6           | RQF Level 2, labelled Intermediate [S3 p8]            |
| Advanced     | Grades 6–8                          | 7–10          | RQF Level 3, labelled Advanced [S3 p8]                |

- The three RQF tiers are sourced. Calling them the app's three levels is [J]. The RCM column is [J].
- **Board check.** I compared 12 pieces found in both the RCM and ABRSM lists [S1, S2]. The overlap is not exhaustive. RCM minus ABRSM is −1 to +2 grades. Three of the twelve land in different bands. Treat a published grade as ±1 grade, and do not count a one-band miss near an edge as an evaluator error without looking.
- JustinGuitar and Berklee are not mapped. JustinGuitar blocks automated reading. The Berklee handbook has no grade scale.

**Two numbers per limit.** `comfortable` is the middle of the band: aim here. `max` is the top of the band: a bar above it does not fit the level. A true first-year player belongs at the comfortable column. Splitting the band this way is [J].

## 2. How to measure

| Metric             | Definition                                                                                                                                          |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Onset              | All notes struck within 30 ms count once [J]. Tied continuations and let-ring do not count                                                          |
| Seconds            | Always from the tempo map, never from note values. Expand repeats once                                                                              |
| `rate_change`      | Onsets/s where pitch, string or chord differs from the previous onset. Hard on the left hand                                                        |
| `rate_repeat`      | Onsets/s for repeats of the same note or chord, including strums. Much easier                                                                       |
| Sustained          | Highest rate over any window of one bar or 2 s, whichever is longer [J]                                                                             |
| Burst              | `4 / (t5 − t1)` over any 5 consecutive onsets [J]                                                                                                   |
| Hand position      | Lowest fretted fret, or the fret under finger 1 if fingering is given                                                                               |
| Shift              | Hand position moves ≥ 2 frets and the new note is outside the old 4-fret box. Open strings cause no shift [J]                                       |
| Shift time         | End of the last fretted note before the move to the onset after it. Open strings in between add time. Shifts during open notes are easier [S11 p10] |
| Span (mm)          | Distance between lowest and highest fretted fret held together, by the formula in section 4                                                         |
| Skip               | Consecutive picked single notes at least 2 strings apart                                                                                            |
| Chord change       | A new fretted shape. Same shape slid along the neck is a slide-change, scored separately                                                            |
| Seconds per change | Onset of the old chord to onset of the new chord                                                                                                    |

A slur, tap or slide does not need a pick stroke. Count it in `rate_change`, and also in the technique checks.

## 3. Published speeds, converted to notes per second

`nps = beats per minute × notes per beat / 60`. These are speeds for prepared, memorised, one-position patterns.

### 3a. Scales: every note changes

| Grade      | ABRSM [S1 p12] | LCM electric [S6 p12–22] | LCM acoustic [S7 p13–20] | Rockschool 2012 [S8 p10–25] | Median used here |
| ---------- | -------------- | ------------------------ | ------------------------ | --------------------------- | ---------------- |
| Debut/Step | –              | 1.3–1.9                  | –                        | –                           | 1.5              |
| 1          | 1.6            | 1.7–2.0                  | 1.8                      | –                           | 1.8              |
| 2          | 1.9            | 2.1–2.4                  | 2.0                      | –                           | 2.0              |
| 3          | 2.2            | 2.7–2.9                  | 2.7                      | 3.0                         | 2.8              |
| 4          | 2.7            | 3.3                      | 3.3                      | 2.7                         | 3.0              |
| 5          | 3.2            | 4.0                      | 3.9                      | 2.7                         | 3.5              |
| 6          | 3.7            | 4.8                      | 4.4                      | 3.3                         | 4.1              |
| 7          | 4.2            | 5.1                      | 4.8                      | –                           | 4.8              |
| 8          | 4.8            | 5.3                      | 5.3                      | 3.3                         | 5.1              |

Medians use the top of any range. Interpolate this column to turn `rate_change` into a grade estimate. Rockschool stops raising speed after Grade 3 and adds harder shapes instead.

### 3b. RCM, whose top levels are much faster [S2]

| RCM level  | Scale, fastest | Same note ×4 | Right-hand arpeggio pattern | Slurred scale | 3rds/6ths |
| ---------- | -------------- | ------------ | --------------------------- | ------------- | --------- |
| 1 (p16)    | 1.7            | 2.9          | 3.6                         | –             | –         |
| 2 (p21)    | 2.0            | 3.2          | 3.8–4.4                     | –             | –         |
| 3 (p26)    | 2.3            | 3.6          | 4.0–4.6                     | –             | –         |
| 4 (p31)    | 3.5            | 4.0          | 4.2–4.8                     | 1.9           | –         |
| 5 (p36)    | 4.6            | 4.4          | 5.1                         | 2.0           | –         |
| 6 (p42)    | 5.1            | 5.9          | 5.6–5.9                     | 2.8           | 2.3       |
| 7 (p49)    | 5.6            | 6.4          | 6.0–6.4                     | 4.0           | 2.7       |
| 8 (p55–56) | 6.4            | 7.2          | 6.6–7.2                     | 5.0           | 2.9       |
| 9 (p61–62) | 7.2            | 7.7          | 7.2                         | 6.3           | 3.2       |
| 10 (p68)   | 7.7            | 8.0          | 6.9–7.7                     | 7.2           | 3.5       |

Arpeggio note values are printed only for triplets and sextuplets. For four-finger patterns I assumed four notes per beat. Levels 7–10 list some patterns I left out.

### 3c. ABRSM broken chords, ringing [S1 p12]

Grade 3: 2.7. Grade 4: 3.0. Grade 5: 3.3. Grade 6: 3.6. Grade 7: 4.0. Grade 8: 4.4.

### 3d. Strums and repeats in songs [S5 p37–38, derived]

Trinity Rock & Pop lists quavers with tempos to 130 bpm at Initial and to 160 bpm at Grades 1–2. Quavers at those tops are 4.3/s and 5.3/s. The syllabus does not say both occur together, so this is an upper reading.

## 4. Left-hand geometry

`mm(a,b) = L × (2^(−a/12) − 2^(−b/12))`, scale length `L` = 648 mm unless known. The spacing rule is standard: divide the remaining length by 17.817 per fret [S14]. Subtract the capo fret from `L` first, or count frets from the nut.

| Lowest fret | +1  | +2  | +3  | +4  | +5  | +6  |
| ----------- | --- | --- | --- | --- | --- | --- |
| 1           | 34  | 67  | 97  | 126 | 153 | 179 |
| 3           | 31  | 59  | 87  | 112 | 137 | 160 |
| 5           | 27  | 53  | 77  | 100 | 122 | 142 |
| 7           | 24  | 47  | 69  | 89  | 108 | 127 |
| 12          | 18  | 35  | 52  | 67  | 81  | 95  |

The same shape is 26% wider at fret 1 than at fret 5, so limits are in mm. No opened source gives mm limits per level.

| Span                                | Beginner comfortable / max | Intermediate comfortable / max | Advanced comfortable / max | Tag |
| ----------------------------------- | -------------------------- | ------------------------------ | -------------------------- | --- |
| Held together                       | 60 / 70                    | 80 / 100                       | 100 / 130                  | [J] |
| Reached one after another, no shift | 70 / 100                   | 100 / 126                      | 126 / 155                  | [J] |

- Anchors [J]: an F-shape barre at fret 1 is 67 mm. One finger per fret from fret 1 is 97 mm. Frets 1–5 are 126 mm.
- A wider form is harder because the fingers lose pressure [S10 p4]. Teachers rate both cramped and wide spreads as hard [S9 p2]. Flag cramped shapes too: 3 or more fingers on one fret, without a barre, above fret 9 [J].
- Two adjacent fingers (1–2, 2–3, 3–4) held more than 65 mm apart: advanced only [J].

## 5. What boards introduce, by grade

"Sight" = sight-reading table. Sight-reading sits below the exam's own pieces, about two grades below at Trinity [S4 p78]. Pieces may use an item earlier.

| Item                                  | Evidence                                                                                                                             | Level it enters                               |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| Open chords                           | LCM electric Step: C D E G Am Dm Em A7 B7 E7 [S6 p12]                                                                                | Beginner                                      |
| Power chords                          | Two notes at Initial, three at Grade 3 [S5 p37, p39]. Two at Grade 1, three at Grade 2 [S8 p6, p8]                                   | Beginner                                      |
| Partial barre                         | Grade 2 [S6 p14]. Grade 3 [S5 p39]. Sight Grade 6 [S1 p13, S4 p79, S12 p35]                                                          | Late beginner on steel, advanced in classical |
| Full barre                            | Grade 3 [S6 p15, S8 p10]. Occasional at 3, regular at 4 [S5 p39]. Grade 5 [S7 p17]. Sight Grade 7–8 [S12 p35, S1 p13, S4 p79]        | Intermediate                                  |
| 7th chords in any key                 | Grade 4 [S6 p16]. Grade 6 [S7 p18]                                                                                                   | Intermediate                                  |
| 9ths, dim7, aug                       | Grade 6 [S6 p18]                                                                                                                     | Advanced                                      |
| Altered and slash chords              | Grade 7 [S6 p20]                                                                                                                     | Advanced                                      |
| Slides, palm mute, right-hand damping | Grade 2 [S5 p38]                                                                                                                     | Beginner                                      |
| Hammer-on, pull-off                   | Occasional at Grade 2 [S5 p38]. Sight Grade 3 [S1 p13], Grade 5 [S4 p79, S12 p35]                                                    | Late beginner                                 |
| Bends to a tone, vibrato              | Grade 3 [S5 p39]. Playback test Grade 5 [S5 p61]                                                                                     | Late beginner to intermediate                 |
| Unison bends, hybrid picking          | Grade 5 [S13]                                                                                                                        | Intermediate                                  |
| Tremolo picking                       | Mandolin style at 5 [S5 p40]. Grade 7 [S13]                                                                                          | Late intermediate                             |
| Natural harmonics                     | Playback Grade 6 [S5 p61]. Sight Grade 7 [S1 p13], Grade 8 [S4 p79]                                                                  | Advanced                                      |
| Pinch harmonics                       | Grade 6 [S5 p40]. Grade 7 [S8 p22]                                                                                                   | Advanced                                      |
| Tapping                               | Grade 6 option [S6 p19, S8 p19]. Grade 8 [S13]                                                                                       | Advanced                                      |
| Sweep picking                         | Not named in any opened syllabus                                                                                                     | Advanced [J]                                  |
| Position                              | 1st at Grade 1, 2nd at 3, 5th at 5, above 5th at 6 [S1 p13]. Playback: 1st, 2nd at 3, 5th at 5, 7th at 6, full neck at 7 [S5 p60–61] | –                                             |
| Shifts                                | Enough time to move at Grade 1. Faster shifts from 4. Fast shifts at 5 [S5 p38–40]                                                   | –                                             |

## 6. Riffs

Single notes, double stops and power chords in a repeating figure, usually with a pick.

| Limit                             | Beginner comfortable / max | Intermediate comfortable / max | Advanced comfortable / max | Tag                                                                 |
| --------------------------------- | -------------------------- | ------------------------------ | -------------------------- | ------------------------------------------------------------------- |
| `rate_change` sustained, /s       | 2.0 / 3.0                  | 3.3 / 4.0                      | 4.8 / 5.3                  | Max: [S8 p10] G3, [S6 p17] G5, [S6 p22] G8. Comfortable: G2, G4, G6 |
| `rate_change` burst, /s           | 3.0 / 4.0                  | 4.5 / 5.5                      | 6.4 / 8.0                  | [S2→J]                                                              |
| `rate_repeat` sustained, /s       | 4.3 / 5.3                  | 5.5 / 7.0                      | 8.0 / 10                   | Beginner [S5 p37–38, derived]. Rest [J]                             |
| Shifts per second                 | 0.15 / 0.3                 | 0.4 / 0.7                      | 1.0 / 1.5                  | [S5→J]                                                              |
| Shift distance, frets             | 3 / 5                      | 5 / 7                          | 9 / 12                     | [J]                                                                 |
| Least shift time, s               | 1.0 / 0.6                  | 0.5 / 0.3                      | 0.25 / 0.15                | [S5→J]                                                              |
| Highest hand position             | 5 / 7                      | 9 / 12                         | any                        | [S5→J]                                                              |
| Skips per second                  | 0.3 / 0.7                  | 1.0 / 1.7                      | 2.0 / 2.5                  | [S6→J], see note                                                    |
| Largest skip, strings crossed     | 1 / 2                      | 2 / 3                          | any                        | [J]                                                                 |
| Power-chord slide-changes, s each | 1.5 / 0.75                 | 0.6 / 0.4                      | 0.3 / 0.2                  | [J]                                                                 |
| Notes per power chord             | 2 / 3                      | 3                              | any                        | [S5 p37–39]                                                         |

- Skip note: LCM sets scales in octaves at 1.7 nps in Grade 6 and 2.4 nps in Grade 7 [S6 p18, p20]. Octaves on guitar usually cross a string. It is the only published speed that comes close to string skipping.
- Techniques. Beginner: palm mute, slides, sparse single hammer-ons or pull-offs. Intermediate: add semitone and tone bends, vibrato, slurs of 2–3 notes. Advanced: everything in section 5.
- An open pedal string under a riff makes it easier. Do not count returns to it as shifts [S11→J].

## 7. Chords (strummed)

The ISMIR 2023 rubric applies here and only here. It covers rhythm guitar, not melodies [S9 p2–3].

| Limit                               | Beginner comfortable / max | Intermediate comfortable / max | Advanced comfortable / max | Tag                                                                                                          |
| ----------------------------------- | -------------------------- | ------------------------------ | -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Seconds per chord change, sustained | 2.5 / 1.8                  | 1.8 / 0.9                      | 0.9 / 0.45                 | Beginner max: 1 chord per bar [S5 p62] at 130 bpm. Intermediate max: 2 per bar [S5 p62] at 130 bpm. Rest [J] |
| Fastest single change, s            | 1.5 / 0.9                  | 0.9 / 0.45                     | 0.45 / 0.25                | [J]                                                                                                          |
| Strums per second, sustained        | 3 / 5.3                    | 5 / 7                          | 7 / 10                     | Beginner max [S5 p38, derived]. Rest [J]                                                                     |
| Fretting fingers, no barre          | 2 / 3                      | 3 / 4                          | 4                          | [S9 p2→J]                                                                                                    |
| Partial barre, strings              | 0 / 2                      | 3 / 4                          | any                        | [S5, S6→J]                                                                                                   |
| Full barre, share of changes        | 0 / 0                      | 25% / 60%                      | any                        | [S5 p39→J]                                                                                                   |
| Full barre shapes                   | none                       | E and A shapes                 | any                        | [S9 p2] rates A and E shapes easier                                                                          |
| Inner strings to mute               | 0 / 0                      | 1 / 1                          | 2 or more                  | [S9 p2→J]                                                                                                    |
| Distinct shapes per section         | 4 / 6                      | 8 / 12                         | any                        | [J]                                                                                                          |
| Highest hand position               | 1 / 3                      | 7 / 10                         | any                        | [J]                                                                                                          |

**Beginner chord set** [S6 p12–14]: A C D E G, Am Dm Em, A7 B7 C7 D7 E7 G7, Amaj7 Cmaj7 Dmaj7 Fmaj7 Gmaj7, Am7 Em7. The Grade 2 half-barre chords Dm7, F and F♯m are max-only. LCM lists Bm as non-barre at Grade 2. A normal Bm grip is a barre, so score the grip in the file, not the chord name.

**ISMIR rubric** [S9 p2]. Score each 0–3, then weight. Weighted range is 0–39.

| Criterion                 | Weight | 0           | 1                      | 2                             | 3                     |
| ------------------------- | ------ | ----------- | ---------------------- | ----------------------------- | --------------------- |
| Uncommon chords           | 3      | none        | few                    | some                          | a lot                 |
| Finger positioning        | 3      | comfortable | slightly spread        | uncomfortable                 | very cramped or wide  |
| Fingering                 | 2      | 2–3 fingers | mostly 3, or A/E barre | some 4-finger or other barres | mostly those          |
| Repetition of progression | 2      | a lot       | quite a bit            | a little                      | none                  |
| Right hand                | 2      | all strings | outer strings skipped  | one inner skipped             | several inner skipped |
| Speed of changes          | 1      | very slow   | slow                   | quick                         | very quick            |
| Syncopes, ghost notes     | 0      | none        | few                    | some                          | a lot                 |

- Song quartiles in the paper: below 8 easy, below 12.5 moderate, below 18 hard, above that expert [S9 p4]. These are quartiles of 200 pop songs, not teaching levels. Do not map them to our levels without a check.
- The paper defines the speed row in words only. Use the seconds in our table.
- Its weight of 0 for beat difficulty means that row added little to that data. It does not mean rhythm is easy.

## 8. Solos (single-note lead)

| Limit                        | Beginner comfortable / max | Intermediate comfortable / max | Advanced comfortable / max | Tag                                                                 |
| ---------------------------- | -------------------------- | ------------------------------ | -------------------------- | ------------------------------------------------------------------- |
| `rate_change` sustained, /s  | 2.0 / 2.8                  | 3.0 / 3.5                      | 4.1 / 5.3                  | Section 3a medians, G2/G3, G4/G5, G6. Advanced max [S6 p22] G8      |
| `rate_change` burst, /s      | 3.0 / 4.0                  | 4.6 / 5.1                      | 6.4 / 7.7                  | Beginner [J]. Intermediate [S2 p36, p42]. Advanced [S2 p55, p68]    |
| Slurred notes in a run, /s   | 0 / 1.9                    | 2.0 / 2.8                      | 5.0 / 7.2                  | Beginner max [S2→J]. Rest [S2 p36, p42, p56, p68]                   |
| Longest slur, notes per pick | 1 / 2                      | 2 / 3                          | any                        | [S2 p80→J]                                                          |
| Shifts per second            | 0.1 / 0.25                 | 0.4 / 0.7                      | 1.0 / 1.5                  | [S5→J]                                                              |
| Shift distance, frets        | 2 / 4                      | 5 / 7                          | 9 / 12                     | [J]                                                                 |
| Least shift time, s          | 1.0 / 0.6                  | 0.5 / 0.3                      | 0.25 / 0.12                | [S5→J]                                                              |
| Highest hand position        | 5 / 7                      | 10 / 12                        | any                        | [S5, S6→J]                                                          |
| Skips per second             | 0.2 / 0.5                  | 1.0 / 1.7                      | 2.0 / 2.5                  | [S6→J]                                                              |
| Bend size, semitones         | 0 / 1                      | 2                              | 3 or more                  | Trinity allows 2 at Grade 3 [S5 p39]. Holding beginners to 1 is [J] |
| Bends per bar                | 0 / 1                      | 2 / 4                          | any                        | [J]                                                                 |
| Bend types                   | plain up                   | up, release, unison            | pre-bend, compound         | [S13→J]                                                             |
| Vibrato                      | optional                   | yes                            | wide, controlled           | [S5→J]                                                              |
| Sweeps, taps                 | none                       | none                           | any                        | Taps [S6, S8]. Sweeps [J]                                           |

- A sweep is 3 or more consecutive strings, one note each, one pick direction, above 5 notes/s [J].
- A beginner bend can be replaced by a slide or the target note. Losing the bend costs style, not pitch [J].

## 9. Fingerstyle

Bass and melody together, or a picked chord pattern. A pattern on a held chord is easier than moving parts, so use two rates.

| Limit                                | Beginner comfortable / max | Intermediate comfortable / max | Advanced comfortable / max | Tag                                                                                  |
| ------------------------------------ | -------------------------- | ------------------------------ | -------------------------- | ------------------------------------------------------------------------------------ |
| Pattern on a held shape, onsets/s    | 2.7 / 4.0                  | 3.3 / 5.1                      | 4.4 / 7.2                  | Comfortable [S1 p12] G3, G5, G8. Max [S2 p26, p36, p62], cross-checked in 3b         |
| Pattern burst, onsets/s              | 4.6                        | 5.9                            | 7.7                        | [S2 p26, p42, p68]                                                                   |
| Left hand changes on most onsets, /s | 1.6 / 2.2                  | 2.7 / 3.2                      | 3.7 / 4.8                  | [S1 p12] G1/G3, G4/G5, G6/G8                                                         |
| Moving dyads (3rds, 6ths), dyads/s   | 1.0 / 1.5                  | 1.4 / 2.3                      | 1.9 / 3.5                  | Comfortable [S1 p12] G3, G5, G8 played together. Max [S2 p42, p68]. Beginner max [J] |
| Notes plucked together               | 2 / 2                      | 3 / 3                          | 4 / any                    | [S4 p79]                                                                             |
| Fretted bass with fretted melody     | rare / some                | common                         | any                        | Open bass at 3, all fretted at 4 [S4 p79]                                            |
| Independent voices                   | 1 / 2                      | 2                              | 3 or more                  | [S12 p35→J]                                                                          |
| Shifts per second                    | 0.1 / 0.25                 | 0.3 / 0.6                      | 0.8 / 1.2                  | [S4→J]                                                                               |
| Shift distance, frets                | 2 / 3                      | 5 / 7                          | 9 / 12                     | [J]                                                                                  |
| Highest hand position                | 1 / 2                      | 3 / 5                          | any                        | [S1 p13]. Intermediate comfortable [S12 p34]                                         |
| Partial barre                        | none / brief               | yes                            | any                        | [S1, S4→J]                                                                           |
| Full barre                           | none                       | brief, ≤ 25% of shapes         | any                        | [S1, S4, S12→J]                                                                      |
| Tremolo (p-a-m-i), notes/s           | none                       | 0 / 5.9                        | 6.4 / 7.2                  | [S2 p42, p49, p56]                                                                   |
| Seconds per shape change             | 2.0 / 1.2                  | 1.0 / 0.6                      | 0.5 / 0.3                  | [J]                                                                                  |

A tab arrangement study set its easy level at ≤ 2 frets of index-finger movement on average and ≤ 2 fretting fingers. Its normal level was ≤ 4 frets and ≤ 3 fingers [S15 p5]. Those averages are a useful cross-check for fingerstyle. They were the authors' settings, not a syllabus.

## 10. Rhythm, all styles

| Item                                                           | Beginner comfortable / max     | Intermediate                | Advanced                      | Tag                                                               |
| -------------------------------------------------------------- | ------------------------------ | --------------------------- | ----------------------------- | ----------------------------------------------------------------- |
| Smallest common value                                          | quaver / some semiquavers      | semiquaver                  | any                           | Occasional at 2, more at 3 [S5 p38–39]                            |
| Off-beat onsets with no onset on the next beat, share of beats | 10% / 25%                      | 50%                         | any                           | Simple, then regular at 5, complex from 6 [S5 p37–41]. Shares [J] |
| Semiquaver-level syncopation                                   | none / rare                    | yes                         | any                           | [S5→J]                                                            |
| Triplets                                                       | none / quaver triplets, steady | quaver triplets             | crotchet triplets, sextuplets | Quaver at 4, crotchet at 7 [S5 p60–61]. Sight 6–7 [S1, S4]        |
| Swing                                                          | yes                            | yes                         | yes                           | Grade 3 [S5 p60]                                                  |
| Meters                                                         | 4/4 3/4 2/4 / 6/8 12/8         | all regular, rare irregular | 5/4 7/8 and changes           | [S5 p37–40]                                                       |
| Tempo of the part                                              | 60–130 / 60–160                | any                         | any                           | Initial, Grade 1 [S5 p37–38]. Any tempo from 3                    |

Tempo is not a level by itself. Slow music with a fast subdivision is still fast.

## 11. Scoring rules for the evaluator

**Unplayable, at any level**

| Check                                                                             | Tag           |
| --------------------------------------------------------------------------------- | ------------- |
| Two notes on one string at once                                                   | Physical fact |
| More notes than strings, or a pitch outside the tuning                            | [S10 p3]      |
| Needs more than 4 fingers after allowing barres                                   | [S10 p3]      |
| Held span above 160 mm                                                            | [J]           |
| Fretted shift above 5 frets in under 80 ms, or any single-line burst above 14 nps | [J]           |

A barre is one finger on one fret with no lower fretted or open note sounding between its ends. A thumb-over bass note may count as a fifth finger for advanced only [J].

**Combining** [J]

1. Score each bar per limit: 0 at half the comfortable value, 1 at comfortable, 2 at max, linear beyond. Invert limits given in seconds.
2. Bar difficulty = the worst limit plus 0.25 for each other limit above 1. Two moderate problems together are harder than one.
3. Report the median bar, the 95th percentile and the hardest bar with its reason.
4. A part fits a level when 95% of its bars are within max and no bar is over 1.25 × max.
5. If the original already fits, difficulty needs no drop. Judge only that it was left mostly alone.
6. Pick the style table per bar, not per song. A chord song can hold a solo.

These weights are untested. Check them against the graded pieces before use, then freeze them.

## 12. Faithful simplification

| Element         | What sources do                                                                                                                                                               | Rule for scoring                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Melody          | Top notes form the melody and must not be omitted [S10 p3]. Melody and bass get priority weight in piano reduction [S16 p6]. Top line held fixed across difficulties [S17 p4] | Keep first. Same pitch class and contour. An octave move is a small loss |
| Bass            | Keep the lowest note if possible, or move it up an octave [S10 p3]                                                                                                            | Keep root and chord-change bass notes                                    |
| Harmony         | Pitch-class profile held fixed across difficulties [S17 p4]. Chord labels steer guitar covers [S15 p4]                                                                        | Keep root, 3rd and any defining 7th. Drop doubled notes first [J]        |
| Rhythm          | Beginner strums are simplified early [S18]                                                                                                                                    | Keep onsets on strong beats and at chord changes. Thin the rest          |
| Repeated filler | Remove a repeated note or replace a busy pattern with block chords, and keep the moving line [S19]                                                                            | Cheapest thing to drop                                                   |
| Chord grips     | Start with reduced grips on the top three strings, then full chords [S18]                                                                                                     | A smaller voicing of the same chord is faithful                          |
| Hook            | No opened source defines it                                                                                                                                                   | [J] The most repeated 1–2 bar figure, plus the opening figure            |

- Fidelity falls as target difficulty falls, in listening tests with professional arrangers [S16 p9]. Expect a trade-off. Do not demand full fidelity at beginner.
- Keeping more notes did not always sound more natural [S16 p9]. Do not reward raw note count.
- The smallest piano reduction in that work is melody plus bass [S16 p8]. Use this as the floor for fingerstyle.

**Suggested minimums** [J]

| Share kept, against the original part                | Beginner | Intermediate |
| ---------------------------------------------------- | -------- | ------------ |
| Melody notes on strong beats, pitch class right      | 90%      | 95%          |
| All melody notes                                     | 60%      | 80%          |
| Bass note at each chord change                       | 80%      | 90%          |
| Chord root and quality, by duration                  | 90%      | 95%          |
| Hook figure: contour and strong-beat rhythm          | 85%      | 95%          |
| Onsets overall, when the original is above the level | 40%      | 60%          |
| Notes added that clash with the original harmony     | ≤ 2%     | ≤ 1%         |

For a fast solo, 60% of notes may still exceed the beginner rate. Then the rate limit wins. Score the skeleton: strong beats, phrase starts and ends, highest notes, long notes [J].

## 13. Gaps and disagreements

1. **Speed at the top.** RCM Level 10 scales are 7.7 nps. ABRSM and LCM Grade 8 are 4.8–5.3. I use LCM for sustained and RCM for burst.
2. **Right-hand patterns.** RCM is about 1.5 times faster than ABRSM at the same band. Comfortable follows ABRSM, max follows RCM.
3. **Barres.** Electric boards ask for full barres at Grade 3. Classical sight-reading waits until Grade 7–8. I place them at intermediate. A Grade 3 rock piece with barres will read as intermediate here. Expect that disagreement.
4. **Bends.** Trinity allows tone bends at Grade 3. I hold beginners to a semitone, which is stricter.
5. **Technical tests are not songs.** Real parts add shifts and rhythm. Easy patterns can also run faster than a scale test. Rates are the best-sourced limits but still a proxy.
6. **Judged, not sourced:** every number for stretch in mm, shift rate and time, string skipping, fast single chord changes, syncopation shares and faithfulness minimums. Test these first when the evaluator misplaces a graded piece.
7. **Not opened, so not cited as evidence:** Heijink and Meulenbroek 2002 (server timed out), Tuohy and Potter, Sayegh, Radicioni, and JustinGuitar's chord-change target (blocked). S20 is only an abstract on related work by the first pair. Search snippets reported about 60 changes a minute as JustinGuitar's goal. That is unverified, and near our beginner limit for a single change.
8. **No opened source** gives a speed for picked lead at professional level or names sweep picking by grade.
9. **Editions.** Rockschool is the 2012–2018 guide, RCM is 2018, ABRSM is from 2019. Newer books may differ. Current Rockschool pages at AMEB were blocked.
10. **Paper limits.** The ISMIR rubric was applied by one annotator to 200 songs [S9 p3]. Song2Guitar's two features correlated 0.55 and 0.51 with ratings on 50 tabs [S15 p2–3], so neither is enough alone.
11. **Not visible in a tab:** tone, muting quality, balance, dynamics, fatigue, hand size and string gauge.

## 14. Sources

All accessed 2026-12-26.

| ID  | Source                                                                                                                                                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1  | ABRSM Guitar Practical Grades, from 2019. https://www.abrsm.org/sites/default/files/2023-10/Guitar%20Practical%20Grade%20Syllabus_0.pdf                                                                                  |
| S2  | RCM Classical Guitar Syllabus, 2018. https://rcmusic-production-strapi-media.s3.ca-central-1.amazonaws.com/s47_guitarsyllabus_online_2018_f_45cefee42b.pdf                                                               |
| S3  | Trinity qualification framework table, in S4 and S5, p8 of each                                                                                                                                                          |
| S4  | Trinity Classical Guitar Syllabus, from 2020. https://www.trinitycollege.com/resource?id=8862                                                                                                                            |
| S5  | Trinity Rock & Pop Guitar Syllabus, from 2018. https://www.trinitycollege.com/resource?id=7899                                                                                                                           |
| S6  | LCM (RGT) Electric Guitar Syllabus, 2019. https://lcme.uwl.ac.uk/media/r1ep2bpk/electric-guitar-syllabus-2019.pdf                                                                                                        |
| S7  | LCM (RGT) Acoustic Guitar Syllabus. https://lcme.uwl.ac.uk/media/4ovo23fm/acoustic-guitar-syllabus.pdf                                                                                                                   |
| S8  | Rockschool Guitar Syllabus Guide, 2012–2018. https://cloud.rslawards.com/file/download/rockschoolguitar2012syllabusnew.pdf                                                                                               |
| S9  | Vélez Vásquez et al., Quantifying the Ease of Playing Song Chords on the Guitar, ISMIR 2023. https://archives.ismir.net/ismir2023/paper/000086.pdf                                                                       |
| S10 | Hori, Kameoka, Sagayama, Input-Output HMM Applied to Automatic Arrangement for Guitars, 2013. https://ipsj.ixsq.nii.ac.jp/record/91577/files/IPSJ-JNL5404011.pdf                                                         |
| S11 | Grozman, Norman, An Algorithm for Optimal Guitar Fingering, KTH thesis. https://www.diva-portal.org/smash/get/diva2:668903/FULLTEXT01.pdf                                                                                |
| S12 | LCM Classical Guitar Syllabus, 2022. https://lcme.uwl.ac.uk/media/aaxpqbii/lcme-classical-guitar-syllabus-2022.pdf                                                                                                       |
| S13 | Trinity Rock & Pop guitar grade pages, skills line only. https://trinityrock.com/instruments/guitar/grade5 (also grade7, grade8)                                                                                         |
| S14 | StewMac fret spacing factor. https://www.stewmac.com/video-and-ideas/online-resources/learn-about-guitar-and-instrument-fretting-and-fretwork/fret-scale-rule-instructions/                                              |
| S15 | Ariga, Fukayama, Goto, Song2Guitar, ISMIR 2017. https://archives.ismir.net/ismir2017/paper/000041.pdf                                                                                                                    |
| S16 | Nakamura, Yoshii, Statistical Piano Reduction Controlling Performance Difficulty, 2018. https://arxiv.org/pdf/1808.05006                                                                                                 |
| S17 | Ramoneda et al., Difficulty-Controlled Simplification of Piano Scores, 2025. https://arxiv.org/pdf/2511.16228v2                                                                                                          |
| S18 | Yamaha Music Educators, teaching chord songs to beginners (read through a page summary). https://hub.yamaha.com/music-educators/instruments/guitars-education/teaching-chord-based-songs-for-beginner-guitar-and-ukulele |
| S19 | Classical Guitar Shed, Simplify (read through a page summary). https://classicalguitarshed.com/simplify/                                                                                                                 |
| S20 | Heijink, Meulenbroek, left-hand fingering model, abstract, 2000. https://archive.measuringbehavior.org/events/mb2000/program/abstracts/heijink.html                                                                      |

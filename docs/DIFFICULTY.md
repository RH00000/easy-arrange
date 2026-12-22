# Guitar difficulty and arrangement fidelity

## What the app graded before

Easy Arrange imports guitar tablature, so the grade concerns the selected track and its written fingering. Before this change, the browser sent a selected target to the engine without classifying the import. Original was an identity view. The engine already measured tempo-independent attack density and subdivisions, simultaneous sounding notes, fretted span, position shifts, marked barres and techniques. It validated the generated version against its requested limits. The numerical limits entered the project as approved practice targets in commit `138bf1d`, with later approval for the common open-chord exceptions. The repository's approval record gives no published derivation for the numbers.

## Published standards

| Source | What it contributes | Reference mapping |
| --- | --- | --- |
| [Trinity Classical Guitar syllabus](https://www.trinitycollege.com/resource?id=8862#page=69) and [sight-reading progression](https://www.trinitycollege.com/resource?id=6777#page=14) | Early reading uses limited positions, rhythms and keys. Later stages add fretted chords, shifts, slurs, compound and changing meter, full fingerboard range and barres. The reading tasks sit below the tested repertoire grade. The exam also assesses fluent, stylistically aware playing. | Initial–3 as Beginner, 4–5 as Intermediate, 6–8 as Advanced for reference. |
| [ABRSM Guitar Practical Grades](https://www.abrsm.org/sites/default/files/2023-10/Guitar%20Practical%20Grade%20Syllabus_0.pdf#page=43) | Grades 1–8 place repertoire and technical work at different levels. Marking balances accuracy of pitch and time with tone, shaping and performance. A score can show what needs playing. Tone and interpretation require hearing the player. | 1–3, 4–5 and 6–8 for comparison with Trinity. |
| [Royal Conservatory Classical Guitar syllabus](https://rcmusic-production-strapi-media.s3.ca-central-1.amazonaws.com/s47_guitarsyllabus_online_2018_f_45cefee42b.pdf) | Preparatory through Level 10 uses graded repertoire and studies alongside technical work. Technical tests specify finger patterns, tempo and range. Later levels can require wider scale ranges and additional right-hand combinations. | Preparatory–3, 4–6 and 7–10. It has more levels, and its level numbers refer to its own syllabus. |
| [Trinity Acoustic Guitar](https://trinitycollege.com/qualifications/music/grade-exams/acoustic-guitar) and [Rock & Pop Guitar Grade 8](https://trinityrock.com/instruments/guitar/grade8) | Acoustic distinguishes plectrum and fingerstyle pathways and publishes books for Initial–2, 3–5 and 6–8. Rock & Pop grades songs and uses technical-focus repertoire with backing tracks. These illustrate how the demands change with playing style. | The acoustic book groupings illustrate a second plausible three-band split. Rock & Pop needs its own piece-based comparison before its grades can calibrate the app. |
| [Bradford Werner's classical-guitar grades](https://www.thisisclassicalguitar.com/what-are-grades-in-classical-guitar/) and [grading index](https://www.thisisclassicalguitar.com/graded-classical-guitar-sheet-music-and-lessons/) | Werner puts beginner methods before most Level 1–3 pieces, where upper positions, stretches and barres remain limited. His repertoire index groups 1–3 as Easy and 4–7 as Intermediate. | The different boundaries show why the board bands belong in calibration notes. |
| [Heijink and Meulenbroek, 2002, *Journal of Motor Behavior*](https://www.socsci.ru.nl/meulenbroek/Publications/Heijink%20en%20Meulenbroek%202002.pdf) | A study of six professional classical guitarists found different effects of hand location, finger span and repositioning on movement and judged complexity. The study used fixed-tempo exercises and examined the left hand. | Supports measuring reach and movement. The exact project cutoffs still need validation against learners and repertoire. |

These are comparisons to assess the rubric. Imported scores are graded from their tab content regardless of their titles or repertoire listings.

## What the software measures

| Demand | Current measurement and limit |
| --- | --- |
| Rhythm and speed | Peak attacks in any half-open quarter-note window anchored at the bar start. Beginner allows 3 distinct playback onsets across voices, and Intermediate allows 8 attacks counting each tone. Ties count at the initial attack. The shortest attacked subdivision is an eighth or sixteenth respectively, accounting for tuplets. Grace attacks use their playback subdivision. Tempo, accents between beats and irregular meter do not have separate limits. |
| Voicing and coordination | Peak simultaneously sounding notes across tab voices, including held notes. Beginner allows 3 notes, or 4 on distinct strings of one staff with at most 2 fretted. Intermediate allows 4. Both allow a listed open shape when it sounds alone. This estimates left-hand and voice demands. Independent thumb work, cross-string picking and right-hand patterns need separate evidence. |
| Reach and movement | Peak simultaneous positive-fret span of 3 or 4 frets and at most 1 or 3 changes of lowest sounding positive fret per bar. Open-only attacks leave the position unchanged. Range, distance and speed of a leap, and cross-bar jumps have no independent penalty. A large pitch interval may play easily across open strings. |
| Techniques and reading | Beginner permits basic attacks and ties. Intermediate adds hammer-ons, pull-offs, slides and vibrato, and allows a partial barre across at most 3 strings. Full barres exceed both profiles. Barre checks rely on tab markings or chord diagrams. Key signatures, accidentals, changing meters and navigational complexity receive no standalone score. |

The [SPEC](SPEC.md#difficulty-definitions) defines the thresholds and exceptions. They are project choices. There are no weights or averages. The lowest profile that passes every bar sets the grade. One Intermediate violation in a mostly Beginner track can make the track Advanced, with that bar shown as the reason. This reflects a practice goal of playing through the entire piece. A Beginner grade can coexist with a failed Intermediate attack check on closely spaced approved open strums because the two profiles count those attacks differently. An arrangement therefore also checks its requested profile directly.

## Published repertoire checks

Before the Beginner calibration change, I transcribed the indicated bars from the Mutopia editions into local alphaTex in standard tuning, merging duplicate attacks where two written voices indicate the same sounding note. I ran the engine grade and measured the reasons. Only the Carulli test included all written bars. These are edition- and fingering-dependent comparisons using the reference bands above. The calibration transcriptions stay outside the checked-in fixtures.

| Piece and score source | Published level | Measured grade |
| --- | --- | --- |
| Carulli, Waltz in G, Op. 241 No. 4, all 32 written bars. [Mutopia edition](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1660) | [RCM Level 1](https://rcmusic-production-strapi-media.s3.ca-central-1.amazonaws.com/s47_guitarsyllabus_online_2018_f_45cefee42b.pdf#page=14), mapped to Beginner | **Intermediate.** Bars 1, 5 and 24 have four attacks in a quarter-note window. Bar 24 also sounds four notes together. Peak fret span is two and the shortest attacks are eighth notes. This is a false elevation against the reference mapping. |
| Sor, Study in B minor, Op. 35 No. 22, bars 1–4. [Mutopia edition](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1850) | [RCM Level 6](https://rcmusic-production-strapi-media.s3.ca-central-1.amazonaws.com/s47_guitarsyllabus_online_2018_f_45cefee42b.pdf#page=41), mapped to Intermediate | **Intermediate.** Bar 3 has two measured changes of fretting position. The excerpt supports the reference band. Werner points to balance and shaping over the arpeggios, neither of which the grade measures. [Werner's lesson](https://www.thisisclassicalguitar.com/lesson-study-in-b-minor-no-22-op-35-by-sor/) |
| Sor, Study in D minor, Op. 35 No. 16, bars 1–2. [Mutopia edition](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1953) | [RCM Level 8](https://rcmusic-production-strapi-media.s3.ca-central-1.amazonaws.com/s47_guitarsyllabus_online_2018_f_45cefee42b.pdf#page=55), mapped to Advanced | **Advanced.** The opening grace attacks and four measured position changes in the first playback bar exceed Intermediate. The excerpt supports the reference band. |

## Whole-piece calibration pilot

The pilot graded seven complete classical-guitar works. The reference bands use RCM Preparatory–3, 4–6 and 7–10, and ABRSM Grades 1–3, 4–5 and 6–8. The three early works use local standard-tuning transcriptions of the linked Mutopia editions. I checked every voice's bar duration and counted all written measures once. The four later works use the guitar track from the [Guitar Pro collection at the tested revision](https://github.com/otnemrasordep/gp-classical-guitar/tree/1a54990e905b68bdf0676bd75a1b7c013e3d5490). Published grades apply to the listed works. The pilot's fingerings and encodings may differ from exam editions.

### Start with the waltz

- **Bars 1 and 5.** Two open G3/B3 dyads begin at ticks 0 and 480, followed by a third dyad at tick 960. The first two onsets fall in one quarter-note window and the old rule counted four tones. Counting onset times gives two events in that window.
- **Bar 24.** Three open strings (G3, B3 and E4) sound at one onset with E3 at fret 2 on the D string. The old rule counted four attacks and four sounding notes. Grouping the onset clears the rhythm check, and the four-string allowance clears the chord-size check.

### Candidate rules

- **Raise both limits.** Keep counting individual notes and raise Beginner attacks per quarter and simultaneous notes from three to four.
- **Count onsets and allow a limited four-note voicing.** Keep the Beginner ceiling of three events per quarter. Count each distinct playback onset once across voices, with one event for coincident notes and with ties excluded after the initial attack. Keep the Beginner three-note default and allow exactly four sounding notes on four distinct strings of one staff when at most two strings are fretted. Existing reach, technique and barre checks still apply. Intermediate keeps its attack and chord limits in this trial.
- **Add a hand-position model.** Combine the preceding change with counting moves only when the fretted notes no longer fit in a shared four-fret hand position within the bar. Track the range of feasible hand anchors, narrow it as notes arrive, and count a move when the range runs out. For a wider shape use its lowest fretted note as its anchor and apply the existing stretch check. The trial resets at every bar and ignores open-only attacks.

| Complete work | Published grade | Written bars | Before calibration | Raise both limits | Approved onset and voicing rules | Add hand-position model |
| --- | --- | ---: | --- | --- | --- | --- |
| Carulli, Waltz in G, Op. 241 No. 4. [Score](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1660) | [RCM 1 · Beginner](https://rcmusic-production-strapi-media.s3.ca-central-1.amazonaws.com/s47_guitarsyllabus_online_2018_f_45cefee42b.pdf#page=14) | 32 | Intermediate | Beginner | Beginner | Beginner |
| Carulli, Andantino, Op. 241 No. 5. [Score](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1662) | [RCM 1 · Beginner](https://rcmusic-production-strapi-media.s3.ca-central-1.amazonaws.com/s47_guitarsyllabus_online_2018_f_45cefee42b.pdf#page=14) | 16 | Advanced | Advanced | Advanced | Intermediate |
| Sor, Leçon in C, Op. 60 No. 1. [Score](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=666) | [ABRSM 1 · Beginner](https://www.abrsm.org/sites/default/files/2023-10/Guitar%20Practical%20Grade%20Syllabus_0.pdf#page=17) | 16 | Intermediate | Intermediate | Intermediate | Beginner |
| Brouwer, Estudio sencillo No. 3 | [RCM 5 · Intermediate](https://rcmusic-production-strapi-media.s3.ca-central-1.amazonaws.com/s47_guitarsyllabus_online_2018_f_45cefee42b.pdf#page=35) | 14 | Intermediate | Intermediate | Intermediate | Beginner |
| Brouwer, Estudio sencillo No. 6 | [RCM 6 · Intermediate](https://rcmusic-production-strapi-media.s3.ca-central-1.amazonaws.com/s47_guitarsyllabus_online_2018_f_45cefee42b.pdf#page=41) | 18 | Advanced | Advanced | Advanced | Intermediate |
| Villa-Lobos, Étude No. 8 | [RCM 8 · Advanced](https://rcmusic-production-strapi-media.s3.ca-central-1.amazonaws.com/s47_guitarsyllabus_online_2018_f_45cefee42b.pdf#page=55) | 62 | Advanced | Advanced | Advanced | Advanced |
| Villa-Lobos, Étude No. 5 | [RCM 10 · Advanced](https://rcmusic-production-strapi-media.s3.ca-central-1.amazonaws.com/s47_guitarsyllabus_online_2018_f_45cefee42b.pdf#page=67) | 65 | Advanced | Advanced | Advanced | Advanced |
| **Agreed with reference band** | | | **3/7** | **4/7** | **4/7** | **5/7** |

The onset-only run still graded the waltz Intermediate, with bar 24 as its only flag. Both waltz candidates resolved that bar. Raising both limits also admitted a test voicing with four independently fretted strings. The limited voicing rule kept that control Intermediate and the full-barre and thirty-second-note controls Advanced.

The position trial removed apparent shifts on Sor's first-position lesson and Brouwer No. 6. It also removed the only grade-setting flags on Brouwer No. 3, a repeated right-hand pattern at a published Intermediate level. The Andantino still exceeds Beginner because of its written sixteenths and four onset times per quarter. A tempo-aware rule needs labelled tempos and picking demands before using that distinction as a cutoff. [Werner's Grade 1 lesson on the Andantino](https://www.thisisclassicalguitar.com/lesson-andantino-op241-no5-carulli/)

I ran the same grades on the collection's GP5 files as an encoding check. The original engine graded Brouwer No. 3 Advanced in GP5 (13 bars and four apparent shifts in bar 1) and Intermediate in GPX (14 bars). The position trial graded both Beginner. The other three pieces kept their grade across encodings. Villa-Lobos No. 8 also has different bar counts (79 in GP5 and 62 in GPX). GP5 was a sensitivity check on the same works and is excluded from the seven-work denominator.

The pilot used the production grader as the baseline and edited copies of the measurement code under `.generated/`. A focused Vitest run graded the seven complete scores and five controls. The controls included four independently fretted notes, a lightly fretted four-note shape, a full barre, a short thirty-second-note melody and alternating frets 1 and 13. This sample covers classical repertoire and a limited set of tab editions. Acoustic strumming and electric repertoire still need their own comparisons.

After Richard approved onset counting and the four-string allowance, the production grader matched the pilot candidate on all seven works, all five controls, and all four alternate GP5 imports. The waltz passed Beginner with no flagged bars. Agreement with the published reference bands was 4/7.

## Follow-up pilot

I regraded the three unresolved repertoire cases and both encodings of Brouwer No. 3 from the first pilot. I used the same written bars and added Brouwer No. 7 as a held-out Intermediate study from the same GPX collection. The experiments used a copy of the grader in `.generated/`. The table lists the grade and its grade-setting bars. For Intermediate, these bars failed Beginner. For Advanced, they failed Intermediate.

- **Hand model.** Intersect the four-fret hand positions available at successive fretted attacks, carrying the range over barlines. Count a move in the receiving bar when the ranges no longer intersect. Keep the existing span checks and numeric shift limits. This is a lower bound on movement over the written bars. It lacks left-hand finger assignments and does not account for preparation during rests or expanded repeat paths.
- **Hand model plus speed trial.** For Beginner only, replace the current rhythmic ceilings with a sixteenth-note floor and a trial ceiling of five distinct onsets per second. Estimate the peak rate from the busiest quarter-note window times quarter-note BPM divided by 60. Use the file's initial tempo as a fixed assumption for the Brouwer studies and the other encoded controls, and test 60 and 84 BPM scenarios for Carulli's Andantino and Sor's lesson. The table uses 60 BPM for those two transcriptions. These are sensitivity tests without teacher-confirmed tempos. The Villa-Lobos No. 8 file contains tempo changes, so its trial holds the initial tempo fixed. Its Advanced grade is set by the trials' Intermediate checks, which do not use tempo.

| Complete piece | Published band | Production grade and bars | Hand model and bars | Hand model plus speed and bars |
| --- | --- | --- | --- | --- |
| Carulli, Andantino, Op. 241 No. 5 | RCM 1 · Beginner | **Advanced** · 9, 11, 15 | **Intermediate** · 1–16 | **Beginner** · none at 60 BPM. **Intermediate** · 1–16 at 84 BPM. |
| Sor, Leçon in C, Op. 60 No. 1 | ABRSM 1 · Beginner | **Intermediate** · 7, 10, 13–16 | **Beginner** · none | **Beginner** · none at 60 or 84 BPM |
| Brouwer, Estudio No. 6 · GPX | RCM 6 · Intermediate | **Advanced** · 1–7, 16–17 | **Intermediate** · 1–17 | **Intermediate** · 1–17 at file tempo 120 BPM |
| Brouwer, Estudio No. 3 · GPX | RCM 5 · Intermediate | **Intermediate** · 1–4, 7–12 | **Beginner** · none | **Intermediate** · 1–14 at file tempo 200 BPM |
| Brouwer, Estudio No. 3 · GP5 | RCM 5 · Intermediate | **Advanced** · 1, 3, 7, 9, 11 | **Beginner** · none | **Intermediate** · 1–13 at file tempo 200 BPM |
| Brouwer, Estudio No. 7 · GPX (held out) | [RCM 6 · Intermediate](https://rcmusic-production-strapi-media.s3.ca-central-1.amazonaws.com/s47_guitarsyllabus_online_2018_f_45cefee42b.pdf#page=41) | **Intermediate** · 1–5, 8–9, 12–18, 21–25 | **Intermediate** · same bars | **Intermediate** · same bars at file tempo 220 BPM |

Carulli and Sor needed zero moves under the hand model. Each Brouwer No. 3 file needed one move in bars 7–10, within the Beginner limit of one per bar. Brouwer No. 6 needed one move in each of bars 4, 7, 9, 12, 14 and 16, with five of those on the first fretted attack after a barline. That corrects the misleading bar-local shift counts while preserving some evidence of changes in hand location.

The speed trial matched both Brouwer No. 3 files at their encoded tempo. Their peak rate was 6.67 onsets per second. At quarter note = 120 they both fell to 4 onsets per second and were graded Beginner with no flags. Brouwer No. 6 also fell to Beginner at 60 BPM. The grade can depend on a file's playback setting, which may be set for practice.

### Picking technique and a tempo-independent check

Classical guitar commonly uses the thumb and fingers. Brouwer No. 3 specifically works a thumb, index and middle finger pattern. Hybrid picking uses a pick alongside free fingers and is a different way of producing attacks. The app grades the notes and certain marked effects, such as brush and rasgueado. The picking selector provides practice guidance outside the grading path. The rhythm simplifier checks explicit pick strokes before merging beats, and re-fingering clears stale finger annotations on notes it moves. [Yamaha on classical right-hand technique](https://hub.yamaha.com/music-educators/instruments/guitars-education/the-basics-of-teaching-classical-guitar/) · [Berklee on hybrid picking](https://assets.online.berklee.edu/handbooks/berklee-online-guitar-handbook.pdf#page=52) · [Marmara thesis on Brouwer No. 3](https://katalog.marmara.edu.tr/veriler/yordambt/cokluortam/3A/T0052399.pdf#page=47)

The GPX files had right-hand finger labels on 6 of 184 attacks in Brouwer No. 3 and 12 of 210 in No. 6. No. 3 in GP5 had zero labels on 130 attacks. None of these imports marked pick strokes. A control that adds finger labels and then adds pick strokes to identical notes confirms the production grade stays the same. Sparse or missing marks give weak evidence of how a player actually attacks the strings.

| Work | Within-bar transitions to a disjoint set of strings | Transitions skipping at least one string | Treble onsets over a held bass note |
| --- | ---: | ---: | ---: |
| Carulli, Andantino | 91% | 32% | 45 |
| Sor, Leçon in C | 77% | 26% | 0 |
| Brouwer No. 6 · GPX | 100% | 31% | 96 |
| Brouwer No. 3 · GPX | 65% | 64% | 97 |
| Brouwer No. 3 · GP5 | 66% | 64% | 40 |

The counts use successive attacked string sets within each written bar. A skip means even the nearest pair of strings has at least one string between them. The held-bass count uses the earlier bass attacks' modeled releases. These measures describe the tab layout and overlap and do not identify a player's fingers or pick.

I also tried flagging any bar with at least eight onsets and skips on at least half its successive transitions. At 60 BPM this kept Brouwer No. 3 Intermediate in both encodings (GPX bars 1–13, GP5 bars 1–12), but it also raised the Andantino to Intermediate (bars 7, 13–14) and still let Brouwer No. 6 grade Beginner. The share of crossings alone is also a poor match for these bands, since the Andantino changes strings on a greater share of transitions than No. 3. Keep these measurements advisory until players annotate the actual right-hand pattern, voicing and performance tempo.

Carulli's Waltz remained Beginner with no flags at 100 BPM. All five original controls retained the same grades and flags in both models and the skip check at 60 BPM. The four-fretted-note and large-shift controls were Intermediate at bar 1. The lightly fretted four-note control was Beginner without flags. The full barre and fast melody were Advanced at bar 1. Both Villa-Lobos controls remained Advanced. The model reduced their flagged bars from 35 to 31 for No. 8 and from 34 to 10 for No. 5.

## Hand-position rule in production

Richard approved counting shifts by four-fret hand position on 2026-12-21, after an audit of five popular songs. The implementation restarts at each bar, as in the first pilot, because the limits are per bar. Under the old rule, 681 of 867 Beginner bars flagged for shifts had all their fretted notes within four adjacent frets. The grader and the re-fingering search now share the new rule.

- **Published works.** Grades matched the first pilot's hand-position column on the six pieces rerun. Both Brouwer No. 3 files now grade Beginner, below their published Intermediate level. Sor's lesson was not rerun.
- **Popular songs.** The five files have 26 playable tracks. Tracks graded Beginner rose from 0 to 3, Intermediate from 1 to 4, and Advanced fell from 25 to 19. The first two guitar parts of "Every Breath You Take" are among the new Beginner grades, which a guitarist should confirm.
- **Limits.** The rule doesn't count a move that happens across a barline, and it ignores tempo and finger assignments.

## Advisory picking selector pilot

The browser offers Fingerstyle, Flatpicking, Hybrid picking and Unspecified. The choice is local to the selected track in the open file. It changes the practice tip and leaves scoring, arrangement generation and playback with the existing engine. The advisory lists bars in the displayed version that contain attacks on separated strings of one tablature staff at the same playback tick. It skips tie continuations, grace notes, dead notes and marked brushes or rasgueado. The list is a score observation that can be interpreted differently for each style.

I loaded the same eight scores under all three styles in local Chrome through Playwright MCP. Each of the 24 selections showed its corresponding tip and retained the original grade, grade-setting bars and targets. Additional checks verified the same rendered arrangement while switching styles, Unspecified on replacement, and per-track choices in a two-track file. Vitest verified attacks spanning two voices and the exclusions for ties and brushed notes.

| Complete tab or control | Quarter-note BPM used | Peak onsets/sec | Grade in all three styles | Grade-setting bars | Separated-string advice bars |
| --- | ---: | ---: | --- | --- | --- |
| Single-string quarter notes | 60 | 1.00 | Beginner | None | None |
| Simultaneous bass and treble | 60 | 1.00 | Beginner | None | 1 |
| Two-string alternation, slow | 60 | 2.00 | Beginner | None | None |
| Same two-string alternation, fast | 180 | 6.00 | Beginner | None | None |
| Carulli, Andantino | 60 (trial) | 4.00 | Advanced | 9, 11, 15 | 1–4, 8, 15 |
| Brouwer No. 3 (GPX) | 200 (file) | 6.67 | Intermediate | 1–4, 7–12 | None |
| Brouwer No. 3 (GP5) | 200 (file) | 6.67 | Advanced | 1, 3, 7, 9, 11 | None |
| Brouwer No. 7 (GPX, held out) | 220 (file) | 7.33 | Intermediate | 1–5, 8–9, 12–18, 21–25 | 6, 10, 19–20, 26 |

For the simultaneous pair, fingerstyle advice suggests coordinated fingers, flatpicking advice calls out the stagger from a sweep, and hybrid advice suggests coordinating the pick with a free finger. The slow and fast controls had the same notes and string assignments. Their measured onset rates differed by a factor of three, but neither has a simultaneous attack across separated strings. The absence of an advisory bar in either Brouwer No. 3 file also illustrates the detector's scope. Its repeated string changes and picking demands need other evidence.

The technical pilot verifies the app's behavior. An independent review would check whether the bands and flagged bars match the work a guitarist actually has to do with a particular tab, tempo, and picking method. Published repertoire grades give a whole-piece reference for this comparison. They may use a different edition or fingering, and they give no per-bar or picking-style labels for these files.

### Player check without a teacher

1. At 60 BPM, play the open low and high E strings together on beat one, then rest for three beats. Try thumb and finger, a flatpick alone, and pick plus finger. Record whether both notes sounded on beat one as written or whether you rolled the notes. A sweep reaches the two strings at different times. That is a timing observation for the sweep, and the player trial can show whether the player needs it.
2. Alternate those same two open strings for eight eighth notes at 60 BPM, then at 180 BPM. Use the same picking method at both tempos. Log whether you can keep the written rhythm and sound both strings cleanly. Repeat with another method you already play if available.
3. If the controls are useful, try the exact repertoire tabs and tempos in the table. Compare both Brouwer No. 3 encodings as one composition, and keep No. 7 for a later check after any rule proposal. Have players record their observations before seeing the app's grades. Use the published band as context for the whole piece and log the exact edition, tempo, picking method, and troublesome bars for each trial.

For each attempt, record the score or control, version, BPM, picking method, bar, and outcome (clean as written, played with a timing or fingering change, could not play cleanly, or skipped). A short recording can help check an uncertain onset. Treat results as observations about the participating player. General difficulty bands need evidence across players and held-out pieces. No player results have been collected for this check yet.

## Fidelity and workflow checks

The engine protects the highest pitched non-grace attack at each onset and follows its ties. It compares the protected notes directly with the import for sounding pitch, written and playback onset and duration, release, tie links, dynamics and accents. It checks every retained attack for a matching source pitch, onset, voice, dynamics and accent. It also compares bar start and duration, meter, swing, pickups, repeats, endings and per-voice tick totals. These checks can detect wrong pitches, displaced attacks and measures that still have the right total duration but a different meter.

Ornament and grace removal, same-pitch re-fingering and capo changes, dropping lower chord tones, and merging eligible accompaniment around its existing onsets are intentional edits. A main note tied only to a removed grace note may begin sounding at its original main-note onset. The arrangement can keep difficult melody notes and report their bar. If accompaniment covers the protected melody, the app flags it for review. When pitch or structural validation fails, the app shows the error before displaying the arrangement.

| Engine workflow test | Original | Targets and measured results | Fidelity checks exercised |
| --- | --- | --- | --- |
| First-position quarter-note melody | Beginner | None | No arrangement runs. |
| Sustained chord on four fretted strings | Intermediate | Beginner → Beginner | Lower tones may be removed. The melody pitch, onset, release and bar length are checked. |
| Capo Study | Advanced | Beginner → Beginner. Intermediate → Beginner. | Same sounding pitch and attack timing after re-fingering, including the six-note chord and its tie. The existing Capo Study tests compare MIDI attacks. |
| One short burst of thirty-second-note melody in four otherwise simple measures | Advanced | Beginner → Advanced. Intermediate → Advanced. Both flag bar 3. | The fast melody retains its pitches and timing. The requested targets remain out of reach under the approved rules. |

Grace Study and Rhythm Study separately check MIDI attacks and rhythm changes. Timing Study covers pickup, tuplets, multiple voices and repeat endings. Run `pnpm test` to repeat the engine checks.

## Independent review

Independent teachers can supply full-piece bands, difficult bars, and tempo guidance. Fixed-tempo player trials can start that investigation while teacher access is unavailable. Use Brouwer Nos. 3 and 6 and Carulli's Andantino to check right-hand speed, independent voices and cross-bar movement before letting estimated hand positions determine grades. Include strummed acoustic and electric examples in broader calibration.

Listeners can also check for melody recognition, bass and phrase balance, and accents in the arranged versions. The highest attack heuristic can mistake an arpeggio note for the tune or miss a melody carried in a lower voice. The timing and pitch checks verify the chosen notes and structure. Musical identity still needs listening.

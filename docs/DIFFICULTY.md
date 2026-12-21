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
| Rhythm and speed | Peak attacks in any half-open quarter-note window anchored at the bar start. Beginner allows 3, Intermediate 8. Ties count at the initial attack. Beginner counts an approved open-chord strum as one attack and Intermediate counts its individual tones. The shortest attacked subdivision is an eighth or sixteenth respectively, accounting for tuplets. Grace attacks use their playback subdivision. Tempo, accents between beats and irregular meter do not have separate limits. |
| Voicing and coordination | Peak simultaneously sounding notes across tab voices, including held notes. Beginner allows 3 and Intermediate 4. Both allow a listed open shape when it sounds alone. This estimates left-hand and voice demands. Independent thumb work, cross-string picking and right-hand patterns need separate evidence. |
| Reach and movement | Peak simultaneous positive-fret span of 3 or 4 frets and at most 1 or 3 changes of lowest sounding positive fret per bar. Open-only attacks leave the position unchanged. Range, distance and speed of a leap, and cross-bar jumps have no independent penalty. A large pitch interval may play easily across open strings. |
| Techniques and reading | Beginner permits basic attacks and ties. Intermediate adds hammer-ons, pull-offs, slides and vibrato, and allows a partial barre across at most 3 strings. Full barres exceed both profiles. Barre checks rely on tab markings or chord diagrams. Key signatures, accidentals, changing meters and navigational complexity receive no standalone score. |

The [SPEC](SPEC.md#difficulty-definitions) defines the thresholds and exceptions. They are project choices. There are no weights or averages. The lowest profile that passes every bar sets the grade. One Intermediate violation in a mostly Beginner track can make the track Advanced, with that bar shown as the reason. This reflects a practice goal of playing through the entire piece. A Beginner grade can coexist with a failed Intermediate attack check on closely spaced approved open strums because the two profiles count those attacks differently. An arrangement therefore also checks its requested profile directly.

## Published repertoire checks

I transcribed the indicated bars from the Mutopia editions into local alphaTex in standard tuning, merging duplicate attacks where two written voices indicate the same sounding note. I ran the engine grade and measured the reasons. Only the Carulli test included all written bars. These are edition- and fingering-dependent comparisons using the reference bands above. The calibration transcriptions stay outside the checked-in fixtures.

| Piece and score source | Published level | Measured grade |
| --- | --- | --- |
| Carulli, Waltz in G, Op. 241 No. 4, all 32 written bars. [Mutopia edition](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1660) | [RCM Level 1](https://rcmusic-production-strapi-media.s3.ca-central-1.amazonaws.com/s47_guitarsyllabus_online_2018_f_45cefee42b.pdf#page=14), mapped to Beginner | **Intermediate.** Bars 1, 5 and 24 have four attacks in a quarter-note window. Bar 24 also sounds four notes together. Peak fret span is two and the shortest attacks are eighth notes. This is a false elevation against the reference mapping. |
| Sor, Study in B minor, Op. 35 No. 22, bars 1–4. [Mutopia edition](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1850) | [RCM Level 6](https://rcmusic-production-strapi-media.s3.ca-central-1.amazonaws.com/s47_guitarsyllabus_online_2018_f_45cefee42b.pdf#page=41), mapped to Intermediate | **Intermediate.** Bar 3 has two measured changes of fretting position. The excerpt supports the reference band. Werner points to balance and shaping over the arpeggios, neither of which the grade measures. [Werner's lesson](https://www.thisisclassicalguitar.com/lesson-study-in-b-minor-no-22-op-35-by-sor/) |
| Sor, Study in D minor, Op. 35 No. 16, bars 1–2. [Mutopia edition](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=1953) | [RCM Level 8](https://rcmusic-production-strapi-media.s3.ca-central-1.amazonaws.com/s47_guitarsyllabus_online_2018_f_45cefee42b.pdf#page=55), mapped to Advanced | **Advanced.** The opening grace attacks and four measured position changes in the first playback bar exceed Intermediate. The excerpt supports the reference band. |

## Fidelity and workflow checks

The engine protects the highest pitched non-grace attack at each onset and follows its ties. It compares the protected notes directly with the import for sounding pitch, written and playback onset and duration, release, tie links, dynamics and accents. It checks every retained attack for a matching source pitch, onset, voice, dynamics and accent. It also compares bar start and duration, meter, swing, pickups, repeats, endings and per-voice tick totals. These checks can detect wrong pitches, displaced attacks and measures that still have the right total duration but a different meter.

Ornament and grace removal, same-pitch re-fingering and capo changes, dropping lower chord tones, and merging eligible accompaniment around its existing onsets are intentional edits. A main note tied only to a removed grace note may begin sounding at its original main-note onset. The arrangement can keep difficult melody notes and report their bar. If accompaniment covers the protected melody, the app flags it for review. When pitch or structural validation fails, the app shows the error before displaying the arrangement.

| Engine workflow test | Original | Targets and measured results | Fidelity checks exercised |
| --- | --- | --- | --- |
| First-position quarter-note melody | Beginner | None | No arrangement runs. |
| Four-note sustained chord | Intermediate | Beginner → Beginner | Lower tones may be removed. The melody pitch, onset, release and bar length are checked. |
| Capo Study | Advanced | Beginner → Beginner. Intermediate → Beginner. | Same sounding pitch and attack timing after re-fingering, including the six-note chord and its tie. The existing Capo Study tests compare MIDI attacks. |
| One short burst of thirty-second-note melody in four otherwise simple measures | Advanced | Beginner → Advanced. Intermediate → Advanced. Both flag bar 3. | The fast melody retains its pitches and timing. The requested targets remain out of reach under the approved rules. |

Grace Study and Rhythm Study separately check MIDI attacks and rhythm changes. Timing Study covers pickup, tuplets, multiple voices and repeat endings. Run `pnpm test` to repeat the engine checks.

## Teacher review

1. **Keep the approved limits.** This gives predictable whole-track practice ceilings and retains the Carulli mismatch.
2. **Pilot advisory measurements with a teacher.** This is the recommended next decision. Ask for full-piece labels in classical, acoustic strumming and electric tab. Compare attacks grouped by rhythmic event, tempo-adjusted rates, reach across bar boundaries, meter, cross-string picking and independent voices against those labels. Include Carulli's waltz and the two Sor studies. Test whether the learner can isolate one hard bar and still use the rest of a practice arrangement.
3. **Revise the thresholds and technique lists.** Use teacher-labelled scores to decide whether to relax the four-tone case, change the unequal treatment of open-chord attacks, or qualify reports that escalate on one short passage.

A teacher should also listen for melody recognition, bass and phrase balance, and accents in the arranged versions. The highest attack heuristic can mistake an arpeggio note for the tune or miss a melody carried in a lower voice. The timing and pitch checks verify the chosen notes and structure. Musical identity still needs listening.

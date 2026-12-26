# Simplification engine

The engine is a framework-free TypeScript package with alphaTab as a model dependency. `arrange(original, trackIndex, level)` returns the input object at level 3. For levels 1 and 2 it clones the score using alphaTab's model converter, validates the clone, then runs enabled rules against the selected track in order. Each rule is followed by timing validation before returning a result.

## Passage scoring

`planArrangements(track)` grades the selected imported track with `gradeTrack(track)` and returns its eligible targets. The browser calls `arrange` for the selected target. Both the original and the finalized output use the same profiles. Grade reasons identify the bars that exceed the next lower profile. See the [difficulty audit](DIFFICULTY.md) for the research, thresholds, and calibration.

`measurePassage(track)` reports peak fret span, chord size, attacks per quarter-note window, position shifts and barre width, plus the shortest attacked subdivision and the bars where each technique appears. Locations use one-based printed bar order. Measure the original and arrangement with the same function. The approved difficulty profiles are separate from the measurements.

The pass measures overlapping musical intervals across tablature voices and staves, including tied continuations and let-ring holds. It counts the attack only at the beginning of a tie. A tied note stays sounding until its last tied continuation ends, even under other beats in the same voice. A grace beat before a bar is assigned to its playback window. A grace beat before the score begins counts in the first window. Position shifts track the four-fret hand positions that reach every fretted note since the last shift, and count a shift when none is left. A wider stretch uses its lowest fret as the position. The range restarts at each bar. Re-fingering uses the same rule but carries the hand across bars. The shortest subdivision uses notated ticks adjusted for tuplets and excludes the extension from dots. Grace subdivisions use their playback duration. Barre width comes from full or half markings and chord diagrams. Unmarked fingerings have no declared barre width.

`measurePassage(track, 1)` counts one Beginner attack per distinct playback onset across voices. Intermediate counts a chord shape once and each other attacked tone. The reported chord size counts all sounding notes. Beginner validation also permits four sounding notes on distinct strings of one staff with at most two fretted. Capo search and local chord reduction use the same condition. `isChordShape` tells a held chord from picked notes: four or more notes in one beat, or three on neighboring strings. Both arranged levels exempt an easy chord shape sounding by itself from the chord-size limit, including tied continuations. A shape is easy when it frets at most `chordFingers` strings, or is the G shape `320033`.

## Rule order

| Order | Rule                             | Scope                                                                                                                                                                                                                                                            |
| ----- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Drop ornaments and grace notes   | Levels 1 and 2 clear turns and mordents and remove grace notes. Silent slots preserve the original beat positions and borrowed playback time. A grace note under a ringing let-ring note stays and is flagged, because its silent slot would cut the ring short. |
| 2     | Search capo and fingerings       | Try a full-pitch arrangement first so a capo can preserve an entire chord by replacing a barre.                                                                                                                                                                  |
| 3     | Reduce chords and wide stretches | If the search finds no feasible path, try equivalent pitches locally and prefer root, fifth and octave when trimming accompaniment. Preserve melody candidates and every chord shape. Retry the search after a local edit.                                       |
| 4     | Simplify accompaniment rhythm    | Merge eligible short accompaniment and rests within an eighth-note cell for Beginner or a sixteenth-note cell for Intermediate. Repeated strums of one chord shape are accompaniment. Keep melody onsets, durations, pitches and ties.                           |
| 5     | Validate melody and difficulty   | Compare the protected melody before and after voicing and rhythm changes. Flag bars that exceed the selected level or have accompaniment sounding above the melody.                                                                                              |

With the fourth argument set, `arrange` first removes fast notes from every voice of the selected track. It keeps the first attack of each cell that is too fast for the target and holds it. Muted hits before the first pitched attack become rests, and that attack keeps its original onset, so the bar can stay flagged for short notes. Later melody checks compare with that thinned track. Timing and every retained attack are still checked against the import.

With the fifth argument set, `arrange` runs `easeChords` before every other rule. It names each strum from its pitch classes, scores each capo from 0 to 5 and the imported one by how many strums get a basic shape, then rewrites the strums. With the sixth argument set, it also joins repeats into one held chord with ties. It leaves bars with more than one sounding voice alone, and any chord with a linked note or tied to one. Picked notes and strum onsets are compared with the import, and later checks use the eased track as their reference.

`arrange` returns `melodyCandidates` as a read-only set of note references from the returned track. It selects the highest sounding pitch among fretted or open-string attacks at each written onset across voices, with score order breaking equal-pitch ties. It skips grace notes and dead notes and carries candidate annotations through ties. The annotations do not change pitch, notation, or playback. The rhythm pass and the final melody check leave out candidates that belong to a chord shape.

Chord size and fret span are solved together at attacks across voices to decide which notes to drop. The next search picks the strings. A tied note keeps one string. Available positions use the imported tuning and a 24-fret baseline, extended to the highest fret already used on the staff. Changed chord diagrams are hidden while their names remain. Chord reduction leaves at least the top note of each beat under a ringing let-ring note. The timing check runs on the rebuilt score. The moved-note count compares final strings and frets with the import, so a note counts once.

## Re-fingering

The search uses dynamic programming over successive attacks across voices. Each state keeps the hand position, when the hand last fretted something, the frets under the fingers, the last strings played, and the assignments for notes still sounding at the next attack. Each pitch determines its fret for a given string and capo. The search keeps the cheapest states after each attack, so dense scores stay fast.

A path costs more for:

- **Moving the hand.** The cost grows with the distance and shrinks with the time since the last fretted note, read from the tempo map. Open strings and rests give time, and bar lines don't matter. One fret further is nearly free.
- **High frets.** The cost grows with the square of the fret, twice as fast for Beginner. A capo adds a little, because the hand is still up the neck.
- **Wide stretches.** Notes held together cost extra above a comfortable width in millimeters, which allows more frets higher up the neck.
- **New finger placements, string changes and skipped strings.**
- **Repeating a note on another string, or changing shape between chords that move in parallel.**
- **Leaving the imported string.** This keeps a written fingering that is just as easy.

Notes in a chord shape move together, and only when every fret changes by the same amount. The two ends of a hammer-on, pull-off or slide share a string, and no other note may use that string in between. The same holds for a ringing note and the note that cuts it off, so every ring keeps its length. If one note in such a chain can't move, none do. One note written in two voices counts as one.

The first search is strict. It fails when a chord size, fret span or barre limit can't be met. A changed capo has to pay a cost per attack and also meet the position-shift limit. At Intermediate, `isBarreShape` lets a marked or unmarked E or A shape barre through the grader and both searches. If the strict search fails, the local pass drops accompaniment notes and the strict search runs again. If it still fails, a second kind of search runs at the imported capo. There a stretch over the limit is only very expensive, and the imported fingering is always one of the choices, so it always finds a path.

## Rhythm and final validation

The rhythm pass merges straight, contiguous short beats that fill a complete grid cell in a voice. It can sustain an on-grid accompaniment attack through repeated tones or a rest, or leave a cell silent when it starts with a rest and only contains eligible accompaniment. It protects melody candidates, ties, tuplets, swing and technique-sensitive material. Extending accompaniment through a rest requires that no intervening attack in another voice on the same staff needs that space.

The engine compares protected melody pitch, bar and voice, display and playback ticks, release, ties, dynamics and accents against the imported track. Grace notes can be removed. A main note tied only from a removed grace note can attack at its original main-note onset. The engine checks that every retained attack matches an original pitch, position in time, voice and accent. Final warnings report the applicable voicing limits, attacks per quarter, shortest attacked subdivision, disallowed techniques and cases where sounding accompaniment covers the melody. A separate minimum for melody attacks lets a warning identify fast melody that kept its timing.

## Timing and listening

The validator compares master-bar count, start, duration, meter, swing, pickup and repeat structure, and each track/staff/bar/voice's summed display and playback ticks. Per-bar and voice checks catch changes that cancel at score level. Timing Study covers the pickup, triplets, two voices, a tie, and alternate repeat endings. Grace Study checks exact beat timing and MIDI attacks when removing leading, cross-bar, and on-beat grace notes.

Rhythm Study checks melody MIDI attacks and releases, a tie and per-voice timing with simplified bass. Run `pnpm test` for engine checks and `pnpm fixture:gp rhythm-study` to derive its GP7 file. Run `pnpm fixture:gp` for Ornament Study or pass `grace-study`, `voicing-study` or `capo-study` for the other listening fixtures. Log a Richard listening check for every rule output and name the source fixture or song under **Blockers / needs Richard** in the local, git-excluded PROGRESS.md.

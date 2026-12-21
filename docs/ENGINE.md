# Simplification engine

The engine is a framework-free TypeScript package with alphaTab as a model dependency. `arrange(original, trackIndex, level)` returns the input object at level 3. For levels 1 and 2 it clones the score using alphaTab's model converter, validates the clone, then runs enabled rules against the selected track in order. Each rule is followed by timing validation before returning a result.

## Passage scoring

`measurePassage(track)` reports peak fret span, chord size, attacks per quarter-note window, position shifts and barre width, plus the shortest attacked subdivision and the bars where each technique appears. Locations use one-based printed bar order. Measure the original and arrangement with the same function. The approved difficulty profiles are separate from the measurements.

The pass measures overlapping musical intervals across tablature voices and staves, including tied continuations and let-ring holds. It counts the attack only at the beginning of a tie. A grace beat before a bar is assigned to its playback window. A grace beat before the score begins counts in the first window. A position is the lowest positive fret sounding at a fretted attack. The shortest subdivision uses notated ticks adjusted for tuplets and excludes the extension from dots. Grace subdivisions use their playback duration. Barre width comes from full or half markings and chord diagrams. Unmarked fingerings have no declared barre width.

`measurePassage(track, 1)` counts each approved open-chord strum as one Beginner attack. Intermediate counts each attacked tone. The reported chord size counts all sounding notes. Both arranged levels exempt an approved open shape sounding by itself from the chord-size limit, including tied continuations. Its strings and frets stay fixed if another voice overlaps.

## Rule order

| Order | Rule                                                | Scope                                                                                                                                                                  |
| ----- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Drop ornaments and grace notes                      | Levels 1 and 2 clear turns and mordents and remove grace notes. Silent slots preserve the original beat positions and borrowed playback time.                          |
| 2     | Search capo and fingerings                          | Try a full-pitch arrangement first so a capo can preserve an entire chord by replacing a barre. |
| 3     | Reduce chords and wide stretches                    | If the search finds no feasible path, try equivalent pitches locally and prefer root, fifth and octave when trimming accompaniment. Preserve melody candidates and approved open shapes. Retry the search after a local edit. |
| 4     | Simplify rhythm from sixteenths to eighths          | Planned. Replace or merge events on-grid while preserving each bar and voice duration. |
| 5     | Keep melody on top                                  | Candidate annotation is implemented. Final melody and voicing validation is planned. |

`arrange` returns `melodyCandidates` as a read-only set of note references from the returned track. It selects the highest sounding pitch among fretted or open-string attacks at each written onset across voices, with score order breaking equal-pitch ties. It skips grace notes and dead notes and carries candidate annotations through ties. The annotations do not change pitch, notation, or playback.

Chord size and fret span are solved together at attacks across voices. Keep a single string assignment through a tie and leave existing sustained fingerings in place. Available positions use the imported tuning and a 24-fret baseline, extended to the highest fret already used on the staff. Changed chord diagrams are hidden while their names remain. The timing check runs on the rebuilt score.

## Re-fingering

The global pass uses dynamic programming over successive attacks across voices. Each state keeps the hand position, shifts used in the bar, recent strings, and assignments for notes still sounding at the next attack. Each pitch determines its fret for a given string and capo. The search enforces unique strings per staff, stable held and tied notes, and the level's chord size, fret span, barre and position-shift limits. Fret effort, stretches, hand movement and string changes contribute to path cost. Ties prefer the imported capo and then the lower fret. The engine keeps technique-sensitive fingerings fixed and bounds the search for dense scores. If no full path is found it uses the local pass and flags remaining voicing violations. Rhythm and technique certification are part of final validation.

## Timing and listening

The validator compares master-bar count, start and duration and each track/staff/bar/voice's summed display and playback ticks. Per-bar and voice checks catch changes that cancel at score level. Timing Study covers the pickup, triplets, two voices, a tie, and alternate repeat endings. Grace Study checks exact beat timing and MIDI attacks when removing leading, cross-bar, and on-beat grace notes.

Run `pnpm test` for engine checks. Run `pnpm fixture:gp` for Ornament Study, `pnpm fixture:gp grace-study` for Grace Study, `pnpm fixture:gp voicing-study` for Voicing Study, or `pnpm fixture:gp capo-study` for Capo Study. Log a Richard listening check for every rule output and name the source fixture or song under **Blockers / needs Richard** in PROGRESS.md.

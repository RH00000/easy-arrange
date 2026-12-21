# Simplification engine

The engine is a framework-free TypeScript package with alphaTab as a model dependency. `arrange(original, trackIndex, level)` returns the input object at level 3. For levels 1 and 2 it clones the score using alphaTab's model converter, validates the clone, then runs enabled rules against the selected track in order. Each rule is followed by timing validation before returning a result.

## Passage scoring

`measurePassage(track)` reports peak fret span, chord size, attacks per quarter-note window, position shifts and barre width, plus the shortest attacked subdivision and the bars where each technique appears. Locations use one-based printed bar order. Measure the original and arrangement with the same function. The approved difficulty profiles are separate from the measurements.

The pass measures overlapping musical intervals across tablature voices and staves, including tied continuations and let-ring holds. It counts the attack only at the beginning of a tie. A grace beat before a bar is assigned to its playback window. A grace beat before the score begins counts in the first window. A position is the lowest positive fret sounding at a fretted attack. The shortest subdivision uses notated ticks adjusted for tuplets and excludes the extension from dots. Grace subdivisions use their playback duration. Barre width comes from full or half markings and chord diagrams. Unmarked fingerings have no declared barre width.

## Rule order

| Order | Rule                                                | Scope                                                                                                                                         |
| ----- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Drop ornaments and grace notes                      | Levels 1 and 2 clear turns and mordents and remove grace notes. Silent slots preserve the original beat positions and borrowed playback time. |
| 2     | Reduce chords to root, fifth and octave             | Planned. Use chord context, retain a melody note when possible, and avoid changing sounding duration.                                         |
| 3     | Choose a capo to turn barre shapes into open shapes | Planned. Evaluate allowed capo positions without changing sounding pitch unless approved in SPEC.                                             |
| 4     | Remove stretches beyond the level's fret span       | Planned. Try equivalent string positions first and respect the approved melody policy.                                                        |
| 5     | Simplify rhythm from sixteenths to eighths          | Planned. Replace or merge events on-grid while preserving each bar and voice duration.                                                        |
| 6     | Keep melody on top                                  | Candidate annotation is implemented. Final melody and voicing validation is planned.                                                          |

`arrange` returns `melodyCandidates` as a read-only set of note references from the returned track. It selects the highest sounding pitch among fretted or open-string attacks at each written onset across voices, with score order breaking equal-pitch ties. It skips grace notes and dead notes and carries candidate annotations through ties. The annotations do not change pitch, notation, or playback.

Rules that alter the melody depend on the open melody decision. Prefer small rules with original alphaTex fixtures for both ordinary cases and edge cases. After a rule changes duration fields, recompute derived timing before validation using alphaTab's documented finalization semantics.

## Re-fingering

Use dynamic programming over feasible string/fret assignments and hand positions for successive attacks. Enforce unique strings for simultaneous tones, approved span and barre limits, and stable positions for held and tied notes. Cost transitions by hand movement and string changes, then backtrack the lowest-cost valid path with deterministic tie breaking. Preserve pitch and duration. Report an infeasible level if no candidate survives after approved reductions.

## Timing and listening

The validator compares master-bar count, start and duration and each track/staff/bar/voice's summed display and playback ticks. Per-bar and voice checks catch changes that cancel at score level. Timing Study covers the pickup, triplets, two voices, a tie, and alternate repeat endings. Grace Study checks exact beat timing and MIDI attacks when removing leading, cross-bar, and on-beat grace notes.

Run `pnpm test` for engine checks. Run `pnpm fixture:gp` for Ornament Study or `pnpm fixture:gp grace-study` for Grace Study. Log a Richard listening check for every rule output and name the source fixture or song under **Blockers / needs Richard** in PROGRESS.md.

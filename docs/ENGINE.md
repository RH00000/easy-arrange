# Simplification engine

The engine is a framework-free TypeScript package with alphaTab as a model dependency. `arrange(original, trackIndex, level)` returns the input object at level 3. For levels 1 and 2 it clones the score using alphaTab's model converter, validates the clone, then runs enabled rules against the selected track in order. Each rule is followed by timing validation before returning a result.

## Passage scoring

Planned inputs are per-event fret span and chord size, attacks per quarter-note window, fretting position shifts per bar, barre width, and techniques used. Use SPEC definitions. Report the maximum for each metric as well as the bars responsible. Evaluate both the original and the final arrangement. Keep difficulty profiles separate from score statistics so a failed limit is explainable.

## Rule order

| Order | Rule                                                | Scope                                                                                                                                                  |
| ----- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1     | Drop ornaments and grace notes                      | Levels 1 and 2 in the working slice clear alphaTab's note ornaments (turns and mordents). Removing grace beats and preserving their timing is pending. |
| 2     | Reduce chords to root, fifth and octave             | Planned. Use chord context, retain a melody note when possible, and avoid changing sounding duration.                                                  |
| 3     | Choose a capo to turn barre shapes into open shapes | Planned. Evaluate allowed capo positions without changing sounding pitch unless approved in SPEC.                                                      |
| 4     | Remove stretches beyond the level's fret span       | Planned. Try equivalent string positions first and respect the approved melody policy.                                                                 |
| 5     | Simplify rhythm from sixteenths to eighths          | Planned. Replace or merge events on-grid while preserving each bar and voice duration.                                                                 |
| 6     | Keep melody on top                                  | Planned. Tag candidate melody notes before running destructive rules and check the resulting voicing at the end.                                       |

Activation beyond the ornament slice depends on the approved difficulty and melody decisions. Prefer small rules with original alphaTex fixtures for both ordinary cases and edge cases. After a rule changes duration fields, recompute derived timing before validation using alphaTab's documented finalization semantics.

## Re-fingering

Use dynamic programming over feasible string/fret assignments and hand positions for successive attacks. Enforce unique strings for simultaneous tones, approved span and barre limits, and stable positions for held and tied notes. Cost transitions by hand movement and string changes, then backtrack the lowest-cost valid path with deterministic tie breaking. Preserve pitch and duration. Report an infeasible level if no candidate survives after approved reductions.

## Timing and listening

The validator compares master-bar count, start and duration and each track/staff/bar/voice's summed display and playback ticks. Per-bar and voice checks catch changes that cancel at score level. Future rhythm and grace rules need fixtures for pickups, empty bars, multiple voices, tuplets and repeats.

Run `pnpm test` for engine checks and `pnpm fixture:gp` to derive the local browser-upload fixture. Log a Richard listening check for every rule output and name the source fixture or song under **Blockers / needs Richard** in PROGRESS.md.

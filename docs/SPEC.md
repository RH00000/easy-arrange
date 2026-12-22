# Easy Arrange product specification

Easy Arrange helps guitarists turn a tab they already have into a practice arrangement at a level they can play. The target user is a beginner or intermediate guitarist working through a song on a desktop browser.

## F1 · Import

- **Flow:** Choose or drop a local Guitar Pro (.gp3, .gp4, .gp5, .gpx, .gp) or MusicXML (.musicxml, .xml, .mxl) score. Read and parse it in the browser, then show the first eligible track. A file can be dropped anywhere on the page.
- **Limits and edge cases:** V1 caps are 10 MiB on disk, 1,000 master bars, and 64 tracks. A track is eligible if it has a non-percussion tablature staff with at least one playable string/fret assignment. Alternate tunings and different string counts are allowed. MusicXML needs tablature with explicit tuning and string/fret assignments. Reject empty files, unsupported extensions, malformed scores and scores with no usable guitar tablature with actionable messages. Keep the previous score if a replacement fails.
- **Acceptance:** Each listed format opens from a known-good file. Corrupt, oversized and unsupported files display errors. DevTools shows zero requests carrying the filename, file contents or parsed score.

## F2 · Track and difficulty

- **Flow:** Grade the selected guitar track as Beginner, Intermediate or Advanced before generating an arrangement. A Beginner original has no target, an Intermediate original offers Beginner, and an Advanced original offers Beginner and Intermediate. Generate the selected target from the imported score. Use the same selected track in both views.
- **Picking style:** Offer Unspecified, Fingerstyle, Flatpicking and Hybrid picking as practice guidance for the selected track. Default to Unspecified on each new import. Retain choices per track while that file is open. Show style-specific advice and identify bars with unbrushed attacks at the same playback onset on separated strings of one tablature staff.
- **Edge cases:** Duplicate or empty names remain distinguishable. Percussion and tracks without playable guitar notation follow F1. Switches always arrange from the imported score.
- **Acceptance:** The Original view uses the identical imported model. Show the original's grade and the bars that exceed the next lower profile. Show the arrangement's measured grade and any failed target checks. Switching picking style updates the practice guidance and preserves grades, grade reasons, targets and the displayed score. A warm level change renders in under 2 seconds on the agreed desktop benchmark with a representative four-minute song.

The level-switch benchmark uses desktop Chrome on Richard's Windows machine and the original [Level Switch Study](../packages/engine/fixtures/level-switch-study.alphatex). Its 80 written bars in 4/4 at 80 BPM include arpeggios, chords, upper-position passages, and full barres. The production preview displays a 4:00 playback duration and offers both targets.

### Difficulty definitions

| Metric                                                                        | 1 · Beginner                                            | 2 · Intermediate                                                   | 3 · Advanced |
| ----------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------ | ------------ |
| Simultaneous positive fret span (highest minus lowest, ignoring open strings) | ≤ 3                                                     | ≤ 4                                                                | As imported  |
| Attacks per quarter-note beat, including grace attacks                        | ≤ 3 distinct playback onsets                                      | ≤ 8, counting each chord tone                                      | As imported  |
| Chord size (simultaneous sounding notes across voices)                        | ≤ 3, or 4 on distinct strings of one staff with ≤ 2 fretted, or an approved open chord sounding alone | ≤ 4, except an approved open chord sounding alone                   | As imported  |
| Fretting position shifts per bar                                              | ≤ 1                                                     | ≤ 3                                                                | As imported  |
| Barres                                                                        | None                                                    | Partial, covering ≤ 3 strings                                      | As imported  |
| Techniques                                                                    | Ordinary fretted/open notes, chords, rests and ties     | Beginner techniques plus hammer-ons, pull-offs, slides and vibrato | As imported  |
| Shortest attacked subdivision                                                 | Eighth note                                             | Sixteenth note                                                     | As imported  |

Measure attack density in half-open quarter-note windows from the start of each bar using all voices. Ties count only at the initial attack. Count a position shift only when the sounding fretted notes leave the four-fret hand position shared by the earlier fretted attacks since the last shift. Start again at each bar and ignore open-only events. Notes held by ties count as sounding until the last tied note ends. The player reports the simplification it applies. Full difficulty certification requires final validation.

Assign Beginner if every bar passes Beginner. Otherwise assign Intermediate if every bar passes Intermediate, or Advanced if any Intermediate limit fails. Use the same profiles to regrade arrangements. A target is a ceiling. An arrangement also has to pass the requested profile's own checks. See the [difficulty audit](DIFFICULTY.md) for the sources, interpretation, and calibration results.

Both arranged levels preserve the same common open shapes in standard six-string tuning. Read from low E to high E, they are A `x02220`, Am `x02210`, C `x32010`, D `xx0232`, Dm `xx0231`, E `022100`, Em `022000`, and G `320003` or `320033`. Match the attacked strings and frets in one beat with no marked barre, including shapes formed by replacing a barre with a capo. Open strings are `0` and skipped strings are `x`. When another note overlaps the shape, check all sounding notes against the target profile, including Beginner's four-string allowance. Preserve the approved open shape and flag the bar if the overlap still exceeds the level's chord size or fret span.

## F3 · Simplification engine

- **Flow:** Score the passage, run ordered level-specific rules, re-finger the result, and validate its timing and difficulty before presenting it.
- **Capo:** For Levels 1 and 2, compare the imported capo with track-wide settings from no capo through fret 5. An imported capo above fret 5 remains eligible. A new capo must improve playability while keeping every retained note at its original sounding pitch. Prefer the imported setting on ties, then the lowest fret. Show the capo for the displayed tab.
- **Rhythm:** Merge eligible accompaniment on the eighth-note grid for Beginner and the sixteenth-note grid for Intermediate. Preserve the pitch, onset, duration and ties of each protected melody note. Flag bars that still exceed the selected level, including fast melody that needs its original rhythm or accompaniment that sounds above the preserved melody. Show the reasons for each flagged bar.
- **Thin out fast melody:** An optional switch, off by default and reset for each new file. Where attacks are shorter than the target allows, keep the first attack of each eighth-note cell for Beginner, or sixteenth-note cell for Intermediate, and hold it for the cell. If the cell starts with muted hits, replace them with rests, keep the first pitched note or chord after them at its own onset, and hold it to the end of the cell. A cell with only muted hits keeps the first one. A tuplet that doesn't fit the cell uses the next eighth or quarter that it fills. Kept notes stay at their original pitch and onset. Leave a cell unchanged and flagged if it starts with a rest or a held note, if a removed note is held past it, if silencing a muted hit would cut off a ringing note, or if no single note value can hold the kept note to the end. Report the number of notes removed.
- **Edge cases:** Preserve empty and pickup bars, tuplets, ties, repeats, voices and alignment. Keep candidate melody pitches exact and try equivalent fingerings and accompaniment reduction. If some bars have no playable fingering, leave those bars as they are and re-finger the rest at the imported capo, moving as few notes as possible. If the arrangement still exceeds a limit, flag the difficult bars and keep both the practice arrangement and the original available.
- **Acceptance:** Each rule and final output preserves bar count and duration in musical ticks, including per-bar timing and voice durations. Preserve written meter, swing and repeat structure. Compare the protected melody with the imported track, or with the thinned track when that switch is on, and verify retained attacks come from the same written and playback onsets, with matching pitches and accents. A fidelity failure blocks the arrangement and reports the failed check. Flag remaining difficulty or melody-coverage issues before playback as an arrangement needing review. Add original/simplified pairs for each rule to the local, git-excluded PROGRESS.md under **Blockers / needs Richard** for musical resemblance by ear.

## F4 · Compare and practice

- **Flow:** Toggle between Original and Arrangement. Play/pause either version, adjust playback speed, choose a guitar tone and loop a practice passage. Tones are As written, Acoustic, Nylon, Clean electric, Overdrive and Distortion. Turn on Loop and choose the first and last bars to play, inclusive. The same bar choices apply to both views, and loading a new file starts with the full score selected and the tone as written. During playback the page scrolls to keep the current line just below the controls. Starting playback returns to that line.
- **Edge cases:** Only one version plays at a time. Handle an unavailable soundfont, track/difficulty changes during playback, and loop bounds at song edges.
- **Acceptance:** Playback starts and advances for both versions. Bar numbers align across versions. Speed changes affect playback. The cursor stays visible as playback moves between lines, and the page doesn't scroll when a file opens or while paused. Changing the tone changes the sound of the selected track, keeps the playback position, and leaves the score, grades and downloads alone. In either view, a selected passage plays through the end bar and returns to the start bar. Selecting the same bar twice loops that bar.

## F5 · Export

- **Flow:** Download the selected arrangement track as Guitar Pro 7 (.gp) using alphaTab's documented exporter. When the score starts with a pickup that fits a standard short meter, also offer a TuxGuitar copy that writes the first bar's meter at the pickup's actual length. Keep the source in memory for comparison. See the [alphaTab exporter documentation](https://www.alphatab.net/docs/features/export/export-to-guitar-pro-7).
- **Edge cases:** Use the source filename when the score has no title. Show an error if export fails. alphaTab's GP7 export drops bends and whammy bar moves with more than four points. When the arrangement has any, show how many and which bars beside the download. The single-track file omits embedded backing audio, and GP7 export can change layout and some notation. TuxGuitar 1.6.6 and 2.1.1 pad the Timing Study pickup to a full bar in the regular GP7, which keeps the original meter. Easy Arrange preserves its written length. If the pickup doesn't fit a standard short meter, offer only the regular GP7 and explain that a timing-compatible TuxGuitar copy is unavailable.
- **Acceptance:** An exported arrangement reopens in Easy Arrange and TuxGuitar without errors. Compare bar count and timing after re-import. The TuxGuitar copy keeps the pickup length and note timing in both apps.

## F6 · Privacy and hosting

- **Flow:** Open the static GitHub Pages site without signing in. Assets are served with the site, and score data lives in browser memory.
- **Edge cases:** Reload clears the workspace. A project-site base path must load fonts, worker/worklet and soundfont. Explain missing playback assets in the UI.
- **Acceptance:** A production build works under a project path and deploys from GitHub Actions on main. No analytics, application accounts, uploads, durable score storage or third-party runtime requests.

## Non-goals for v1

Piano/MIDI-to-guitar conversion (v2), audio input, a tab library or search, accounts, and mobile-optimized editing.

## Open questions

- **Difficulty calibration.** Counting shifts by hand position grades both Brouwer No. 3 files Beginner, below their published Intermediate level. The [follow-up pilot](DIFFICULTY.md#follow-up-pilot) found that a hand-position estimate plus a speed check could undergrade both Brouwer No. 3 files when slowed. The [picking selector pilot](DIFFICULTY.md#advisory-picking-selector-pilot) uses the chosen style for practice guidance. [Fixed-tempo player checks](DIFFICULTY.md#player-check-without-a-teacher) can document which bars and techniques cause trouble. Gather independent evidence across players and held-out pieces before scoring those demands.
- **MusicXML with notation and tab staves.** When a part has a standard-notation staff and a tab staff, only the tab staff is simplified. The other staff still plays and exports the original notes, the app can report that every check passed, and the downloaded file reopens without visible tab. Options: drop the notation staff on import when its notes match the tab, and warn when they differ; keep both staves and warn; or reject these files.

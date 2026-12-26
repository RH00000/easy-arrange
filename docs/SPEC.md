# Easy Arrange product specification

Easy Arrange helps guitarists turn a tab they already have into a practice arrangement at a level they can play. The target user is a beginner or intermediate guitarist working through a song on a desktop browser.

## F1 · Import

- **Flow:** Choose or drop a local Guitar Pro (.gp3, .gp4, .gp5, .gpx, .gp) or MusicXML (.musicxml, .xml, .mxl) score. Read and parse it in the browser, then show the first eligible track. A file can be dropped anywhere on the page. The start page also offers a sample, the original [Strum and Solo Study](../packages/engine/fixtures/strum-study.alphatex), for visitors without a tab file. Its barre chords become open chords at Beginner and its short solo keeps its tune.
- **Limits and edge cases:** V1 caps are 10 MiB on disk, 1,000 master bars, and 64 tracks. A track is eligible if it has a non-percussion tablature staff with at least one playable string/fret assignment. Alternate tunings and different string counts are allowed. When a notation staff plays the same pitches at the same onsets as the tab, drop it on import and keep its chord names, text, lyrics and sound changes on the tab. If the two differ, or the notation staff sets the length of a pickup or split bar, keep both and say beside the arrangement that the notation staff wasn't fully simplified. MusicXML needs tablature with explicit tuning and string/fret assignments. Reject empty files, unsupported extensions, malformed scores and scores with no usable guitar tablature with actionable messages. Keep the previous score if a replacement fails.
- **Acceptance:** Each listed format opens from a known-good file. Corrupt, oversized and unsupported files display errors. DevTools shows zero requests carrying the filename, file contents or parsed score. The sample opens without a file and offers both easier levels.

## F2 · Track and difficulty

- **Flow:** Grade the selected guitar track as Beginner, Intermediate or Advanced before generating an arrangement. A Beginner original has no target, an Intermediate original offers Beginner, and an Advanced original offers Beginner and Intermediate. Generate the selected target from the imported score. Use the same selected track in both views.
- **Picking style:** Offer Unspecified, Fingerstyle, Flatpicking and Hybrid picking as practice guidance for the selected track. Default to Unspecified on each new import. Retain choices per track while that file is open. Show style-specific advice and identify bars with unbrushed attacks at the same playback onset on separated strings of one tablature staff.
- **Edge cases:** Duplicate or empty names remain distinguishable. Percussion and tracks without playable guitar notation follow F1. Switches always arrange from the imported score.
- **Acceptance:** The Original view uses the identical imported model. Show the original's grade and the bars that exceed the next lower profile. Show the arrangement's measured grade and any failed target checks. Switching picking style updates the practice guidance and preserves grades, grade reasons, targets and the displayed score. A warm level change renders in under 2 seconds on the agreed desktop benchmark with a representative four-minute song.

The level-switch benchmark uses desktop Chrome on Richard's Windows machine and the original [Level Switch Study](../packages/engine/fixtures/level-switch-study.alphatex). Its 80 written bars in 4/4 at 80 BPM include arpeggios, chords, upper-position passages, and full barres. The production preview displays a 4:00 playback duration and offers both targets.

### Difficulty definitions

Beginner is for players who know the basic open chords and can't play barre chords yet. Intermediate is for players who can hold E and A shape barre chords. Show the matching definition under the grade and under the selected target.

| Metric                                                                            | 1 · Beginner                                                                                       | 2 · Intermediate                                | 3 · Advanced |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------ |
| Simultaneous positive fret span (highest minus lowest, ignoring open strings)     | ≤ 3                                                                                                | ≤ 4                                             | As imported  |
| Notes or strums per second in the busiest quarter-note beat, at the written tempo | ≤ 5                                                                                                | ≤ 9                                             | As imported  |
| Chord size (simultaneous sounding notes across voices)                            | ≤ 3, or 4 on distinct strings of one staff with ≤ 2 fretted, or an easy chord shape sounding alone | ≤ 4, except an easy chord shape sounding alone  | As imported  |
| Fretted strings in an easy chord shape                                            | ≤ 3, or G `320033`                                                                                 | ≤ 4, G `320033`, or an E or A shape barre       | As imported  |
| Fretting position shifts per bar                                                  | ≤ 1                                                                                                | ≤ 3                                             | As imported  |
| Barres                                                                            | None                                                                                               | E and A shapes, or partial covering ≤ 3 strings | As imported  |
| Techniques                                                                        | Judged by the passage around them                                                                  | Judged by the passage around them               | As imported  |

Measure speed in half-open quarter-note windows from the start of each bar using all voices, and count notes that start together once. Ties count only at the initial attack. Use the tempo written for each bar, not the playback speed. The rhythm rules still merge accompaniment on the eighth-note grid for Beginner and the sixteenth-note grid for Intermediate. Count a position shift only when the sounding fretted notes leave the four-fret hand position shared by the earlier fretted attacks since the last shift. Start again at each bar and ignore open-only events and muted notes, which have no set fret. Notes held by ties count as sounding until the last tied note ends. The player reports the simplification it applies. Full difficulty certification requires final validation.

Grade the whole song. Assign Beginner if at most one in 20 of the bars with notes is above Beginner. Otherwise assign Intermediate if at most one in 20 is above Intermediate, or Advanced if more are. List the bars above the limits even when the song keeps the easier grade, and still offer to simplify them.

No technique belongs to a level by itself. Count the movements per second in the bar, and in the bar with its two neighbors, and use the busier of the two. A movement is an onset, a hand shift, or a technique that adds one, such as a bend. Hammer-ons, pull-offs and slides replace a pick stroke, so they add none. A technique is too hard when the passage is busier than this:

| Technique                                           | 1 · Beginner | 2 · Intermediate |
| --------------------------------------------------- | ------------ | ---------------- |
| Hammer-on, pull-off, slide, vibrato                 | 3            | 8                |
| Muted, ghost and palm-muted notes                   | 3            | 9                |
| Grace note                                          | 2            | 6                |
| Bend, harmonic, golpe, wah, volume swell            | 2            | 5                |
| Trill, ornament, tremolo, rasgueado, tap, slap, pop | 1            | 4                |

Strum arrows, let ring and staccato never make a passage harder.

These numbers are starting points, tuned on five popular songs and seven graded classical pieces, and they need checking by guitarists. Use the same profiles to regrade arrangements. A target is a ceiling. An arrangement also has to pass the requested profile's own checks. See the [difficulty audit](DIFFICULTY.md) for the sources, interpretation, and calibration results.

An E or A shape barre is a strummed chord whose fretted notes match a movable E, Em, E7, Em7, A, Am, A7 or Am7 shape, such as F `133211` or Bm `x24432`, on six strings with standard intervals. It counts whether or not the tab marks the barre. Other wide barres, and marked full barres over picked notes, still exceed Intermediate.

### Chords and single notes

Treat four or more notes played together in one beat, or three on neighboring strings, as a chord shape the hand holds and strums. Muted strings count as part of the shape. Treat everything else as picked notes.

- **Chord shapes** stay whole. Never remove some of a shape's notes or move one of them to another string. Only a capo change may shift its frets. Open and muted strings take no finger, so a shape is easy when it frets few enough strings for the level and has no marked barre. At Intermediate, E and A shape barres are easy too. If a shape is still too hard, or another note overlaps it and the bar exceeds a limit, keep the shape and flag the bar.
- **Picked notes** keep the existing rules. Protect the highest picked note at each onset as the melody, and re-finger or reduce the accompaniment around it.
- The top note of a chord shape is not melody, so fast repeats of one shape can merge under the rhythm rule.

These rules came from beginner feedback and a published [playability rubric](https://archives.ismir.net/ismir2023/paper/000086.pdf), which rates chords with skipped inner strings as difficult and chords that need two or three fingers as very easy.

## F3 · Simplification engine

- **Flow:** Score the passage, run ordered level-specific rules, re-finger the result, and validate its timing and difficulty before presenting it.
- **Simplify by default (approved by Richard on 2026-12-26, on branch `eval`):** Beginner and Intermediate thin fast melody, swap hard chords and drop filler without a switch, and keep the main tune, bass and harmony recognizable. [LEVELS.md](LEVELS.md) gives the target limits. Players can still turn off Thin out fast melody and Easier chords.
- **Capo:** For Levels 1 and 2, compare the imported capo with track-wide settings from no capo through fret 5. An imported capo above fret 5 remains eligible. A new capo must improve playability while keeping every retained note at its original sounding pitch. Prefer the imported setting on ties, then the lowest fret. At Intermediate, keep the imported capo if the track has E or A shape barre chords and is fully playable there. Show the capo for the displayed tab.
- **Rhythm:** Merge eligible accompaniment on the eighth-note grid for Beginner and the sixteenth-note grid for Intermediate. Repeated strums of one chord shape count as accompaniment. Preserve the pitch, onset, duration and ties of each protected melody note. Flag bars that still exceed the selected level, including fast melody that needs its original rhythm or accompaniment that sounds above the preserved melody. Show the reasons for each flagged bar.
- **Thin out fast melody:** A switch, on by default and reset for each new file. Where attacks are shorter than the target allows, keep the first attack of each eighth-note cell for Beginner, or sixteenth-note cell for Intermediate, and hold it for the cell. If the cell starts with muted hits, replace them with rests, keep the first pitched note or chord after them at its own onset, and hold it to the end of the cell. A cell with only muted hits keeps the first one. A tuplet that doesn't fit the cell uses the next eighth or quarter that it fills. Kept notes stay at their original pitch and onset. Leave a cell unchanged and flagged if it starts with a rest or a held note, if a removed note is held past it, if silencing a muted hit would cut off a ringing note, or if no single note value can hold the kept note to the end. Report the number of notes removed.
- **Easier chords:** A switch, on by default and reset for each new file. It is also offered for a Beginner original. It applies to chord shapes in bars where one voice plays, and names each chord from its notes, not its written label.
  - **Swap** each major or minor chord for one basic shape with the same root, so every strum of a chord looks the same. Drop added notes such as sixths, sevenths and ninths. The basic shapes are open chords, except that Intermediate uses the barre chords F `133211`, Bm `x24432` and B `x24442`. Beginner uses Fmaj7 `xx3210` for F and Bm7 `x20202` for Bm. A chord that has no basic shape and is too hard as written gets its lowest three-string grip, such as B `xxx442`. A sus chord takes major or minor from the same root elsewhere in the track. Leave a chord as written if it can't be named, or if it has a bend, slide or similar link. Also leave a chord that is already easy when the new shape would pull the hand away from the notes and unchanged chords around it. Drop tunings leave out the retuned low strings, and seven-string tabs use the upper six.
  - **Power chords** and other three-note grips that leave out the top two strings are riffs, and stay as written unless a full chord with the same root plays in the same bar.
  - **Notes picked from a chord** follow it to the new shape, such as a bass note between strums or a held chord played one string at a time. A bass note or a pair of notes may move by an octave. Everything else keeps its exact pitch.
  - **Quick changes** are held over when a chord lasts less than 0.9 seconds at Beginner, or 0.45 at Intermediate, misses the strong beats, and the chord before it comes straight back without a rest. Keep ringing the main chord instead of strumming the passing one. Keep a quick chord that leads on to a different one, and power chord riffs.
  - **Capo:** Choose the capo, up to fret 5, that lets the most strums use basic shapes, and prefer the imported one unless another is clearly better. At Intermediate, a written E or A shape barre is as good as a basic shape, until barres are more than 60% of the chord changes. Every picked note must still have a position.
  - **Strumming** stays as written, including muted hits, and then follows the level's rhythm rule. Keep strum arrows at Intermediate and drop them at Beginner. Print the chord name where the chord changes, counting the capo but not a tuning lowered or raised as a whole.
  - **One strum per chord:** A second switch, off by default and shown only while Easier chords is on. Strum once per chord in each bar, and hold it until the chord changes, a picked note plays, or the bar ends. Never add or move an onset.
  - Other picked notes keep their pitch, and all of them keep their onset. Report how many chords were swapped and how many strums were taken out.
- **Edge cases:** Preserve empty and pickup bars, tuplets, ties, repeats, voices and alignment. Keep candidate melody pitches exact and try equivalent fingerings and accompaniment reduction. If some bars have no playable fingering, leave those bars as they are and re-finger the rest at the imported capo, moving as few notes as possible. If the arrangement still exceeds a limit, flag the difficult bars and keep both the practice arrangement and the original available.
- **Acceptance:** Each rule and final output preserves bar count and duration in musical ticks, including per-bar timing and voice durations. Preserve written meter, swing and repeat structure. Compare the protected melody with the imported track, or with the track after the thinning and easier-chords switches when they are on, and verify retained attacks come from the same written and playback onsets, with matching pitches and accents. For easier chords, also verify that picked notes match the import, up to an octave for notes picked from a chord, and that every strum starts at an imported onset. A fidelity failure blocks the arrangement and reports the failed check. Flag remaining difficulty or melody-coverage issues before playback as an arrangement needing review. Add original/simplified pairs for each rule to the local, git-excluded PROGRESS.md under **Blockers / needs Richard** for musical resemblance by ear.

## F4 · Compare and practice

- **Flow:** Toggle between Original and Arrangement. Play/pause either version, adjust playback speed, choose a guitar tone and loop a practice passage. Tones are As written, Acoustic, Nylon, Clean electric, Overdrive and Distortion. Turn on Loop and choose the first and last bars to play, inclusive. The same bar choices apply to both views, and loading a new file starts with the full score selected and the tone as written. During playback the page scrolls to keep the current line just below the controls. Starting playback returns to that line.
- **Edge cases:** Only one version plays at a time. Handle an unavailable soundfont, track/difficulty changes during playback, and loop bounds at song edges.
- **Acceptance:** Playback starts and advances for both versions. Bar numbers align across versions. Speed changes affect playback. The cursor stays visible as playback moves between lines, and the page doesn't scroll when a file opens or while paused. Changing the tone changes the sound of the selected track, keeps the playback position, and leaves the score, grades and downloads alone. In either view, a selected passage plays through the end bar and returns to the start bar. Selecting the same bar twice loops that bar.

## F5 · Export

- **Flow:** Download the selected arrangement track as Guitar Pro 7 (.gp) using alphaTab's documented exporter. When the score starts with a pickup that fits a standard short meter, also offer a TuxGuitar copy that writes the first bar's meter at the pickup's actual length. Keep the source in memory for comparison. See the [alphaTab exporter documentation](https://www.alphatab.net/docs/features/export/export-to-guitar-pro-7).
- **Edge cases:** Use the source filename when the score has no title. Show an error if export fails. alphaTab's GP7 export drops bends and whammy bar moves with more than four points. When the arrangement has any, show how many and which bars beside the download. The single-track file omits embedded backing audio, and GP7 export can change layout and some notation. TuxGuitar 1.6.6 and 2.1.1 pad the Timing Study pickup to a full bar in the regular GP7, which keeps the original meter. Easy Arrange preserves its written length. If the pickup doesn't fit a standard short meter, offer only the regular GP7 and explain that a timing-compatible TuxGuitar copy is unavailable.
- **Acceptance:** An exported arrangement reopens in Easy Arrange and TuxGuitar without errors. Compare bar count and timing after re-import. The TuxGuitar copy keeps the pickup length and note timing in both apps.

## F6 · Privacy and hosting

- **Flow:** Open the static GitHub Pages site without signing in. The header links to a Google Form for feedback, which needs no account, and to a new GitHub issue. Both open in a new tab so the open score is kept. Assets are served with the site, and score data lives in browser memory. GoatCounter counts page visits without cookies. It never receives score data or file names.
- **Edge cases:** Reload clears the workspace. A project-site base path must load fonts, worker/worklet and soundfont. Explain missing playback assets in the UI.
- **Acceptance:** A production build works under a project path and deploys from GitHub Actions on main. The app works normally when GoatCounter is blocked. No application accounts, uploads, durable score storage, other analytics or other third-party runtime requests.

## Non-goals for v1

Piano/MIDI-to-guitar conversion (v2), audio input, a tab library or search, accounts, and mobile-optimized editing.

## Open questions

- **Difficulty calibration.** Counting shifts by hand position grades both Brouwer No. 3 files Beginner, below their published Intermediate level. The [follow-up pilot](DIFFICULTY.md#follow-up-pilot) found that a hand-position estimate plus a speed check could undergrade both Brouwer No. 3 files when slowed. The [picking selector pilot](DIFFICULTY.md#advisory-picking-selector-pilot) uses the chosen style for practice guidance. [Fixed-tempo player checks](DIFFICULTY.md#player-check-without-a-teacher) can document which bars and techniques cause trouble. Gather independent evidence across players and held-out pieces before scoring those demands.

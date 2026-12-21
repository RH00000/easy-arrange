import { model } from "@coderline/alphatab";
import { beatTechniques, difficultyProfiles, noteTechniques } from "./passage";

function plainBeat(beat: model.Beat, melody: ReadonlySet<model.Note>) {
  return (
    !beat.isEmpty &&
    !beat.hasTuplet &&
    beat.dots === 0 &&
    beat.overrideDisplayDuration === undefined &&
    beat.displayStart === beat.playbackStart &&
    beat.displayDuration === beat.playbackDuration &&
    beat.displayDuration > 0 &&
    !beat.hasChord &&
    !beat.isBarre &&
    !beat.automations.length &&
    !beat.lyrics?.length &&
    !beat.text &&
    !beat.fermata &&
    !beat.showTimer &&
    !beat.slashed &&
    !beat.style &&
    beat.pickStroke === model.PickStroke.None &&
    beat.crescendo === model.CrescendoType.None &&
    beat.ottava === model.Ottavia.Regular &&
    !beat.isLegatoOrigin &&
    !beat.isLegatoDestination &&
    !beat.effectSlurOrigin &&
    !beat.effectSlurDestination &&
    !Object.values(beatTechniques(beat)).some(Boolean) &&
    beat.notes.every(
      (note) =>
        !melody.has(note) &&
        !note.isTieDestination &&
        !note.tieOrigin &&
        !note.tieDestination &&
        !note.hammerPullOrigin &&
        !note.slideOrigin &&
        !note.slurOrigin &&
        !note.slurDestination &&
        !note.hasEffectSlur &&
        !note.style &&
        note.durationPercent === 1 &&
        note.accentuated === model.AccentuationType.None &&
        !Object.values(noteTechniques(note)).some(Boolean),
    )
  );
}

export function simplifyRhythm(
  track: model.Track,
  level: 1 | 2,
  melody: ReadonlySet<model.Note>,
) {
  const ticks = difficultyProfiles[level].shortestAttackTicks;
  const duration =
    level === 1 ? model.Duration.Eighth : model.Duration.Sixteenth;
  let cellsSimplified = 0;
  for (const staff of track.staves) {
    if (!staff.isStringed || staff.isPercussion) continue;
    // A shorter rest or a removed reattack can move an earlier let-ring release.
    if (
      staff.bars.some((bar) =>
        bar.voices.some((voice) =>
          voice.beats.some(
            (beat) =>
              beat.isLetRing || beat.notes.some((note) => note.isLetRing),
          ),
        ),
      )
    )
      continue;
    for (const bar of staff.bars) {
      if (bar.masterBar.tripletFeel !== model.TripletFeel.NoTripletFeel)
        continue;
      for (const voice of bar.voices) {
        const { beats } = voice;
        if (beats.some((beat) => beat.graceType !== model.GraceType.None))
          continue;
        for (let i = 0; i + 1 < beats.length; i++) {
          const first = beats[i];
          const start = first.playbackStart;
          if (
            start % ticks ||
            first.displayDuration >= ticks ||
            !plainBeat(first, melody)
          )
            continue;

          let end = start + first.playbackDuration;
          let next = i + 1;
          let removed = 0;
          let fillsRest = false;
          while (end < start + ticks && next < beats.length) {
            const beat = beats[next];
            if (beat.playbackStart !== end || !plainBeat(beat, melody)) break;
            if (
              !first.isRest &&
              !beat.isRest &&
              (beat.notes.length !== first.notes.length ||
                beat.notes.some(
                  (note) =>
                    !first.notes.some(
                      (earlier) =>
                        earlier.string === note.string &&
                        earlier.fret === note.fret &&
                        earlier.dynamics === note.dynamics,
                    ),
                ))
            )
              break;
            fillsRest ||= !first.isRest && beat.isRest;
            removed += beat.notes.length;
            end += beat.playbackDuration;
            next++;
          }
          if (end !== start + ticks) continue;
          if (
            fillsRest &&
            bar.voices.some(
              (other) =>
                other !== voice &&
                other.beats.some(
                  (beat) =>
                    beat.notes.some((note) => !note.isTieDestination) &&
                    beat.playbackStart > start &&
                    beat.playbackStart < end,
                ),
            )
          )
            continue;
          if (!removed && !fillsRest) continue;

          first.duration = duration;
          beats.splice(i + 1, next - i - 1);
          cellsSimplified++;
        }
      }
    }
  }
  return cellsSimplified;
}

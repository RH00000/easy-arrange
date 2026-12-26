import { model } from "@coderline/alphatab";
import { findBeatsUnderRing, isRetainedAttack, unlinkNote } from "./notes";
import { difficultyProfiles } from "./passage";

const cellDurations = new Map([
  [240, model.Duration.Sixteenth],
  [480, model.Duration.Eighth],
  [960, model.Duration.Quarter],
]);

/** Multiplies a beat's length, or returns false if no single note value fits. */
function stretchBeat(beat: model.Beat, factor: number) {
  if (factor === 1) return true;
  const dots = Number.isInteger(Math.log2(factor)) ? 0 : 1;
  const duration = (beat.duration * (dots ? 1.5 : 1)) / factor;
  if (!(duration in model.Duration) || (dots && beat.dots)) return false;
  beat.duration = duration;
  beat.dots += dots;
  // MusicXML beats carry their own length, which wins over the note value.
  if (beat.overrideDisplayDuration !== undefined)
    beat.overrideDisplayDuration *= factor;
  return true;
}

/**
 * Keeps the first attack of each too-fast rhythm cell and holds it for the whole cell.
 * Muted hits give way to the first pitched attack, which stays at its own onset.
 */
export function thinFastNotes(track: model.Track, level: 1 | 2) {
  const ticks = difficultyProfiles[level].shortestAttackTicks;
  const underRing = findBeatsUnderRing(track);
  let removed = 0;
  for (const staff of track.staves) {
    if (!staff.isStringed || staff.isPercussion) continue;
    for (const { beats } of staff.bars.flatMap((bar) => bar.voices)) {
      for (let i = 0; i < beats.length; i++) {
        const first = beats[i];
        if (
          first.graceType !== model.GraceType.None ||
          first.displayDuration >= ticks ||
          !first.notes.some(isRetainedAttack)
        )
          continue;
        for (const [cell, duration] of cellDurations) {
          // A tuplet may only line up with the beat again after a longer cell.
          if (cell < ticks || (cell > ticks && !first.hasTuplet)) continue;
          const end = first.displayStart + cell;
          const last = beats.findIndex(
            (beat, index) =>
              index > i &&
              beat.graceType === model.GraceType.None &&
              beat.displayStart + beat.displayDuration === end,
          );
          if (first.displayStart % cell || last < 0) continue;
          const pitched = beats.findIndex(
            (beat, index) =>
              index >= i &&
              index <= last &&
              beat.notes.some((note) => !note.isDead && isRetainedAttack(note)),
          );
          const keptIndex = pitched < 0 ? i : pitched;
          const kept = beats[keptIndex];
          const dropped = beats.slice(keptIndex + 1, last + 1);
          const mutedHits = beats
            .slice(i, keptIndex)
            .flatMap((beat) => beat.notes)
            .filter((note) => note.isDead && isRetainedAttack(note));
          const attacks = [
            ...mutedHits,
            ...dropped.flatMap((beat) => beat.notes).filter(isRetainedAttack),
          ];
          if (
            !attacks.length ||
            dropped.some((beat) => beat.automations.length) ||
            mutedHits.some((note) => underRing.has(note.beat)) ||
            // Dropping these would turn a held note into a new attack.
            attacks.some((note) => {
              let held = note;
              while (held.tieDestination) held = held.tieDestination;
              return !dropped.includes(held.beat) && !mutedHits.includes(held);
            })
          )
            break;
          if (kept === first) {
            first.duration = duration;
            first.dots = 0;
            first.tupletNumerator = -1;
            first.tupletDenominator = -1;
            first.overrideDisplayDuration = undefined;
          } else if (
            !stretchBeat(kept, (end - kept.displayStart) / kept.displayDuration)
          )
            break;
          for (const note of mutedHits) {
            unlinkNote(note);
            note.beat.removeNote(note);
          }
          for (const note of dropped.flatMap((beat) => beat.notes))
            unlinkNote(note);
          beats.splice(keptIndex + 1, dropped.length);
          removed += attacks.length;
          break;
        }
      }
    }
  }
  return removed;
}

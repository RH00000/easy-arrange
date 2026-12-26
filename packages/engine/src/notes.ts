import { model } from "@coderline/alphatab";
import { beatsUnderRing } from "./voicing";

export function* trackBeats(track: model.Track): Generator<model.Beat> {
  for (const staff of track.staves) {
    for (const bar of staff.bars) {
      for (const voice of bar.voices) {
        yield* voice.beats;
      }
    }
  }
}

export function* trackNotes(track: model.Track): Generator<model.Note> {
  for (const beat of trackBeats(track)) yield* beat.notes;
}

export function unlinkNote(note: model.Note) {
  if (note.tieOrigin) note.tieOrigin.tieDestination = note.tieDestination;
  if (note.tieDestination) {
    note.tieDestination.tieOrigin = note.tieOrigin;
    note.tieDestination.isTieDestination = note.tieOrigin !== null;
    if (!note.tieOrigin) note.tieDestination.isVisible = true;
  }
  if (note.hammerPullOrigin) {
    note.hammerPullOrigin.hammerPullDestination = null;
    note.hammerPullOrigin.isHammerPullOrigin = false;
  }
  if (note.hammerPullDestination)
    note.hammerPullDestination.hammerPullOrigin = null;
  if (note.slideOrigin) {
    note.slideOrigin.slideTarget = null;
    note.slideOrigin.slideOutType = model.SlideOutType.None;
  }
  if (note.slideTarget) note.slideTarget.slideOrigin = null;
  if (note.slurOrigin) note.slurOrigin.slurDestination = null;
  if (note.slurDestination) {
    note.slurDestination.slurOrigin = null;
    note.slurDestination.isSlurDestination = false;
  }
}

/** Beats that would cut off a ringing note if they were silenced. */
export function findBeatsUnderRing(track: model.Track) {
  const underRing = new Set<model.Beat>();
  for (const note of trackNotes(track)) {
    if (note.beat.graceType !== model.GraceType.None) continue;
    for (const beat of beatsUnderRing(note)) underRing.add(beat);
  }
  return underRing;
}

export function skipGraceTies(
  note: model.Note | null,
  direction: "tieOrigin" | "tieDestination",
) {
  while (note && note.beat.graceType !== model.GraceType.None)
    note = note[direction];
  return note;
}

export function isRetainedAttack(note: model.Note) {
  return (
    note.beat.graceType === model.GraceType.None &&
    (!note.isTieDestination ||
      (note.tieOrigin && !skipGraceTies(note.tieOrigin, "tieOrigin")))
  );
}

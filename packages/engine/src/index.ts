import { model } from "@coderline/alphatab";

export { difficultyProfiles, measurePassage } from "./passage";

export type Level = 1 | 2 | 3;
type TrackRule = (track: model.Track) => number;

export function* trackNotes(track: model.Track): Generator<model.Note> {
  for (const staff of track.staves) {
    for (const bar of staff.bars) {
      for (const voice of bar.voices) {
        for (const beat of voice.beats) {
          yield* beat.notes;
        }
      }
    }
  }
}

const dropOrnaments: TrackRule = (track) => {
  let removed = 0;
  for (const note of trackNotes(track)) {
    if (note.ornament !== model.NoteOrnament.None) {
      note.ornament = model.NoteOrnament.None;
      removed++;
    }
  }
  return removed;
};

const rules = [{ levels: [1, 2], apply: dropOrnaments }];

function measureVoice(voice: model.Voice): [number, number] {
  let display = 0;
  let playback = 0;
  for (const beat of voice.beats) {
    display += beat.displayDuration;
    playback += beat.playbackDuration;
  }
  return [display, playback];
}

function timing(score: model.Score) {
  return {
    bars: score.masterBars.map((bar) => [bar.start, bar.calculateDuration()]),
    tracks: score.tracks.map((track) =>
      track.staves.map((staff) =>
        staff.bars.map((bar) => bar.voices.map(measureVoice)),
      ),
    ),
  };
}

/** Validates structure and timing in musical ticks for every bar and voice. */
export function validateTiming(
  original: model.Score,
  arrangement: model.Score,
): void {
  if (original.masterBars.length !== arrangement.masterBars.length) {
    throw new Error("The arrangement changed the bar count.");
  }
  if (
    JSON.stringify(timing(original)) !== JSON.stringify(timing(arrangement))
  ) {
    throw new Error("The arrangement changed bar or voice timing.");
  }
}

export function arrange(
  original: model.Score,
  trackIndex: number,
  level: Level,
) {
  if (!original.tracks[trackIndex]) throw new Error("Choose a valid track.");
  if (level === 3) return { score: original, ornamentsRemoved: 0 };

  const score = model.JsonConverter.jsObjectToScore(
    model.JsonConverter.scoreToJsObject(original),
  );
  validateTiming(original, score);
  let ornamentsRemoved = 0;
  for (const rule of rules) {
    if (rule.levels.includes(level)) {
      ornamentsRemoved += rule.apply(score.tracks[trackIndex]);
      validateTiming(original, score);
    }
  }
  return { score, ornamentsRemoved };
}

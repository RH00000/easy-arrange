import { model } from "@coderline/alphatab";

export { difficultyProfiles, measurePassage } from "./passage";

export type Level = 1 | 2 | 3;

function* trackBeats(track: model.Track): Generator<model.Beat> {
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

function dropOrnaments(track: model.Track) {
  let removed = 0;
  for (const note of trackNotes(track)) {
    if (note.ornament !== model.NoteOrnament.None) {
      note.ornament = model.NoteOrnament.None;
      removed++;
    }
  }
  return removed;
}

function unlinkGraceNote(note: model.Note) {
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

function dropGraceNotes(track: model.Track) {
  let removed = 0;
  const affectedVoices = new Map<model.Voice, model.Beat>();
  for (const beat of trackBeats(track)) {
    if (beat.graceType === model.GraceType.None || !beat.notes.length) continue;
    if (!beat.isEmpty && !affectedVoices.has(beat.voice)) {
      affectedVoices.set(beat.voice, beat);
    }
    for (const note of [...beat.notes]) {
      unlinkGraceNote(note);
      beat.removeNote(note);
      removed++;
    }
    // Keep this silent slot so alphaTab still accounts for the borrowed ticks.
    beat.isEmpty = true;
  }
  for (const [voice, firstGraceBeat] of affectedVoices) {
    // An entirely empty voice contributes no duration to a pickup bar.
    if (voice.beats.every((beat) => beat.isEmpty))
      firstGraceBeat.isEmpty = false;
  }
  return removed;
}

function findMelodyCandidates(track: model.Track): ReadonlySet<model.Note> {
  const highestAtOnset = new Map<string, model.Note>();
  for (const beat of trackBeats(track)) {
    const bar = beat.voice.bar;
    if (bar.staff.isPercussion || beat.graceType !== model.GraceType.None)
      continue;
    const onset = `${bar.index}:${beat.displayStart}`;
    for (const note of beat.notes) {
      if (!note.isStringed || note.isDead || note.isTieDestination) continue;
      const current = highestAtOnset.get(onset);
      if (!current || note.realValue > current.realValue)
        highestAtOnset.set(onset, note);
    }
  }

  const candidates = new Set<model.Note>();
  for (const attack of highestAtOnset.values()) {
    let note: model.Note | null = attack;
    while (note && !candidates.has(note)) {
      if (note.beat.graceType === model.GraceType.None) candidates.add(note);
      note = note.tieDestination;
    }
  }
  return candidates;
}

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
  const track = original.tracks[trackIndex];
  if (!track) throw new Error("Choose a valid track.");
  if (level === 3) {
    return {
      score: original,
      ornamentsRemoved: 0,
      graceNotesRemoved: 0,
      melodyCandidates: findMelodyCandidates(track),
    };
  }

  let score = model.JsonConverter.jsObjectToScore(
    model.JsonConverter.scoreToJsObject(original),
  );
  validateTiming(original, score);
  const graceNotesRemoved = dropGraceNotes(score.tracks[trackIndex]);
  if (graceNotesRemoved > 0) {
    score = model.JsonConverter.jsObjectToScore(
      model.JsonConverter.scoreToJsObject(score),
    );
    validateTiming(original, score);
  }
  const melodyCandidates = findMelodyCandidates(score.tracks[trackIndex]);
  const ornamentsRemoved = dropOrnaments(score.tracks[trackIndex]);
  validateTiming(original, score);
  return { score, ornamentsRemoved, graceNotesRemoved, melodyCandidates };
}

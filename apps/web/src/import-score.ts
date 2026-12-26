import { importer, model } from "@coderline/alphatab";
import { trackNotes } from "@easy-arrange/engine";
import sample from "../../../packages/engine/fixtures/strum-study.alphatex?raw";

const musicXmlExtensions = [".musicxml", ".xml", ".mxl"];
export const extensions = [
  ".gp3",
  ".gp4",
  ".gp5",
  ".gpx",
  ".gp",
  ...musicXmlExtensions,
];

function staffNotes(staff: model.Staff) {
  return staff.bars
    .flatMap((bar) => bar.voices)
    .flatMap((voice) => voice.beats)
    .flatMap((beat) => beat.notes);
}

/** Every onset and pitch the staves play. */
function attacks(staves: model.Staff[]) {
  const played = staves
    .flatMap(staffNotes)
    .filter((note) => !note.isTieDestination)
    .map((note) => `${note.beat.absolutePlaybackStart}:${note.realValue}`);
  return [...new Set(played)].sort().join();
}

/** Notation staves whose notes the engine can't simplify. */
export function notationStaves(track: model.Track) {
  return track.staves.filter(
    (staff) =>
      !staff.isStringed && !staff.isPercussion && staffNotes(staff).length > 0,
  );
}

/** alphaTab puts chord names, text, lyrics and sound changes on the first staff it reads. */
function moveAnnotations(from: model.Staff, to: model.Staff) {
  to.showStandardNotation = true;
  to.displayTranspositionPitch = from.displayTranspositionPitch;
  for (const [index, bar] of from.bars.entries()) {
    const tabBar = to.bars[index];
    tabBar.clef = bar.clef;
    tabBar.clefOttava = bar.clefOttava;
    tabBar.keySignature = bar.keySignature;
    tabBar.keySignatureType = bar.keySignatureType;
    // Playback skips an empty voice when another one has notes.
    const filled = tabBar.voices.filter((voice) => !voice.isEmpty);
    const tabBeats = (filled.length ? filled : tabBar.voices)
      .flatMap((voice) => voice.beats)
      .sort((a, b) => a.absolutePlaybackStart - b.absolutePlaybackStart);
    for (const beat of bar.voices.flatMap((voice) => voice.beats)) {
      const target =
        tabBeats.find(
          (tab) => tab.absolutePlaybackStart >= beat.absolutePlaybackStart,
        ) ?? tabBeats.at(-1);
      if (!target) continue;
      if (beat.chord && beat.chordId && !target.chordId) {
        to.addChord(beat.chordId, beat.chord);
        target.chordId = beat.chordId;
      }
      target.text ??= beat.text;
      target.lyrics ??= beat.lyrics;
      target.automations.push(...beat.automations);
    }
  }
}

/** A pickup or split bar is as long as its longest staff, so removing that staff would shift later bars. */
function setsBarLength(staff: model.Staff, tabs: model.Staff[]) {
  return staff.bars.some(
    (bar, index) =>
      bar.masterBar.isAnacrusis &&
      bar.calculateDuration() >
        Math.max(...tabs.map((tab) => tab.bars[index].calculateDuration())),
  );
}

/** MusicXML often writes a guitar part twice, as notation and as tab. Keeping both would double every note. */
function dropDuplicateNotation(track: model.Track) {
  const tabs = track.staves.filter((staff) => staff.isStringed);
  if (!tabs.length) return;
  const tabAttacks = attacks(tabs);
  const duplicates = notationStaves(track).filter(
    (staff) => attacks([staff]) === tabAttacks && !setsBarLength(staff, tabs),
  );
  if (!duplicates.length) return;
  for (const staff of duplicates) moveAnnotations(staff, tabs[0]);
  track.staves = track.staves.filter((staff) => !duplicates.includes(staff));
  for (const [index, staff] of track.staves.entries()) staff.index = index;
}

/** Some files write a key past seven sharps or flats, which alphaTab can't spell. Use the same key within that range. */
function normalizeKeys(score: model.Score) {
  for (const bar of score.tracks.flatMap((track) =>
    track.staves.flatMap((staff) => staff.bars),
  )) {
    if (Math.abs(bar.keySignature) > 7)
      bar.keySignature -= 12 * Math.round(bar.keySignature / 12);
  }
}

const wholeTicks = 3840;

function valueTicks(
  duration: number,
  dots: number,
  numerator = 1,
  denominator = 1,
) {
  const plain = duration < 0 ? wholeTicks * -duration : wholeTicks / duration;
  // alphaTab rounds each step down and reads three dots or more as none.
  const dotted =
    dots === 1
      ? plain + Math.floor(plain / 2)
      : dots === 2
        ? plain + Math.floor(plain / 4) * 3
        : plain;
  return Math.floor((dotted * denominator) / numerator);
}

const noteValues = [
  [-1, -1],
  [3, 2],
  [5, 4],
  [7, 4],
  [9, 8],
].flatMap(([numerator, denominator]) =>
  [0, 1, 2].flatMap((dots) =>
    Object.values(model.Duration)
      .filter((duration) => typeof duration === "number")
      .map((duration) => ({
        duration,
        dots,
        numerator,
        denominator,
        ticks: valueTicks(
          duration,
          dots,
          Math.abs(numerator),
          Math.abs(denominator),
        ),
      })),
  ),
);
type NoteValue = (typeof noteValues)[number];
const plainValues = noteValues
  .filter(({ numerator }) => numerator < 0)
  .sort((a, b) => b.ticks - a.ticks);

/** Splits a length into note values, longest first. Less than a 256th note can be left over. */
function splitLength(ticks: number, allowed: (value: NoteValue) => boolean) {
  const values: NoteValue[] = [];
  // A malformed length must not fill the bar with endless beats.
  let left = Math.min(ticks, 64 * wholeTicks);
  while (left >= 1) {
    const next =
      noteValues.find(
        (value) => Math.abs(value.ticks - left) < 1 && allowed(value),
      ) ?? plainValues.find((value) => value.ticks <= left && allowed(value));
    if (!next) break;
    values.push(next);
    left -= next.ticks;
  }
  return values.length ? values : plainValues.slice(-1);
}

function setValue(beat: model.Beat, value: NoteValue) {
  beat.duration = value.duration;
  beat.dots = value.dots;
  beat.tupletNumerator = value.numerator;
  beat.tupletDenominator = value.denominator;
}

/** A beat that holds the notes of the one before it. */
function heldBeat(from: model.Beat, value: NoteValue) {
  const beat = new model.Beat();
  setValue(beat, value);
  beat.isEmpty = from.isEmpty;
  beat.dynamics = from.dynamics;
  beat.tremoloPicking = from.tremoloPicking;
  for (const note of from.notes) {
    if (note.isDead) continue;
    const held = new model.Note();
    held.string = note.string;
    held.fret = note.fret;
    held.octave = note.octave;
    held.tone = note.tone;
    held.percussionArticulation = note.percussionArticulation;
    held.isVisible = note.isVisible;
    held.isLetRing = note.isLetRing;
    held.isPalmMute = note.isPalmMute;
    held.dynamics = note.dynamics;
    held.vibrato = note.vibrato;
    held.isTieDestination = true;
    held.tieOrigin = note;
    held.tieDestination = note.tieDestination;
    if (held.tieDestination) held.tieDestination.tieOrigin = held;
    note.tieDestination = held;
    // The move to the next note happens at the end of the held note.
    held.slideOutType = note.slideOutType;
    note.slideOutType = model.SlideOutType.None;
    held.slideTarget = note.slideTarget;
    if (held.slideTarget) held.slideTarget.slideOrigin = held;
    note.slideTarget = null;
    held.isHammerPullOrigin = note.isHammerPullOrigin;
    note.isHammerPullOrigin = false;
    held.hammerPullDestination = note.hammerPullDestination;
    if (held.hammerPullDestination)
      held.hammerPullDestination.hammerPullOrigin = held;
    note.hammerPullDestination = null;
    beat.addNote(held);
  }
  return beat;
}

/**
 * MusicXML beats carry a length beside their note value, but Guitar Pro files store only the note value.
 * Writes each length as note values, so the app shows and plays what the download contains.
 */
function writeLengthsAsNoteValues(score: model.Score) {
  let retimed = false;
  for (const voice of score.tracks
    .flatMap((track) => track.staves)
    .flatMap((staff) => staff.bars)
    .flatMap((bar) => bar.voices)) {
    const { masterBar } = voice.bar;
    const beats: model.Beat[] = [];
    for (const beat of voice.beats) {
      beats.push(beat);
      const length = beat.overrideDisplayDuration;
      if (length === undefined) continue;
      beat.overrideDisplayDuration = undefined;
      // A whole rest alone lasts the full bar, which a pickup measures from its beats.
      const pickupRest = masterBar.isAnacrusis && beat.isRest;
      const written = !beat.isFullBarRest
        ? valueTicks(
            beat.duration,
            beat.dots,
            ...(beat.hasTuplet
              ? [beat.tupletNumerator, beat.tupletDenominator]
              : []),
          )
        : pickupRest
          ? 0
          : masterBar.calculateDuration();
      if (written === length) continue;
      retimed = true;
      // Files with coarse time units round tuplet lengths, so the written value is the exact one.
      if (Math.abs(written - length) < (beat.hasTuplet ? length / 2 : 1))
        continue;
      const [first, ...others] = splitLength(
        length,
        ({ duration }) => !pickupRest || duration !== model.Duration.Whole,
      );
      setValue(beat, first);
      for (const value of others) beats.push(heldBeat(beats.at(-1)!, value));
    }
    voice.beats = beats;
  }
  if (!retimed) return score;
  // Rebuilding the score updates every beat's position.
  return model.JsonConverter.jsObjectToScore(
    model.JsonConverter.scoreToJsObject(score),
  );
}

/** An original study, so visitors without a tab file can try the app. */
export async function loadSample() {
  const score = importer.ScoreLoader.loadAlphaTex(sample);
  return { score, tracks: score.tracks, fileName: "Sample tab" };
}

export async function importScore(file: File) {
  const name = file.name.toLowerCase();
  if (!extensions.some((extension) => name.endsWith(extension))) {
    throw new Error("Choose a Guitar Pro or MusicXML file.");
  }
  if (file.size === 0) throw new Error("This file is empty.");
  if (file.size > 10 * 1024 * 1024)
    throw new Error("Choose a file under 10 MiB.");

  let score: model.Score;
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    score = importer.ScoreLoader.loadScoreFromBytes(bytes);
  } catch {
    throw new Error(
      "Could not read this score. Check that the file opens in your tab editor and try again.",
    );
  }
  if (score.masterBars.length > 1000 || score.tracks.length > 64) {
    throw new Error("Choose a score with at most 1,000 bars and 64 tracks.");
  }
  score = writeLengthsAsNoteValues(score);
  const tracks = score.tracks.filter((track) => {
    for (const note of trackNotes(track)) {
      const staff = note.beat.voice.bar.staff;
      if (note.isStringed && staff.isStringed && !staff.isPercussion)
        return true;
    }
    return false;
  });
  if (!score.masterBars.length || !tracks.length) {
    if (musicXmlExtensions.some((extension) => name.endsWith(extension))) {
      throw new Error(
        "No playable tablature was found. Export the MusicXML with a tablature staff, explicit string tuning, and each note’s string and fret.",
      );
    }
    throw new Error(
      "This score has no playable tablature track with string and fret assignments.",
    );
  }
  tracks.forEach(dropDuplicateNotation);
  normalizeKeys(score);
  return { score, tracks, fileName: file.name };
}

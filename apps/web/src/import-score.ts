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
/** A 256th note. Shorter leftovers move to the next beat. */
const shortestTicks = 15;

type NoteValue = Pick<
  model.Beat,
  "duration" | "dots" | "tupletNumerator" | "tupletDenominator"
> & { ticks: number };
const noteValues: NoteValue[] = [
  [0, -1, -1],
  [1, -1, -1],
  [2, -1, -1],
  [0, 3, 2],
  [0, 5, 4],
  [0, 7, 4],
  [0, 9, 8],
].flatMap(([dots, tupletNumerator, tupletDenominator]) =>
  Object.values(model.Duration)
    .filter((duration) => typeof duration !== "string")
    .map((duration) => {
      const value = { duration, dots, tupletNumerator, tupletDenominator };
      return { ...value, ticks: valueTicks(value) };
    }),
);
const plainValues = noteValues
  .filter(({ tupletNumerator }) => tupletNumerator < 0)
  .sort((a, b) => b.ticks - a.ticks);

/** The exact length, which alphaTab rounds down. It reads three dots or more as none. */
function valueTicks(value: Omit<NoteValue, "ticks">) {
  const { duration, dots, tupletNumerator, tupletDenominator } = value;
  const plain = duration < 0 ? wholeTicks * -duration : wholeTicks / duration;
  const dotted = dots > 2 ? plain : plain * (2 - 0.5 ** dots);
  return tupletNumerator > 0
    ? (dotted * tupletDenominator) / tupletNumerator
    : dotted;
}

/** Writes a length as the closest note value, or as several when none is close. */
function splitLength(ticks: number, allowed: (value: NoteValue) => boolean) {
  const values: NoteValue[] = [];
  // A malformed length must not fill the bar with endless beats.
  let left = Math.min(ticks, 64 * wholeTicks);
  do {
    const distance = (value: NoteValue) => Math.abs(value.ticks - left);
    const closest = noteValues
      .filter(allowed)
      .reduce((best, value) =>
        distance(value) < distance(best) ? value : best,
      );
    const next =
      distance(closest) < shortestTicks
        ? closest
        : (plainValues.find((value) => value.ticks <= left && allowed(value)) ??
          plainValues.at(-1)!);
    values.push(next);
    left -= next.ticks;
  } while (left >= shortestTicks);
  return { values, left: left || 0 };
}

function setValue(beat: model.Beat, value: NoteValue) {
  beat.duration = value.duration;
  beat.dots = value.dots;
  beat.tupletNumerator = value.tupletNumerator;
  beat.tupletDenominator = value.tupletDenominator;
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

/** The text of a MusicXML file, which .mxl files keep in a ZIP. */
async function readXml(bytes: Uint8Array) {
  const text = (data: Uint8Array) => new TextDecoder().decode(data);
  const view = new DataView(bytes.buffer);
  if (view.getUint32(0) !== 0x504b0304) return text(bytes);
  let end = bytes.length - 22;
  while (view.getUint32(end) !== 0x504b0506) end--;
  let xml = "";
  let entry = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const nameLength = view.getUint16(entry + 28, true);
    const name = text(bytes.subarray(entry + 46, entry + 46 + nameLength));
    if (/^(?!META-INF).*xml$/i.test(name)) {
      const local = view.getUint32(entry + 42, true);
      const start =
        local +
        30 +
        view.getUint16(local + 26, true) +
        view.getUint16(local + 28, true);
      const data = bytes.slice(start, start + view.getUint32(entry + 20, true));
      const stream = new Blob([data]).stream();
      xml += await new Response(
        view.getUint16(entry + 10, true)
          ? stream.pipeThrough(new DecompressionStream("deflate-raw"))
          : stream,
      ).text();
    }
    entry +=
      46 +
      nameLength +
      view.getUint16(entry + 30, true) +
      view.getUint16(entry + 32, true);
  }
  return xml;
}

/** Ticks of the file's smallest time unit, or 0 when it can't be read. */
async function timeUnit(bytes: Uint8Array) {
  try {
    // shortcut: one unit for the whole file, split by part if coarse parts lose their tuplets.
    const divisions = (await readXml(bytes)).matchAll(
      /<divisions>\s*([\d.]+)/g,
    );
    const finest = Math.max(...Array.from(divisions, ([, value]) => +value));
    return finest > 0 ? wholeTicks / 4 / finest : 0;
  } catch {
    return 0;
  }
}

/**
 * MusicXML beats carry a length beside their note value, but Guitar Pro files store only the note value.
 * Writes each length as note values, so the app shows and plays what the download contains.
 */
function writeLengthsAsNoteValues(score: model.Score, unit: number) {
  let retimed = false;
  for (const voice of score.tracks
    .flatMap((track) => track.staves)
    .flatMap((staff) => staff.bars)
    .flatMap((bar) => bar.voices)) {
    const { masterBar } = voice.bar;
    const beats: model.Beat[] = [];
    // How far the note values so far fall short of the file's lengths.
    let carry = 0;
    for (const beat of voice.beats) {
      beats.push(beat);
      const length = beat.overrideDisplayDuration;
      if (length === undefined) continue;
      beat.overrideDisplayDuration = undefined;
      // A whole rest alone lasts the full bar, which a pickup measures from its beats.
      const pickupRest = masterBar.isAnacrusis && beat.isRest;
      const written = !beat.isFullBarRest
        ? valueTicks(beat)
        : pickupRest
          ? 0
          : masterBar.calculateDuration();
      retimed ||= Math.floor(written) !== length;
      // A tuplet that doesn't fit the file's time unit has a rounded length, so its written value is the exact one.
      const isRounded =
        beat.hasTuplet &&
        [length, length + carry].some(
          (ticks) => Math.abs(written - ticks) < unit / 2,
        );
      // More than a leftover is what such tuplets lost to rounding.
      if (!isRounded && Math.abs(carry) >= shortestTicks) carry = 0;
      const ticks = length + carry;
      if (isRounded || Math.abs(written - ticks) < 1) {
        carry = ticks - written;
        continue;
      }
      retimed = true;
      const { values, left } = splitLength(
        ticks,
        ({ duration }) => !pickupRest || duration !== model.Duration.Whole,
      );
      carry = left;
      setValue(beat, values[0]);
      for (const value of values.slice(1))
        beats.push(heldBeat(beats.at(-1)!, value));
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
  if (musicXmlExtensions.some((extension) => name.endsWith(extension)))
    score = writeLengthsAsNoteValues(score, await timeUnit(bytes));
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

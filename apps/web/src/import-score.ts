import { importer, type model } from "@coderline/alphatab";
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

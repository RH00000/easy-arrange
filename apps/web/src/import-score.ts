import { importer, type model } from "@coderline/alphatab";
import { trackNotes } from "@easy-arrange/engine";

const musicXmlExtensions = [".musicxml", ".xml", ".mxl"];
export const extensions = [
  ".gp3",
  ".gp4",
  ".gp5",
  ".gpx",
  ".gp",
  ...musicXmlExtensions,
];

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
  return { score, tracks, fileName: file.name };
}

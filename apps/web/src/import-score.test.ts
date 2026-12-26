import { exporter, importer, midi, model, Settings } from "@coderline/alphatab";
import { arrange, planArrangements } from "@easy-arrange/engine";
import { expect, it } from "vitest";
import { exportScore } from "./export-score";
import { importScore, loadSample, notationStaves } from "./import-score";

// Step, octave, string and fret of a five-note chord.
const chord = [
  ["G", 2, 6, 3],
  ["D", 3, 5, 5],
  ["A", 3, 4, 7],
  ["E", 4, 2, 5],
  ["C", 5, 1, 8],
] as const;
const tuning = ["E2", "A2", "D3", "G3", "B3", "E4"]
  .map(
    ([step, octave], index) =>
      `<staff-tuning line="${index + 1}"><tuning-step>${step}</tuning-step><tuning-octave>${octave}</tuning-octave></staff-tuning>`,
  )
  .join("");

function notes(staff: number, size: number) {
  const beat = chord
    .slice(0, size)
    .map(
      ([step, octave, string, fret], index) =>
        `<note>${index ? "<chord/>" : ""}<pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration><voice>${staff === 1 ? 1 : 5}</voice><type>quarter</type><staff>${staff}</staff>${staff === 2 ? `<notations><technical><string>${string}</string><fret>${fret}</fret></technical></notations>` : ""}</note>`,
    )
    .join("");
  return beat.repeat(4);
}

function twoStaves(notationSize: number, laterBars = "") {
  const xml = `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>TAB</sign><line>5</line></clef><staff-details number="2"><staff-lines>6</staff-lines>${tuning}</staff-details></attributes><harmony><root><root-step>A</root-step></root><kind text="m">minor</kind></harmony>${notes(1, notationSize)}<backup><duration>4</duration></backup>${notes(2, 5)}</measure>${laterBars}</part></score-partwise>`;
  return new File([xml], "two-staves.musicxml");
}

function firstPitches(score: model.Score) {
  const file = new midi.MidiFile();
  const handler = new midi.AlphaSynthMidiFileHandler(file, true);
  new midi.MidiFileGenerator(score, new Settings(), handler).generate();
  return file.events.flatMap((event) =>
    event instanceof midi.NoteOnEvent && event.tick === 0
      ? [event.noteKey]
      : [],
  );
}

it("drops a notation staff that repeats the tab and keeps its chord names", async () => {
  const { score } = await importScore(twoStaves(5));
  const [staff, ...others] = score.tracks[0].staves;
  expect(others).toEqual([]);
  expect(staff).toMatchObject({
    index: 0,
    isStringed: true,
    showTablature: true,
    showStandardNotation: true,
  });
  expect(staff.bars[0].keySignature).toBe(1);
  expect(staff.bars[0].voices.flatMap((v) => v.beats)[0].chord?.name).toBe(
    "Am",
  );
  expect(firstPitches(score).sort()).toEqual([43, 50, 57, 64, 72]);

  const { score: arranged, chordNotesRemoved } = arrange(
    score,
    0,
    1,
    false,
    false,
  );
  expect(chordNotesRemoved).toBe(0);
  expect(firstPitches(arranged)).toHaveLength(5);

  const reopened = await importScore(exportScore(arranged, 0, "a.gp", "B"));
  expect(reopened.score.tracks[0].staves).toHaveLength(1);
  expect(reopened.score.tracks[0].staves[0].showTablature).toBe(true);
  expect(firstPitches(reopened.score)).toHaveLength(5);
});

it("exports a file whose key has more than seven flats", async () => {
  // The file takes its key from the first track, which rests so it can be written.
  const source = importer.ScoreLoader.loadAlphaTex(
    String.raw`\track "Rest" r.1 \track "Guitar" 0.1.1`,
  );
  source.tracks[0].staves[0].bars[0].keySignature = -12 as model.KeySignature;
  const bytes = new exporter.Gp7Exporter().export(source, new Settings());
  const { score } = await importScore(
    new File([new Uint8Array(bytes)], "flats.gp"),
  );
  expect(score.tracks[1].staves[0].bars[0].keySignature).toBe(0);
  expect(() => exportScore(score, 1, "flats.gp", "B")).not.toThrow();
});

it("keeps a notation staff that differs from the tab", async () => {
  const { score } = await importScore(twoStaves(4));
  expect(score.tracks[0].staves).toHaveLength(2);
  expect(notationStaves(score.tracks[0])).toHaveLength(1);
});

const full = "<backup><duration>4</duration></backup>";

it("keeps a notation staff that sets the length of a short bar", async () => {
  const quarter = (staff: number) =>
    notes(staff, 1).split("</note>")[0] + "</note>";
  const rest =
    "<note><rest/><duration>1</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>";
  const { score } = await importScore(
    twoStaves(
      5,
      `<measure number="X1" implicit="yes">${quarter(1)}${rest}<backup><duration>2</duration></backup>${quarter(2)}</measure><measure number="2">${notes(1, 5)}${full}${notes(2, 5)}</measure>`,
    ),
  );
  expect(() => arrange(score, 0, 1, false, false)).not.toThrow();
  expect(notationStaves(score.tracks[0])).toHaveLength(1);
});

it("moves chord names and sound changes to a beat that plays", async () => {
  const secondVoice = notes(2, 5).replaceAll("<voice>5<", "<voice>6<");
  const { score } = await importScore(
    twoStaves(
      5,
      `<measure number="2"><harmony><root><root-step>B</root-step></root><kind text="m">minor</kind></harmony><sound><midi-instrument id="P1"><midi-program>31</midi-program></midi-instrument></sound>${notes(1, 5)}${full}${secondVoice}</measure>`,
    ),
  );
  const [staff, ...others] = score.tracks[0].staves;
  expect(others).toEqual([]);
  const beats = staff.bars[1].voices.flatMap((voice) => voice.beats);
  const named = beats.filter((beat) => beat.chord);
  expect(named.map((beat) => beat.chord?.name)).toEqual(["Bm"]);
  expect(named[0].notes).toHaveLength(5);
  expect(
    named[0].automations.some(
      ({ type, value }) =>
        type === model.AutomationType.Instrument && value === 30,
    ),
  ).toBe(true);
});

it("opens a sample that becomes open chords and an unchanged tune at Beginner", async () => {
  const { score, tracks } = await loadSample();
  expect(planArrangements(tracks[0]).targets).toEqual([1]);
  const result = arrange(score, tracks[0].index, 1, false, false);
  expect(result.grade.level).toBe(1);
  expect(result.chordNotesRemoved).toBe(0);
  const staff = result.score.tracks[0].staves[0];
  expect(staff.capo).toBe(1);
  const shape = (bar: number) =>
    staff.bars[bar].voices[0].beats[0].notes.map(({ fret }) => fret).join("");
  expect([0, 2, 8].map(shape)).toEqual(["022100", "02220", "0232"]);
  // Repeated sixteenth strums become eighths.
  expect(staff.bars[0].voices[0].beats).toHaveLength(6);
});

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

/** Tab bars in 4/4. Voice 1 plays the open first string and voice 2 the open second. */
function tabBars(divisions: number, ...bars: string[]) {
  const attributes = `<attributes><divisions>${divisions}</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>6</staff-lines>${tuning}</staff-details></attributes>`;
  const measures = bars.map((bar, index) =>
    bar.replace(/^(<measure[^>]*>)?/, (tag) =>
      [tag || "<measure>", index ? "" : attributes].join(""),
    ),
  );
  return new File(
    [
      `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1">${measures.join("</measure>")}</measure></part></score-partwise>`,
    ],
    "lengths.musicxml",
  );
}

const tabNote = (voice: 1 | 2, duration: number, value: string, extra = "") =>
  `<note><pitch><step>${voice === 1 ? "E" : "B"}</step><octave>${voice === 1 ? 4 : 3}</octave></pitch><duration>${duration}</duration><voice>${voice}</voice>${value}<notations><technical><string>${voice}</string><fret>0</fret>${extra}</technical></notations></note>`;
const type = (name: string, dots = 0) =>
  `<type>${name}</type>${"<dot/>".repeat(dots)}`;
const triplet =
  "<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>";
const move = (tag: string, duration: number) =>
  `<${tag}><duration>${duration}</duration></${tag}>`;

/** Bar, onset and held length of every attack in a voice. */
function heldAttacks(score: model.Score, voice: number) {
  return score.tracks[0].staves[0].bars.flatMap((bar) =>
    (bar.voices[voice]?.beats ?? []).flatMap((beat) =>
      beat.notes
        .filter((note) => !note.isTieDestination)
        .map((note) => {
          let length = beat.displayDuration;
          for (let held = note; held.tieDestination;) {
            held = held.tieDestination;
            length += held.beat.displayDuration;
          }
          return [bar.masterBar.start + beat.displayStart, length];
        }),
    ),
  );
}

it.each<[string, File, number, number[][]]>([
  [
    "a voice that starts late",
    tabBars(
      2,
      `${tabNote(1, 8, type("whole"))}${move("backup", 8)}${move("forward", 5)}${tabNote(2, 1, type("eighth"))}${tabNote(2, 2, type("quarter"))}`,
    ),
    1,
    [
      [2400, 480],
      [2880, 960],
    ],
  ],
  [
    "a voice that starts inside a triplet",
    tabBars(
      3,
      `${tabNote(1, 12, type("whole"))}${move("backup", 12)}${move("forward", 7)}${tabNote(2, 2, type("quarter") + triplet)}${tabNote(2, 3, type("quarter"))}`,
    ),
    1,
    [
      [2240, 640],
      [2880, 960],
    ],
  ],
  [
    "triplets rounded to the file's time unit",
    tabBars(4, tabNote(1, 1, type("eighth") + triplet).repeat(12)),
    0,
    Array.from({ length: 12 }, (_, index) => [index * 320, 320]),
  ],
  [
    "a triplet without a written note value",
    tabBars(3, tabNote(1, 1, triplet).repeat(3) + tabNote(1, 9, "")),
    0,
    [
      [0, 320],
      [320, 320],
      [640, 320],
      [960, 2880],
    ],
  ],
  [
    "a note no single value can write",
    tabBars(
      8,
      `${tabNote(1, 15, type("quarter", 3), '<hammer-on type="start">H</hammer-on>')}${tabNote(1, 1, type("32nd"), '<hammer-on type="stop"/>')}${tabNote(1, 16, type("half"))}`,
      tabNote(1, 32, type("whole")),
    ),
    0,
    [
      [0, 1800],
      [1800, 120],
      [1920, 1920],
      [3840, 3840],
    ],
  ],
  [
    "swung notes a few ticks off",
    tabBars(
      480,
      (
        tabNote(1, 313, type("eighth")) + tabNote(1, 167, type("eighth"))
      ).repeat(4),
    ),
    0,
    Array.from({ length: 4 }, (_, index) => [
      [index * 960, 640],
      [index * 960 + 640, 320],
    ]).flat(),
  ],
  [
    "a small excess carried to the next note",
    tabBars(
      480,
      tabNote(1, 481, type("quarter")) +
        tabNote(1, 479, type("quarter")) +
        tabNote(1, 960, type("half")),
    ),
    0,
    [
      [0, 960],
      [960, 960],
      [1920, 1920],
    ],
  ],
  [
    "a triplet that lasts longer than it is written",
    tabBars(
      480,
      tabNote(1, 240, type("eighth") + triplet) +
        tabNote(1, 240, type("eighth")) +
        tabNote(1, 1440, type("half", 1)),
    ),
    0,
    [
      [0, 480],
      [480, 480],
      [960, 2880],
    ],
  ],
  [
    "triplets rounded so that each group fills its beat",
    tabBars(
      4,
      (
        tabNote(1, 1, type("eighth") + triplet).repeat(2) +
        tabNote(1, 2, type("eighth") + triplet)
      ).repeat(4),
    ),
    0,
    Array.from({ length: 12 }, (_, index) => [index * 320, 320]),
  ],
  [
    "rounded triplets before a bar with a finer time unit",
    tabBars(
      4,
      tabNote(1, 1, type("eighth") + triplet).repeat(12),
      "<attributes><divisions>480</divisions></attributes>" +
        tabNote(1, 313, type("eighth")) +
        tabNote(1, 167, type("eighth")) +
        tabNote(1, 1440, type("half", 1)),
    ),
    0,
    [
      ...Array.from({ length: 12 }, (_, index) => [index * 320, 320]),
      [3840, 640],
      [4480, 320],
      [4800, 2880],
    ],
  ],
  [
    "a silent pickup",
    tabBars(
      1,
      '<measure number="0" implicit="yes"><note><rest/><duration>4</duration><voice>1</voice></note>',
      tabNote(1, 4, type("whole")),
    ),
    0,
    [[3840, 3840]],
  ],
])("downloads %s as shown", async (_name, file, voice, expected) => {
  const { score } = await importScore(file);
  const reopened = await importScore(exportScore(score, 0, "a.gp", "B"));
  expect(heldAttacks(score, voice)).toEqual(expected);
  expect(heldAttacks(reopened.score, voice)).toEqual(expected);
});

it("moves a hammer-on to the end of a split note", async () => {
  const { score } = await importScore(
    tabBars(
      8,
      `${tabNote(1, 15, type("quarter", 3), '<hammer-on type="start">H</hammer-on>')}${tabNote(1, 1, type("32nd"), '<hammer-on type="stop"/>')}${tabNote(1, 16, type("half"))}`,
    ),
  );
  const { beats } = score.tracks[0].staves[0].bars[0].voices[0];
  expect(beats.map((beat) => beat.notes[0].isHammerPullOrigin)).toEqual([
    false,
    true,
    false,
    false,
  ]);
  expect(beats[1].notes[0].hammerPullDestination).toBe(beats[2].notes[0]);
});

it("opens a file with an endless length", async () => {
  const { score } = await importScore(
    tabBars(0, tabNote(1, 1, type("quarter"))),
  );
  expect(score.tracks[0].staves[0].bars[0].voices[0].beats.length).toBeLessThan(
    100,
  );
});

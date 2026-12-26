import { readFileSync } from "node:fs";
import { exporter, importer, midi, model, Settings } from "@coderline/alphatab";
import { expect, it } from "vitest";
import { arrange, measurePassage, trackNotes, validateTiming } from "./index";
import { planVoicings } from "./voicing";

function study() {
  return importer.ScoreLoader.loadAlphaTex(
    readFileSync(
      new URL("../fixtures/voicing-study.alphatex", import.meta.url),
      "utf8",
    ),
  );
}

function pitches(notes: Iterable<model.Note>) {
  return [...notes].map((note) => note.realValue).sort((a, b) => a - b);
}

function midiAttacks(score: model.Score) {
  const file = new midi.MidiFile();
  const handler = new midi.AlphaSynthMidiFileHandler(file, true);
  new midi.MidiFileGenerator(score, new Settings(), handler).generate();
  return file.events
    .filter((event) => event instanceof midi.NoteOnEvent)
    .map((event) => [event.tick, event.noteKey])
    .sort(
      ([aTick, aPitch], [bTick, bPitch]) => aTick - bTick || aPitch - bPitch,
    );
}

it.each([1, 2] as const)(
  "applies the open E chord policy while preserving melody and timing at level %i",
  (level) => {
    const original = study();
    const result = arrange(original, 0, level, false, false);
    const chord = result.score.tracks[0].staves[0].bars[0].voices[0].beats[0];
    expect(pitches(chord.notes)).toEqual([40, 47, 52, 56, 59, 64]);
    expect(chord.chord).toMatchObject({ name: "E", showDiagram: true });
    expect(result.chordNotesRemoved).toBe(0);
    expect(result.difficultChordBars).toEqual([3]);

    const firstChord = original.tracks[0].staves[0].bars[0].voices[0].beats[0];
    expect(pitches(firstChord.notes)).toEqual([40, 47, 52, 56, 59, 64]);
    expect(firstChord.chord?.showDiagram).toBe(true);
    expect(midiAttacks(result.score)).toEqual(midiAttacks(original));
    expect(() => validateTiming(original, result.score)).not.toThrow();
  },
);

it("moves a wide chord to equivalent pitches before dropping notes", () => {
  const original = importer.ScoreLoader.loadAlphaTex(
    String.raw`\capo 2 :1 (2.5 9.4)`,
  );
  const result = arrange(original, 0, 1, false, false);
  expect(measurePassage(original.tracks[0]).fretSpan.value).toBe(7);
  expect(
    measurePassage(result.score.tracks[0]).fretSpan.value,
  ).toBeLessThanOrEqual(3);
  expect(result.chordNotesRemoved).toBe(0);
  expect(result.notesRefingered).toBeGreaterThan(0);
  expect(result.difficultChordBars).toEqual([]);
  expect(midiAttacks(result.score)).toEqual(midiAttacks(original));
});

it("keeps a tied chord whole on both beats", () => {
  const original = importer.ScoreLoader.loadAlphaTex(
    ":4 (0.6 2.5 2.4 2.3 0.2 0.1) (-.6 -.5 -.4 -.3 -.2 -.1) r r",
  );
  const { score } = arrange(original, 0, 1, false, false);
  const [attack, continuation] =
    score.tracks[0].staves[0].bars[0].voices[0].beats;
  expect(pitches(attack.notes)).toEqual([40, 47, 52, 57, 59, 64]);
  expect(pitches(continuation.notes)).toEqual(pitches(attack.notes));
  expect(continuation.notes.map((note) => note.tieOrigin)).toEqual(
    attack.notes,
  );
  expect(() => validateTiming(original, score)).not.toThrow();
});

it.each([
  { shape: "0.5 2.4 2.3 1.2 0.1", name: "A minor", size: 5 },
  { shape: "3.6 2.5 0.4 0.3 3.2 3.1", name: "G major", size: 6 },
  { shape: "0.6 0.5 0.4 0.3 0.2 0.1", name: "six open strings", size: 6 },
])("recognizes $name from the sounding strings", ({ shape, size }) => {
  const original = importer.ScoreLoader.loadAlphaTex(`:1 (${shape})`);
  const { score, difficultChordBars } = arrange(original, 0, 1, false, false);
  expect(
    score.tracks[0].staves[0].bars[0].voices[0].beats[0].notes,
  ).toHaveLength(size);
  expect(difficultChordBars).toEqual([]);
});

it("preserves an open chord through a tie and flags overlap with another voice", () => {
  const original = importer.ScoreLoader.loadAlphaTex(
    String.raw`\ts 2 4 :4 (3.5 2.4 0.3 1.2 0.1) (-.5 -.4 -.3 -.2 -.1) |
  (3.5 2.4 0.3 1.2 0.1) (-.5 -.4 -.3 -.2 -.1)
  \voice
  :2 r | :4 r 24.6`,
  );
  const result = arrange(original, 0, 1, false, false);
  expect(result.chordNotesRemoved).toBe(0);
  expect(result.notesRefingered).toBe(0);
  expect(result.difficultChordBars).toEqual([2]);
  expect(midiAttacks(result.score)).toEqual(midiAttacks(original));
  expect(() => validateTiming(original, result.score)).not.toThrow();
});

it("preserves two overlapping melody candidates in a difficult bar", () => {
  const { score, melodyCandidates, difficultChordBars } = arrange(
    study(),
    0,
    1,
    false,
    false,
  );
  const bar = score.tracks[0].staves[0].bars[2];
  const heldMelody = bar.voices[0].beats[0].notes[0];
  const upperMelody = bar.voices[1].beats[1].notes[0];
  expect(difficultChordBars).toEqual([3]);
  expect(melodyCandidates.has(heldMelody)).toBe(true);
  expect(melodyCandidates.has(upperMelody)).toBe(true);
  expect([heldMelody.realValue, upperMelody.realValue]).toEqual([41, 88]);
  expect(heldMelody.beat.playbackDuration).toBe(1920);
  expect(upperMelody.beat.playbackStart).toBe(960);
});

it("preserves a lightly fretted four-string overlap across Beginner voices", () => {
  const original = importer.ScoreLoader.loadAlphaTex(
    String.raw`\ts (2 4) :2 (0.6 2.5 2.4) | r
\voice
:4 r 0.1 | r.2`,
  );
  expect(
    planVoicings(trackNotes(original.tracks[0]), new Set(), 1).removed,
  ).toEqual([]);
  const { score, difficultChordBars, chordNotesRemoved } = arrange(
    original,
    0,
    1,
    false,
    false,
  );
  expect(chordNotesRemoved).toBe(0);
  expect(difficultChordBars).toEqual([]);
  expect(measurePassage(score.tracks[0]).chordSize.value).toBe(4);
  expect(midiAttacks(score)).toEqual(midiAttacks(original));
  expect(() => validateTiming(original, score)).not.toThrow();
});

it("moves tied notes together when re-fingering a wide stretch", () => {
  const original = importer.ScoreLoader.loadAlphaTex(
    ":4 (2.5 9.4) (-.5 -.4) r r",
  );
  const { score, notesRefingered, chordNotesRemoved } = arrange(
    original,
    0,
    1,
    false,
    false,
  );
  const [attack, tied] = score.tracks[0].staves[0].bars[0].voices[0].beats;
  expect(notesRefingered).toBeGreaterThan(0);
  expect(chordNotesRemoved).toBe(0);
  expect(tied.notes.map((note) => [note.string, note.fret])).toEqual(
    attack.notes.map((note) => [note.string, note.fret]),
  );
  expect(midiAttacks(score)).toEqual(midiAttacks(original));
});

it.each([
  { level: 1, capo: 1, frets: [0, 2, 2, 1, 0, 0] },
  { level: 2, capo: 0, frets: [1, 3, 3, 2, 1, 1] },
] as const)(
  "uses capo $capo for a barre chord and preserves every MIDI attack and tie at level $level",
  ({ level, capo, frets }) => {
    const original = importer.ScoreLoader.loadAlphaTex(
      readFileSync(
        new URL("../fixtures/capo-study.alphatex", import.meta.url),
        "utf8",
      ),
    );
    const { score, chordNotesRemoved, difficultChordBars } = arrange(
      original,
      0,
      level,
      false,
      false,
    );
    const staff = score.tracks[0].staves[0];
    const [chord, tied] = staff.bars[0].voices[0].beats;
    expect(staff.capo).toBe(capo);
    expect(chordNotesRemoved).toBe(0);
    expect(difficultChordBars).toEqual([]);
    expect(chord.notes.map(({ fret }) => fret)).toEqual(frets);
    expect(tied.notes.map(({ tieOrigin }) => tieOrigin)).toEqual(chord.notes);
    expect(chord.isBarre).toBe(capo === 0);
    expect(measurePassage(score.tracks[0], level).attacksPerQuarter.value).toBe(
      1,
    );
    expect(midiAttacks(score)).toEqual(midiAttacks(original));
    validateTiming(original, score);
    expect(original.tracks[0].staves[0].capo).toBe(0);
    expect(
      original.tracks[0].staves[0].bars[0].voices[0].beats[0].isBarre,
    ).toBe(true);
    expect(arrange(original, 0, 3).score).toBe(original);
  },
);

it("flags Intermediate chord size when another voice overlaps a tied open chord", () => {
  const original = importer.ScoreLoader.loadAlphaTex(String.raw`\ts 2 4
    :4 (3.5 2.4 0.3 1.2 0.1) (-.5 -.4 -.3 -.2 -.1) |
    (3.5 2.4 0.3 1.2 0.1) (-.5 -.4 -.3 -.2 -.1)
    \voice :2 r | :4 r 1.6`);
  const { score, difficultChordBars, chordNotesRemoved } = arrange(
    original,
    0,
    2,
    false,
    false,
  );
  expect(chordNotesRemoved).toBe(0);
  expect(measurePassage(score.tracks[0], 2)).toMatchObject({
    chordSize: { value: 6 },
    fretSpan: { value: 2 },
    attacksPerQuarter: { value: 1 },
  });
  expect(difficultChordBars).toEqual([2]);
  expect(midiAttacks(score)).toEqual(midiAttacks(original));
  validateTiming(original, score);
});

it("keeps and flags a chord with too many fretted strings", () => {
  const original = importer.ScoreLoader.loadAlphaTex(
    ":1 (0.6 3.5 5.4 4.3 3.2 3.1)",
  );
  const { score, chordNotesRemoved, difficultChordBars } = arrange(
    original,
    0,
    2,
    false,
    false,
  );
  expect(chordNotesRemoved).toBe(0);
  expect(difficultChordBars).toEqual([1]);
  expect(measurePassage(score.tracks[0], 2).chordSize.value).toBe(6);
});

it.each([5, 7])(
  "keeps the imported capo at fret %i on an equally playable part",
  (capo) => {
    const original = importer.ScoreLoader.loadAlphaTex(`\\capo ${capo} :1 0.2`);
    const { score } = arrange(original, 0, 2, false, false);
    expect(score.tracks[0].staves[0].capo).toBe(capo);
    expect(midiAttacks(score)).toEqual(midiAttacks(original));
  },
);

it("finds the same open pitch within the capo limit on a different string", () => {
  const original = importer.ScoreLoader.loadAlphaTex(":1 6.6");
  const { score } = arrange(original, 0, 1, false, false);
  expect(score.tracks[0].staves[0].capo).toBe(1);
  expect(
    score.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].fret,
  ).toBe(0);
  expect(midiAttacks(score)).toEqual(midiAttacks(original));
});

it("stops the capo search at fret five in an alternate tuning", () => {
  const original = importer.ScoreLoader.loadAlphaTex(
    String.raw`\tuning e4 b3 g3 d3 b2 e2 :1 6.6`,
  );
  const { score } = arrange(original, 0, 1, false, false);
  expect(score.tracks[0].staves[0].capo).toBe(5);
  expect(midiAttacks(score)).toEqual(midiAttacks(original));
});

it("can remove the imported capo and prefers the lower fret between equally easy alternatives", () => {
  const original = importer.ScoreLoader.loadAlphaTex(
    String.raw`\capo 1 :1 4.6`,
  );
  const { score } = arrange(original, 0, 1, false, false);
  expect(score.tracks[0].staves[0].capo).toBe(0);
  expect(midiAttacks(score)).toEqual(midiAttacks(original));
});

it("chooses a common hand position across attacks without disturbing another track", () => {
  const original = importer.ScoreLoader
    .loadAlphaTex(String.raw`\track "Practice"
    :4 0.6 8.2 7.3 8.2
    \track "Backing" \capo 2 :1 0.6`);
  const { score } = arrange(original, 0, 1, false, false);
  const staff = score.tracks[0].staves[0];
  expect(staff.capo).toBe(0);
  expect(
    staff.bars[0].voices[0].beats.map((beat) => beat.notes[0].fret),
  ).toEqual([0, 3, 3, 3]);
  expect(measurePassage(score.tracks[0]).positionShifts.value).toBe(0);
  expect(score.tracks[1].staves[0].capo).toBe(2);
  expect(midiAttacks(score)).toEqual(midiAttacks(original));
  validateTiming(original, score);
});

it("counts a note moved by both fingering passes once", () => {
  const original = importer.ScoreLoader.loadAlphaTex(":2 9.6 (3.2 7.4 4.6)");
  const { score, notesRefingered } = arrange(original, 0, 1, false, false);
  expect([...trackNotes(score.tracks[0])]).toHaveLength(4);
  expect(notesRefingered).toBe(4);
});

// These leaps have no closer position at any capo.
const hardBar = ":4 1.6 20.1 2.6 20.1";
const barre = ":1 (6.6 8.5 8.4){barre 6 full}";
const low = "1.2 3.2 1.2 3.2";

it.each([
  { name: "wide leaps", hard: hardBar, first: low, tempo: 60 },
  { name: "wide leaps", hard: hardBar, first: low, tempo: 120 },
  { name: "a full barre", hard: barre, first: low, tempo: 60 },
  { name: "a full barre", hard: barre, first: "5.2 7.2 5.2 7.2", tempo: 120 },
  ...[60, 120].map((tempo) => ({
    name: "a note held into it",
    hard: ":8 -.2 1.6 20.1 2.6 20.1 1.6 20.1 2.6",
    first: low,
    tempo,
  })),
])(
  "re-fingers the bars around $name at tempo $tempo and keeps the rest in place",
  ({ hard, first, tempo }) => {
    const original = importer.ScoreLoader.loadAlphaTex(
      `\\tempo ${tempo} :4 ${first} | ${hard} | :4 1.1 9.3 1.1 9.3`,
    );
    const { score, difficultBars } = arrange(original, 0, 1, false, false);
    const positions = (from: model.Score) =>
      from.tracks[0].staves[0].bars.map((bar) =>
        bar.voices[0].beats.flatMap((beat) =>
          beat.notes.map((note) => `${note.fret}.${note.string}`),
        ),
      );
    const [easy, kept, fixed] = positions(score);
    const [easyBefore, keptBefore, fixedBefore] = positions(original);
    expect(easy).toEqual(easyBefore);
    expect(kept).toEqual(keptBefore);
    expect(fixed).not.toEqual(fixedBefore);
    // The same note stays in one place.
    expect(new Set(fixed).size).toBe(2);
    expect(difficultBars).toEqual([2]);
    expect(midiAttacks(score)).toEqual(midiAttacks(original));
    validateTiming(original, score);
  },
);

it("re-fingers late bars of a long, busy part", () => {
  const frets = [5, 8, 5, 7, 5, 7, 5, 8, 5, 8, 5, 7, 5, 7, 5, 7];
  let seed = 7;
  const bar = () =>
    ":16 " +
    frets
      .map((fret) => {
        seed = (seed * 48271) % 2147483647;
        return `${fret + (seed % 3 === 0 ? 7 : 0)}.${1 + (seed % 6)}`;
      })
      .join(" ");
  const hard = ":8 14.4 5.2 14.4 5.2 14.4 5.2 14.4 5.2";
  const original = importer.ScoreLoader.loadAlphaTex(
    [...Array.from({ length: 40 }, bar), hard].join(" | "),
  );
  const { score, difficultyWarnings } = arrange(original, 0, 2, false, false);
  expect(difficultyWarnings.find(({ bar }) => bar === 41)).toBeUndefined();
  expect(midiAttacks(score)).toEqual(midiAttacks(original));
});

it("keeps a slide's target when the arrangement is reopened", () => {
  const original = importer.ScoreLoader.loadAlphaTex(":4 5.3{sl} 8.4 7.3 r");
  const { score } = arrange(original, 0, 1, false, false);
  const reopened = importer.ScoreLoader.loadScoreFromBytes(
    new exporter.Gp7Exporter().export(score, new Settings()),
  );
  const target = (from: model.Score) =>
    [...trackNotes(from.tracks[0])][0].slideTarget?.realValue;
  expect(target(original)).toBe(62);
  expect(target(reopened)).toBe(62);
});

// From the forum report: Cadd9, G/B, two Em strums and G5, which used to lose their inner strings.
it.each([1, 2] as const)(
  "keeps every strum of a chord in one shape at level %i",
  (level) => {
    const original = importer.ScoreLoader.loadAlphaTex(
      String.raw`:4 (3.5 2.4 0.3 3.2 0.1){ch "D"} (3.5 2.4 0.3 3.2 0.1) (2.5 0.4 0.3 3.2) (2.5 2.4 0.3 0.2 0.1) |
      (0.6 2.5 2.4 0.3 0.2 0.1) (3.6 0.4 0.3 3.2 3.1) (0.4 2.3 3.2 2.1) r`,
    );
    const { score, chordNotesRemoved, notesRefingered, difficultBars } =
      arrange(original, 0, level, false, false);
    expect({ chordNotesRemoved, notesRefingered, difficultBars }).toEqual({
      chordNotesRemoved: 0,
      notesRefingered: 0,
      difficultBars: [],
    });
    expect(midiAttacks(score)).toEqual(midiAttacks(original));
  },
);

it("merges fast strums of one chord but keeps a fast tune", () => {
  const strum = "(3.5 2.4 0.3 3.2 0.1)";
  const original = importer.ScoreLoader.loadAlphaTex(
    `\\ts 3 4 :4 ${strum} :16 ${strum} ${strum} ${strum} ${strum} :4 ${strum} | :4 0.1 :16 0.1 0.1 0.1 0.1 :4 0.1`,
  );
  const { score, difficultBars } = arrange(original, 0, 1, false, false);
  const [strummed, picked] = score.tracks[0].staves[0].bars.map(
    (bar) => bar.voices[0].beats.length,
  );
  expect([strummed, picked]).toEqual([4, 6]);
  expect(difficultBars).toEqual([2]);
  validateTiming(original, score);
});

it("keeps a chord whole when the next tune note sounds over it", () => {
  const original = importer.ScoreLoader.loadAlphaTex(
    ":2 (1.5 3.4 3.3 2.2) (-.5 -.4 -.3 -.2 1.1)",
  );
  const { score, chordNotesRemoved, difficultBars } = arrange(
    original,
    0,
    1,
    false,
    false,
  );
  expect(chordNotesRemoved).toBe(0);
  expect(difficultBars).toEqual([1]);
  expect(midiAttacks(score)).toEqual(midiAttacks(original));
});

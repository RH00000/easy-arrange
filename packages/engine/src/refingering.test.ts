import { importer, type model } from "@coderline/alphatab";
import { expect, it } from "vitest";
import { arrange, trackNotes } from "./index";

function refinger(tex: string, level: 1 | 2 = 1) {
  const original = importer.ScoreLoader.loadAlphaTex(tex);
  const { score } = arrange(original, 0, level, false, false);
  const pitches = (from: model.Score) =>
    [...trackNotes(from.tracks[0])].map((note) => note.realValue);
  expect(pitches(score)).toEqual(pitches(original));
  const notes = [...trackNotes(score.tracks[0])];
  return {
    notes,
    tab: score.tracks[0].staves[0].bars.map((bar) =>
      bar.voices
        .flatMap((voice) => voice.beats)
        .map((beat) =>
          beat.notes.map((note) => `${note.fret}.${7 - note.string}`).join("+"),
        )
        .join(" "),
    ),
  };
}

it("keeps the hand in place over a bar line when there is no time to move", () => {
  const run = (rest: string) =>
    refinger(
      `\\tempo 160 :16 ${"15.1 12.1 15.2 12.2 ".repeat(4)}| ${rest} 3.1 5.1 3.1 5.1 x.6`,
      2,
    ).tab.at(-1);
  expect(run(":16")).toBe("12.3 14.3 12.3 14.3 0.6");
  expect(run(":1 r | :1 r | :16")).toBe("3.1 5.1 3.1 5.1 0.6");
});

it("moves both ends of a hammer-on to the same string", () => {
  const { notes } = refinger(":4 12.3{h} 14.3 12.3{sl} 14.3");
  expect(notes[0].fret).toBeLessThan(6);
  expect(notes[0].hammerPullDestination).toBe(notes[1]);
  expect(notes[2].slideTarget).toBe(notes[3]);
  expect(notes[1].string).toBe(notes[0].string);
  expect(notes[3].string).toBe(notes[2].string);
});

it("lowers a ringing pattern and keeps every note ringing as long", () => {
  const { tab } = refinger(
    ":8 7.6{lr} 5.4{lr} 7.3{lr} 5.4{lr} 7.3{lr} 5.4{lr} 7.3{lr} 5.4{lr}",
  );
  expect(tab).toEqual(["2.5 0.3 3.2 0.3 3.2 0.3 3.2 0.3"]);
});

it("counts a note written in two voices once", () => {
  const { tab } = refinger(
    String.raw`\ts (2 4) :2 (0.5 3.4 4.3 3.2) | r
\voice
:2 3.2 | r`,
    2,
  );
  expect(tab[0]).toBe("0.5+3.4+4.3+3.2 3.2");
});

it("moves a power chord to lower frets as one shape", () => {
  const { tab } = refinger(":2 (7.6 9.5 9.4) x.6");
  expect(tab).toEqual(["2.5+4.4+4.3 0.6"]);
});

it("keeps a comfortable fingering as written", () => {
  const tune = "1.2 3.2 0.1 1.1 3.1 1.1 0.1 3.2";
  expect(refinger(`:8 ${tune}`).tab).toEqual([tune]);
});

it("keeps an open pedal and the tune beside it on separate strings", () => {
  const { tab } = refinger(
    "\\tempo 90 \\ts (3 4) :16 7.5 0.2 9.4 0.2 10.4 0.2 7.4 0.2 9.4 0.2 10.5 x.6",
  );
  expect(tab).toEqual(["2.4 0.2 4.3 0.2 5.3 0.2 2.3 0.2 4.3 0.2 5.4 0.6"]);
});

// The muted last note keeps the capo off.
it.each([
  ["a held chord shape", "\\tempo 140", "7.3 5.1 5.2 5.1 7.3 5.1 5.2 0.6"],
  ["a box high on the neck", "", "12.4 15.2 14.3 12.3 15.1 14.3 14.1 0.6"],
])("keeps %s that is picked one string at a time", (_, tempo, shape) => {
  const { tab } = refinger(`${tempo} :8 ${shape.replace("0.6", "x.6")}`);
  expect(tab).toEqual([shape]);
});

it("keeps one shape for a grip that slides along the neck", () => {
  const grips = "5.2+5.3+5.5 7.2+7.3+7.5 10.2+10.3+10.5";
  const { notes } = refinger(
    `\\tempo 90 :4 ${grips.replace(/\S+/g, (grip) => `(${grip.replaceAll("+", " ")})`)} r`,
    2,
  );
  const frets = [0, 3, 6].map((i) =>
    notes.slice(i, i + 3).map((note) => `${note.string}:${note.fret}`),
  );
  const slide = (from: string[], to: string[]) =>
    new Set(
      to.map((note, i) => {
        const [string, fret] = note.split(":").map(Number);
        const [oldString, oldFret] = from[i].split(":").map(Number);
        return `${string - oldString} ${fret - oldFret}`;
      }),
    );
  expect([...slide(frets[0], frets[1])]).toEqual(["0 2"]);
  expect([...slide(frets[1], frets[2])]).toEqual(["0 3"]);
});

it("doesn't move a chord up the neck to stay near a note the hand let go of", () => {
  const chord = "(1.5 3.4 3.3)";
  const { tab } = refinger(
    `\\tempo 116 :8 5.2{lr} 6.1{lr} ${chord} ${chord} ${chord} ${chord} ${chord} ${chord}`,
  );
  expect(tab[0].split(" ").slice(2)).toEqual(Array(6).fill("1.5+3.4+3.3"));
});

it("keeps a bass note that rings under later notes", () => {
  const { score } = arrange(
    importer.ScoreLoader.loadAlphaTex(
      String.raw`\tempo 80 \ts (3 4) :2 3.2 :4 3.2 | r
\voice
:4 r :2 4.4 | r
\voice
:2 2.5{d} | r
\voice
:8 3.2 r 4.4 4.3 3.2 4.3 | r`,
    ),
    0,
    1,
    false,
    false,
  );
  expect([...trackNotes(score.tracks[0])].map((n) => n.realValue)).toContain(
    47,
  );
});

it.each([
  { name: "a grip", grip: "(14.6 3.5 3.3)", level: 1 },
  { name: "a grip", grip: "(14.6 3.5 3.3)", level: 2 },
  { name: "a chord shape", grip: "(14.6 3.5 3.4)", level: 1 },
  { name: "a chord shape", grip: "(14.6 3.5 3.4)", level: 2 },
] as const)(
  "re-fingers $name that no hand can hold, whatever comes later (level $level)",
  ({ grip, level }) => {
    // The ringing notes hold each other in place, which leaves the search few ways on.
    const { notes } = refinger(
      `:4 ${grip} r x.6 r | :4 (5.3{lr} 10.2{lr}) 10.1{lr} (2.1{lr} 5.2{lr} 5.3{lr}) (8.1{lr} 2.2{lr})`,
      level,
    );
    const frets = notes.slice(0, 3).map((note) => note.fret);
    const pressed = frets.filter((fret) => fret > 0);
    expect(Math.max(...pressed) - Math.min(...pressed)).toBeLessThan(5);
  },
);

it("gets past one dead end after another", () => {
  // Each repeat only shows its dead end once the search is past the one before.
  const phrase =
    ":4 (2.4{lr} 8.1{lr}) (5.4{lr} 2.3{lr}) (0.5{lr} 5.1{lr}) (8.3{lr} 5.6{lr}) | :4 r (10.6{lr} 11.4{lr}) r 3.6{lr}";
  const { notes } = refinger(
    [":4 (14.6 3.5 3.3) r x.6 r", ...Array<string>(3).fill(phrase)].join(" | "),
    2,
  );
  const frets = notes.slice(0, 3).map((note) => note.fret);
  const pressed = frets.filter((fret) => fret > 0);
  expect(Math.max(...pressed) - Math.min(...pressed)).toBeLessThan(5);
});

it("keeps ring lengths when two voices ring on one string", () => {
  const { tab } = refinger(
    String.raw`\voice :8 13.3{lr} 0.3 r r r r r r | r | r
\voice
:8 10.3{lr} r r r r r r r | r | r`,
    2,
  );
  expect(tab).toHaveLength(3);
});

it("keeps a ring that is cut after its voice ended early", () => {
  // Bar 1 is an eighth short, and the next note on the string comes after that gap.
  const { notes } = refinger(
    ":8 9.4{lr} 7.3 9.4 7.3 9.4 7.3 12.3{lr} | :8 7.3{lr} 9.4{lr} 7.2{lr} 9.4 7.3 7.2 9.4 7.3",
    2,
  );
  expect(notes[7].string).toBe(notes[6].string);
});

it.each([0, 1])("ignores a written tempo of 0 in bar %i", (bar) => {
  const read = (zero: boolean) => {
    const original = importer.ScoreLoader.loadAlphaTex(
      Array(12)
        .fill(String.raw`\tempo 120 :8 12.1 15.1 12.2 15.2 14.3 12.3 16.4 12.4`)
        .join(" | "),
    );
    if (zero) original.masterBars[bar].tempoAutomations[0].value = 0;
    const { score } = arrange(original, 0, 1, false, false);
    return [
      score.tracks[0].staves[0].capo,
      ...[...trackNotes(score.tracks[0])].map(({ string, fret }) => [
        string,
        fret,
      ]),
    ];
  };
  expect(read(true)).toEqual(read(false));
});

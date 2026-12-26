import { importer, model } from "@coderline/alphatab";
import { expect, it } from "vitest";
import {
  arrange,
  difficultyProfiles,
  gradeTrack,
  measurePassage,
  planArrangements,
} from "./index";

function measure(tex: string) {
  return measurePassage(importer.ScoreLoader.loadAlphaTex(tex).tracks[0]);
}

it("measures overlapping voices, half-open attack windows and tied notes", () => {
  const result =
    measure(String.raw`\ts 2 4 :4 (2.6 4.5) -.6 | :8 2.6 0.5 3.6 3.6
\voice
:8 r 7.3 :4 5.2 | :4 r r`);

  expect(result).toMatchObject({
    fretSpan: { value: 5, bars: [1] },
    attacksPerQuarter: { value: 3, bars: [1] },
    chordSize: { value: 3, bars: [1] },
    positionShifts: { value: 0, bars: [] },
    shortestAttackTicks: { value: 480, bars: [1, 2] },
  });
});

it("counts a leading grace attack and measures tuplet and dotted subdivisions", () => {
  expect(measure(":4 3.6 {gr bb} (5.6 5.5 5.4) r r r")).toMatchObject({
    attacksPerQuarter: { value: 2, bars: [1] },
    chordSize: { value: 3, bars: [1] },
    shortestAttackTicks: { value: 120, bars: [1] },
    techniques: { grace: [1] },
  });
  expect(measure(":8 2.6{tu 3}*3 | :16 2.6{d} r r r")).toMatchObject({
    attacksPerQuarter: { value: 3, bars: [1] },
    shortestAttackTicks: { value: 240, bars: [2] },
  });
  expect(measure(":8 2.6{tu 3}*3").shortestAttackTicks).toEqual({
    value: 320,
    bars: [1],
  });
});

it("counts one Beginner onset across voices and one Intermediate attack per strum", () => {
  const score = importer.ScoreLoader.loadAlphaTex(String.raw`
    \ts (2 4) :8 (0.6 2.5) (0.6 2.5) :4 r | :2 r
    \voice
    :8 (0.2 0.1) (0.2 0.1) :4 r | :2 r`);
  expect(measurePassage(score.tracks[0], 1).attacksPerQuarter.value).toBe(2);
  expect(measurePassage(score.tracks[0], 2).attacksPerQuarter.value).toBe(8);
  expect(gradeTrack(score.tracks[0]).level).toBe(1);
});

it("counts separate onset times for Beginner regardless of the chord shape or tuning", () => {
  const score = importer.ScoreLoader.loadAlphaTex(
    ":16 (0.6 2.5 2.4 1.3 0.2 0.1)*3 0.1",
  );
  expect(measurePassage(score.tracks[0], 1)).toMatchObject({
    attacksPerQuarter: { value: 4, bars: [1] },
    chordSize: { value: 6, bars: [1] },
  });
  expect(measurePassage(score.tracks[0]).attacksPerQuarter.value).toBe(4);
  const alternate = importer.ScoreLoader.loadAlphaTex(
    String.raw`\tuning e4 b3 g3 d3 a2 d2 :1 (0.6 2.5 2.4 1.3 0.2 0.1)`,
  );
  expect(measurePassage(alternate.tracks[0], 1).attacksPerQuarter.value).toBe(
    1,
  );
  expect(gradeTrack(alternate.tracks[0]).level).toBe(1);
});

it("includes a held tie in chord size and counts only its initial attack", () => {
  expect(measure(":4 2.6 (-.6 3.5 4.4) r r")).toMatchObject({
    chordSize: { value: 3, bars: [1] },
    attacksPerQuarter: { value: 1, bars: [1] },
  });
  const tied = importer.ScoreLoader.loadAlphaTex(":8 0.1 -.1 :4 r r r");
  expect(measurePassage(tied.tracks[0], 1).attacksPerQuarter.value).toBe(1);
});

it.each([
  ["two fretted strings", "(0.1 0.2 2.3 2.5).1", 1],
  ["three fretted strings", "(0.1 1.2 2.3 3.4).1", 1],
  ["four fretted strings", "(1.1 1.2 2.3 3.4).1", 2],
  [
    "duplicate string across voices",
    String.raw`(0.1 0.2 2.3).1 | r.1
    \voice
    2.3.1 | r.1`,
    2,
  ],
  ["four strings with a wide span", "(0.1 0.2 1.3 5.4).1", 2],
  ["five strings", "(0.1 0.2 0.3 2.4 2.5).1", 1],
  ["five fretted strings in a barre shape", "(1.1 1.2 2.3 3.4 3.5).1", 2],
  ["five fretted strings", "(1.1 1.2 2.3 3.4 4.5).1", 3],
] as const)("grades four-note allowance with %s", (_name, tab, level) => {
  const score = importer.ScoreLoader.loadAlphaTex(tab);
  expect(gradeTrack(score.tracks[0]).level).toBe(level);
});

it("counts a note marked let ring through another string but stops at a rest", () => {
  expect(measure(":4 2.6{lr} 3.5 r 9.4")).toMatchObject({
    chordSize: { value: 2, bars: [1] },
    fretSpan: { value: 1, bars: [1] },
    techniques: { "let ring": [1] },
  });
});

it("resets fretting position at each bar and ignores open-only events", () => {
  expect(measure(":4 2.6 0.5 2.6 r | 8.6 r 0.4 8.6")).toMatchObject({
    fretSpan: { value: 0, bars: [] },
    positionShifts: { value: 0, bars: [] },
  });
});

it.each([
  ["four adjacent frets", ":4 5.6 8.5 6.4 7.3", 0],
  ["a fifth fret", ":4 5.6 8.5 9.4 6.3", 1],
  ["notes that drift out of one position", ":4 5.6 7.6 9.6 11.6", 1],
  ["a jump and back", ":4 1.6 9.6 1.6 9.6", 3],
  ["a wide stretch, then its lowest fret", ":4 (1.6 6.5) 1.6 r r", 0],
  ["a wide stretch, then its highest fret", ":4 (1.6 6.5) 6.5 r r", 1],
] as const)(
  "counts a hand shift only outside four frets: %s",
  (_name, tab, shifts) => {
    expect(measure(tab).positionShifts.value).toBe(shifts);
  },
);

it("counts tied notes that keep sounding under a later beat", () => {
  expect(measure(":4 (1.6 3.5 3.4) 8.1 (-.6 -.5 -.4) r")).toMatchObject({
    chordSize: { value: 4, bars: [1] },
    fretSpan: { value: 7, bars: [1] },
  });
});

it("reports techniques on the original and measures the arrangement separately", () => {
  const score = importer.ScoreLoader.loadAlphaTex(
    ":4 2.6{h} 4.6{h} 2.6{sl} 4.6{v} | 2.6{umordent} r r r",
  );
  expect(measurePassage(score.tracks[0]).techniques).toEqual({
    "hammer-on": [1],
    "pull-off": [1],
    slide: [1],
    vibrato: [1],
    ornament: [2],
  });
  const { score: arrangement } = arrange(score, 0, 1, false, false);
  expect(measurePassage(arrangement.tracks[0]).techniques).toEqual({
    "hammer-on": [1],
    "pull-off": [1],
    slide: [1],
    vibrato: [1],
  });
});

it("reports partial and full barres by the number of strings they cover", () => {
  const score = importer.ScoreLoader.loadAlphaTex(
    ":4 (2.6 2.5 2.4){barre 2 half} r r r | (2.6 2.5 2.4){barre 2 full} r r r",
  );
  const track = score.tracks[0];
  expect(measurePassage(track)).toMatchObject({
    barreWidth: { value: 6, bars: [2] },
    fullBarreBars: [2],
  });
  const beat = track.staves[0].bars[1].voices[0].beats[0];
  beat.barreShape = model.BarreShape.None;
  const chord = new model.Chord();
  chord.strings = [-1, 3, 5, 3, -1, -1];
  chord.barreFrets = [3];
  track.staves[0].addChord("test", chord);
  beat.chordId = "test";
  expect(measurePassage(track)).toMatchObject({
    barreWidth: { value: 3, bars: [1, 2] },
    fullBarreBars: [],
  });
});

it("has no shortest attack or occupied metric bars for a rest-only track", () => {
  expect(measure(":1 r")).toEqual({
    fretSpan: { value: 0, bars: [] },
    attacksPerQuarter: { value: 0, bars: [] },
    chordSize: { value: 0, bars: [] },
    positionShifts: { value: 0, bars: [] },
    barreWidth: { value: 0, bars: [] },
    fullBarreBars: [],
    shortestAttackTicks: { value: null, bars: [] },
    techniques: {},
  });
});

it("lets Intermediate hold E and A shape barres, marked or not", () => {
  const grade = (tex: string) =>
    gradeTrack(importer.ScoreLoader.loadAlphaTex(tex).tracks[0]).level;
  const f = ":1 (1.6 3.5 3.4 2.3 1.2 1.1)";
  expect(grade(f)).toBe(2);
  expect(grade(`${f}{barre 1 full}`)).toBe(2);
  expect(grade(":1 (2.5 4.4 4.3 3.2 2.1){barre 2 full}")).toBe(2);
  // Neither a C shape moved up two frets nor a barre in another tuning is a standard shape.
  expect(grade(":1 (5.5 4.4 2.3 3.2 2.1){barre 2 full}")).toBe(3);
  expect(grade(`\\tuning e4 b3 g3 d3 a2 d2 ${f}`)).toBe(3);
});

it.each([
  "(0.4 2.3 3.2 2.1){bd}",
  "(x.4 x.3 x.2)",
  "2.3{g}",
  "7.3{b (0 4)}",
  "5.3{h} 7.3",
])("lets a calm passage use %s at any level", (beats) => {
  expect(gradeOf(`:4 ${beats} r r`)).toBe(1);
});

it("judges a bend by the tempo and the notes around it", () => {
  const bend = "7.3{b (0 4)}";
  const run = ":8 5.3 7.3 5.2 7.2 5.2 7.3 5.3 7.3";
  expect(gradeOf(`:4 ${bend} 5.3 r r`)).toBe(1);
  expect(gradeOf(`\\tempo 70 :8 5.3 7.3 5.2 7.2 ${bend} 7.3 5.3 7.3`)).toBe(2);
  expect(gradeOf(`\\tempo 150 :8 5.3 7.3 5.2 7.2 ${bend} 7.3 5.3 7.3`)).toBe(3);
  // The bend's own bar is as calm as the first one, but its neighbors are not.
  expect(gradeOf(`${run} | :4 ${bend} 5.3 r r | ${run}`)).toBe(2);
});

it("uses the tempo in force at each bar", () => {
  const run = ":16 0.1*16";
  expect(gradeOf(`\\tempo 60 ${run}`)).toBe(1);
  expect(gradeOf(`\\tempo 60 ${run} | \\tempo 120 ${run}`)).toBe(2);
});

it("grades the whole song, so one hard bar in twenty doesn't decide it", () => {
  const easy = Array(19).fill(":4 0.1 0.1 0.1 0.1").join(" | ");
  const hard = ":1 (1.1 1.2 2.3 3.4 4.5)";
  const song = (tex: string) =>
    planArrangements(importer.ScoreLoader.loadAlphaTex(tex).tracks[0]);
  const { grade, targets } = song(`${easy} | ${hard}`);
  expect(grade.level).toBe(1);
  expect(grade.playedBars).toBe(20);
  expect(grade.reasons.map(({ bar }) => bar)).toEqual([20]);
  // The hard bar can still be simplified.
  expect(targets).toEqual([1]);
  expect(song(`${easy} | ${hard} | ${hard}`).grade.level).toBe(3);
});

it("does not count a muted note's fret as a hand position", () => {
  expect(
    measure(":8 9.4{x} 1.1 9.4{x} 1.1 9.4{x} 1.1 9.4{x} 1.1"),
  ).toMatchObject({
    positionShifts: { value: 0 },
    fretSpan: { value: 0 },
  });
});

const gradeOf = (tex: string) =>
  gradeTrack(importer.ScoreLoader.loadAlphaTex(tex).tracks[0]).level;

it("encodes both approved difficulty profiles in musical ticks", () => {
  expect(difficultyProfiles).toEqual({
    1: {
      fretSpan: 3,
      notesPerSecond: 5,
      chordSize: 3,
      chordFingers: 3,
      positionShifts: 1,
      barreWidth: 0,
      barreShapes: false,
      shortestAttackTicks: 480,
    },
    2: {
      fretSpan: 4,
      notesPerSecond: 9,
      chordSize: 4,
      chordFingers: 4,
      positionShifts: 3,
      barreWidth: 3,
      barreShapes: true,
      shortestAttackTicks: 240,
    },
  });
});

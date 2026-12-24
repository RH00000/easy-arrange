import { importer, midi, model, Settings } from "@coderline/alphatab";
import { expect, it } from "vitest";
import { arrange, validateTiming } from "./index";

function ease(tex: string, level: 1 | 2 = 1, oneStrum = true) {
  const original = importer.ScoreLoader.loadAlphaTex(tex);
  const result = arrange(original, 0, level, false, true, oneStrum);
  validateTiming(original, result.score);
  return { ...result, original, staff: result.score.tracks[0].staves[0] };
}

/** Each beat as its name, frets from low to high, and length. "~" marks a held chord. */
function read(staff: model.Staff) {
  return staff.bars.map((bar) =>
    bar.voices[0].beats
      .map((beat) => {
        const frets = Array<string>(6).fill("x");
        for (const note of beat.notes) frets[note.string - 1] = `${note.fret}`;
        const held = beat.notes.some((note) => note.isTieDestination);
        return `${beat.chord?.name ?? ""}${held ? "~" : ""}${beat.isRest ? "rest" : frets.join("")}/${beat.duration}${".".repeat(beat.dots)}`;
      })
      .join(" "),
  );
}

const cadd9 = "(3.5 2.4 0.3 3.2 0.1)";
const d = "(0.4 2.3 3.2 2.1)";

it("gives the forum song one basic shape and one strum per chord", () => {
  const gb = "(2.5 0.4 0.3 3.2)";
  const g5 = "(3.6 x.5 0.4 0.3 3.2 3.1)";
  const { staff, grade, difficultBars, chordsSwapped, strumsJoined } = ease(
    `:8 ${Array(8).fill(cadd9).join(" ")} |
    ${gb} ${gb} ${gb} (0.6 2.5 2.4 0.3) (2.5 2.4 0.3 0.2 0.1) (2.5 2.4 0.3 0.2 0.1) (0.6 2.5 2.4 0.3 0.2 0.1) (0.6 2.5 2.4 0.3 0.2 0.1) |
    ${cadd9}{ch "D"} ${cadd9} ${cadd9} ${cadd9} ${d} ${d} ${d} ${g5} |
    (-.6 -.4 -.3 -.2 -.1) ${g5} :4 ${g5} :2 r`,
  );
  expect(read(staff)).toEqual([
    "Cx32010/1",
    "G320003/4. Em022000/2 ~022000/8",
    "Cx32010/2 Dxx0232/4. G320003/8",
    "~320003/2 rest/2",
  ]);
  expect(grade.level).toBe(1);
  expect(difficultBars).toEqual([]);
  expect([chordsSwapped, strumsJoined]).toEqual([5, 20]);
});

it("keeps the strumming unless one strum per chord is on", () => {
  const { staff, strumsJoined } = ease(
    `:4 ${cadd9}{bd} :8 ${cadd9} ${cadd9}{bu} (x.5 x.4 x.3) ${d} :4 ${d}`,
    2,
    false,
  );
  expect(read(staff)).toEqual([
    "Cx32010/4 x32010/8 x32010/8 x000xx/8 Dxx0232/8 xx0232/4",
  ]);
  expect(staff.bars[0].voices[0].beats.map((beat) => beat.brushType)).toEqual([
    model.BrushType.BrushDown,
    model.BrushType.None,
    model.BrushType.BrushUp,
    model.BrushType.None,
    model.BrushType.None,
    model.BrushType.None,
  ]);
  expect(strumsJoined).toBe(0);
});

it("keeps an easy chord where swapping it would make the hand jump", () => {
  const bm = "(9.4 7.3 7.2 7.1)";
  const { staff } = ease(`:2 ${bm} (9.4 7.3) | ${bm} ${bm}`, 2, false);
  expect(
    staff.bars[0].voices[0].beats[0].notes.map(({ fret }) => fret),
  ).toEqual([9, 7, 7, 7]);
  expect(read(staff)[1]).toBe("Bmx24432/2 x24432/2");
});

it("names chords by their usual shape in a lowered tuning", () => {
  const { staff } = ease(
    `\\tuning eb4 bb3 gb3 db3 ab2 eb2 :2 (0.4 2.3 3.2) ${d}`,
  );
  expect(read(staff)).toEqual(["Dxx0232/1"]);
});

it("uses a capo to turn barre chords into open shapes and keeps the tune's pitch", () => {
  const { original, staff } = ease(
    `:2 (1.5 3.4 3.3 3.2 1.1) (1.4 3.3 4.2 3.1) | (1.6 3.5 3.4 2.3 1.2 1.1) (3.6 5.5 5.4 3.3 3.2 3.1) | :4 3.2 6.2 1.2 3.2`,
  );
  expect(staff.capo).toBe(3);
  expect(read(staff)).toEqual([
    "Bb320003/2 Ebx32010/2",
    "Fxx0232/2 Gm022000/2",
    // The third note is below the capo on its string, so it moves to the next one.
    "xxxx0x/4 xxxx3x/4 xxx2xx/4 xxxx0x/4",
  ]);
  const pitches = (score: model.Score) => {
    const file = new midi.MidiFile();
    const handler = new midi.AlphaSynthMidiFileHandler(file, true);
    new midi.MidiFileGenerator(score, new Settings(), handler).generate();
    return file.events
      .filter((event) => event instanceof midi.NoteOnEvent)
      .filter(({ tick }) => tick >= 7680)
      .map(({ noteKey }) => noteKey);
  };
  expect(pitches(staff.track.score)).toEqual(pitches(original));
});

it("keeps barre chords at Intermediate instead of adding a capo", () => {
  const { staff } = ease(
    ":2 (1.6 3.5 3.4 2.3 1.2 1.1) (1.5 3.4 3.3 3.2 1.1)",
    2,
  );
  expect(staff.capo).toBe(0);
  expect(read(staff)).toEqual(["F133211/2 x13331/2"]);
});

it("uses close relatives for barre chords at Beginner and real ones at Intermediate", () => {
  const tex = `:2 (1.6 3.5 3.4 2.3 1.2 1.1) (2.5 4.4 4.3 3.2 2.1) | (2.5 4.4 4.3 4.2 2.1) (0.6 2.5 2.4 0.3 0.2 0.1) | :1 (0.5 2.4 2.3 1.2 0.1) | (3.5 2.4 0.3 1.2 0.1)`;
  const beginner = ease(tex);
  expect(read(beginner.staff).slice(0, 2)).toEqual([
    "Fmaj7xx3210/2 Bm7x20202/2",
    "x24442/2 Em022000/2",
  ]);
  expect(beginner.difficultBars).toEqual([2]);
  const intermediate = ease(tex, 2);
  expect(intermediate.difficultBars).toEqual([]);
  expect(read(intermediate.staff).slice(0, 2)).toEqual([
    "F133211/2 Bmx24432/2",
    "Bx24442/2 Em022000/2",
  ]);
});

it("leaves picked notes, linked chords and shared bars as written", () => {
  const { staff, chordsSwapped } = ease(
    String.raw`:4 3.5 ${cadd9} 0.4 ${cadd9} | (0.4 2.3 3.2 2.1{h}) (0.4 2.3 3.2 3.1) r r | ${cadd9} ${cadd9} r r
    \voice :1 r | r | :4 r 0.6 r r`,
  );
  expect(read(staff)).toEqual([
    "x3xxxx/4 Cx32010/4 xx0xxx/4 x32010/4",
    "xx0232/4 xx0233/4 rest/4 rest/4",
    "x32030/4 x32030/4 rest/4 rest/4",
  ]);
  expect(chordsSwapped).toBe(2);
});

it("leaves muted hits and chords held from two beats alone", () => {
  const { staff } = ease(
    ":4 (5.1 x.2 x.3) (3.5 2.4 0.3) (0.2 0.1) (-.4 -.3 -.2)",
  );
  expect(read(staff)).toEqual(["xxx005/4 x320xx/4 xxxx00/4 ~xx200x/4"]);
});

it("keeps a chord that a hammer-on passes over", () => {
  const { staff } = ease(":4 1.2{h} (3.6 5.5 5.4) 3.2 r");
  expect(read(staff)).toEqual(["xxxx1x/4 355xxx/4 xxxx3x/4 rest/4"]);
});

it("does not cover a muted hit that a later note is tied to", () => {
  const { staff } = ease(`:4 ${cadd9} (x.5 x.4 x.3) (-.5 -.4 -.3) r`);
  expect(staff.bars[0].voices[0].beats).toHaveLength(4);
});

it("joins triplet and swung strums only where they meet the beat", () => {
  const triplet = `${d}{tu 3}`;
  const { staff } = ease(
    String.raw`\tf triplet8th :8 ${d} ${d} ${d} 0.1 :2 r | \tf none :8 ${triplet} ${triplet} ${triplet} ${triplet} ${triplet} 0.1{tu 3} :2 r`,
  );
  expect(read(staff)).toEqual([
    "Dxx0232/4 xx0232/8 xxxxx0/8 rest/2",
    "xx0232/4 xx0232/8 xx0232/8 xxxxx0/8 rest/2",
  ]);
});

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
    "Bxxx442/2 Em022000/2",
  ]);
  expect(beginner.difficultBars).toEqual([]);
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

it("keeps holding a chord under a new tune note", () => {
  // Eb with its top note played again, then a tune note over the held chord, then a new chord.
  const { staff } = ease(
    `:2 r (6.5 5.3 3.4 4.2) | (-.5 -.3 -.4 -.2) 6.1 |
    (5.1 -.5 -.3 -.4 -.2) :4 (3.1 -.5 -.3 -.4 -.2) (1.6 3.5 3.4 2.3 1.2) |
    :1 (3.6 5.5 5.4 4.3 3.2 3.1)`,
    1,
    false,
  );
  const [over, under] = staff.bars[2].voices[0].beats;
  for (const beat of [over, under])
    expect(
      beat.notes.filter((note) => !note.isTieDestination).length,
    ).toBeLessThan(2);
  // The hand can't hold one grip and strike another.
  for (const { notes } of staff.bars.flatMap(({ voices }) => voices[0].beats))
    for (const note of notes.filter(({ isTieDestination }) => isTieDestination))
      expect([note.string, note.fret]).toEqual([
        note.tieOrigin!.string,
        note.tieOrigin!.fret,
      ]);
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

it("keeps power chord riffs, even where the song has the full chord", () => {
  const { staff } = ease(
    ":4 (0.6 2.5 2.4) (0.6 2.5 2.4) (3.6 5.5 5.4) (3.6 5.5 5.4) | :1 (0.6 2.5 2.4 1.3 0.2 0.1) | (3.6 5.5 5.4 4.3 3.2 3.1)",
    1,
    false,
  );
  expect(read(staff)).toEqual([
    "022xxx/4 022xxx/4 355xxx/4 355xxx/4",
    "E022100/1",
    "G320003/1",
  ]);
});

it("moves the picked notes of a grip with its strum", () => {
  const strum = "(7.4 7.3 7.2)";
  const { staff, difficultBars } = ease(
    `\\tempo 80 :8 5.5 ${strum} 5.5 ${strum} (5.5 7.4) ${strum} 7.4 ${strum}`,
    1,
    false,
  );
  // The D in the bass and the A above it stay at pitch on the open D shape.
  expect(read(staff)).toEqual([
    "xx0xxx/8 Dxx0232/8 xx0xxx/8 xx0232/8 xx02xx/8 xx0232/8 xxx2xx/8 xx0232/8",
  ]);
  expect(difficultBars).toEqual([]);
});

it("holds the main chord through a quick change that returns to it", () => {
  const g = "(3.6 2.5 0.4 0.3 0.2 3.1)";
  const am = "(0.5 2.4 2.3 1.2 0.1)";
  const tex = (bpm: number) => `\\tempo ${bpm} :4 ${g} ${am} ${g} ${g}`;
  expect(read(ease(tex(120), 1, false).staff)).toEqual([
    "G320003/4 ~320003/4 320003/4 320003/4",
  ]);
  const kept = ["G320003/4 Amx02210/4 G320003/4 320003/4"];
  expect(read(ease(tex(50), 1, false).staff)).toEqual(kept);
  expect(read(ease(tex(120), 2, false).staff)).toEqual(kept);
});

it("keeps a quick change that leads on to another chord", () => {
  const { staff } = ease(
    `\\tempo 120 :4 ${d} (3.6 2.5 0.4 0.3 0.2 3.1) (0.5 2.4 2.3 2.2 0.1) r`,
    1,
    false,
  );
  expect(read(staff)).toEqual(["Dxx0232/4 G320003/4 Ax02220/4 rest/4"]);
  const beforeRest = ease(
    `\\tempo 120 :8 ${d} ${d} ${d} (3.6 2.5 0.4 0.3 0.2 3.1) r ${d} ${d} ${d}`,
    1,
    false,
  );
  expect(read(beforeRest.staff)[0]).toContain("G320003/8 rest/8 Dxx0232/8");
});

it("judges low and high halves of a strum as one grip", () => {
  const { staff } = ease(
    ":4 (1.5 3.4 3.3) (3.3 3.2 1.1) (1.5 3.4 3.3) (3.3 3.2 1.1) | :1 (3.5 2.4 0.3 1.2 0.1) | (0.4 2.3 3.2 2.1) | (0.5 2.4 2.3 1.2 0.1)",
    1,
    false,
  );
  expect(read(staff)[0]).toBe("Bbmaj7xx3210/4 xx3210/4 xx3210/4 xx3210/4");
});

it("keeps strums of only the low or high strings apart from full ones", () => {
  // A and Bm barre chords, each strummed whole, then on part of its strings. Capo 2 makes them open G and Am shapes.
  const tex = `:4 (5.6 7.5 7.4 6.3 5.2) (5.6 7.5 7.4) (5.6 7.5 7.4 6.3 5.2) (7.4 6.3 5.2) |
    (7.6 9.5 9.4 7.3 7.2) (7.6 9.5 9.4) (7.6 9.5 9.4 7.3 7.2) (9.4 7.3 7.2)`;
  expect(read(ease(tex, 1, false).staff)).toEqual([
    "A320003/4 320xxx/4 320003/4 xxx003/4",
    "Bmx02210/4 x022xx/4 x02210/4 xxx210/4",
  ]);
  // One strum per chord still holds the whole shape.
  expect(read(ease(tex).staff)).toEqual(["A320003/1", "Bmx02210/1"]);
});

it("finds the basic shapes in a drop tuning and on seven strings", () => {
  const strum = "(3.5 5.4 5.3 5.2 3.1)";
  const drop = String.raw`\tuning e4 b3 g3 d3 a2 d2 `;
  const seven = String.raw`\tuning e4 b3 g3 d3 a2 e2 b1 `;
  expect(
    ease(`${drop} :1 ${strum}`).staff.bars[0].voices[0].beats[0].chord?.name,
  ).toBe("C");
  const beat = ease(`${seven} :1 ${strum}`).staff.bars[0].voices[0].beats[0];
  expect(beat.notes.map(({ string, fret }) => [string, fret])).toEqual([
    [3, 3],
    [4, 2],
    [5, 0],
    [6, 1],
    [7, 0],
  ]);
});

it("uses a capo at Intermediate when most of the song is barre chords", () => {
  const { staff } = ease(
    ":2 (1.6 3.5 3.4 2.3 1.2 1.1) (1.5 3.4 3.3 3.2 1.1) | (3.6 5.5 5.4 3.3 3.2 3.1) (3.5 5.4 5.3 4.2 3.1)",
    2,
    false,
  );
  expect(staff.capo).toBeGreaterThan(0);
});

it("leaves an easy chord beside chords that stay high on the neck", () => {
  const { staff } = ease(
    ":4 (10.3 9.2 7.1) (9.3 8.2 8.1) (10.3 9.2 7.1) (9.3 8.2 8.1)",
    2,
    false,
  );
  // Only the chord with no name has to stay, but an open C between two of them would be a jump.
  expect(read(staff)).toEqual(["xxx1097/4 xxx988/4 xxx1097/4 xxx988/4"]);
});

it("keeps a power chord on four strings beside its full chord elsewhere", () => {
  const power = "(5.6 7.5 7.4 9.3)";
  const { staff } = ease(
    `:2 (0.6 2.5 2.4 1.3 0.2 0.1) (0.5 2.4 2.3 2.2 0.1) | :4 ${power} ${power} ${power} ${power}`,
    1,
    false,
  );
  const pitches = staff.bars[1].voices[0].beats.flatMap(({ notes }) =>
    notes.map(({ realValue }) => realValue % 12),
  );
  expect(new Set(pitches)).toEqual(new Set([9, 4]));
});

it("keeps a tune played on top of chords", () => {
  const tex =
    "\\tempo 120 :8 (12.3 13.2 12.1) (10.3 11.2 10.1) (9.3 10.2 8.1) (7.3 8.2 7.1) :2 (5.3 6.2 5.1)";
  expect(read(ease(tex, 1, false).staff)).toEqual([
    "xxx121312/8 xxx101110/8 xxx9108/8 xxx787/8 xxx565/2",
  ]);
  // E7 between two D minors has the tune's E on top, so the open shapes can carry it.
  const { staff } = ease(
    "\\tempo 120 :8 (5.5 7.4 5.3 6.2) (5.5 6.4 4.3 5.2) (5.5 7.4 5.3 6.2) r :2 r",
    1,
    false,
  );
  expect(read(staff)[0]).toContain("Dmxx0231/8 E7020100/8 Dmxx0231/8");
});

it("moves a lone bass note by an octave, but not one in a bass line", () => {
  const strum = "(5.4 5.3 5.2)";
  const lone = ease(`:4 5.6 ${strum} 5.6 ${strum}`, 1, false);
  const line = ease(`:4 ${d} 4.5 2.5 0.5`, 1, false);
  const pitches = ({ staff }: typeof lone) =>
    staff.bars[0].voices[0].beats
      .filter(({ notes }) => notes.length === 1)
      .map(({ notes }) => notes[0].realValue);
  expect(new Set(pitches(lone)).size).toBe(1);
  expect(pitches(line)).toEqual([49, 47, 45]);
});

it("keeps an open bass string under a barre at Intermediate", () => {
  const { staff } = ease(
    ":1 (0.6 4.5 6.4 6.3 4.2 4.1) | :4 0.6 0.5 0.4 0.3",
    2,
    false,
  );
  expect(read(staff)[0]).toBe("046644/1");
});

it("keeps a dominant seventh that the song uses, and drops one in passing", () => {
  const { staff } = ease(
    ":1 (5.6 7.5 5.4 6.3 5.2 5.1) | (5.5 7.4 5.3 7.2 5.1) | (7.5 6.4 7.3 7.2)",
    1,
    false,
  );
  expect(read(staff)).toEqual(["A7x02020/1", "D7xx0212/1", "E7020100/1"]);
  const g = "(3.6 5.5 5.4 4.3 3.2 3.1)";
  const plain = ease(
    `:1 ${g} | ${g} | (3.6 5.5 3.4 4.3 3.2 3.1) | ${g}`,
    1,
    false,
  );
  expect(read(plain.staff).join()).not.toContain("G7");
});

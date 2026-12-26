/** Draws one bar as text tab. */
import { pitchName, secondsAt, type Note, type Part } from "./model.ts";

export function describe(part: Part) {
  const strings = [...part.tuning].reverse().map(pitchName).join(" ");
  const bpm = [...new Set(part.tempos.map((t) => Math.round(t.bpm)))];
  return `tuning ${strings}, ${part.capo ? `capo ${part.capo}` : "no capo"}, ${bpm.slice(0, 4).join("/")} bpm, ${part.bars.length} bars`;
}

function fretText(note: Note, tied: boolean) {
  if (tied) return `(${note.fret})`;
  let text = note.dead ? "x" : String(note.fret);
  if (note.harmonic) text = `<${text}>`;
  if (note.tap) text = `t${text}`;
  else if (note.slide) text = `/${text}`;
  else if (note.slur) text = `h${text}`;
  if (note.bend)
    text += `${note.bendKind === "prebend" ? "pb" : "b"}${note.bend}${note.bendKind === "release" ? "r" : ""}`;
  if (note.vibrato) text += "~";
  if (note.tremolo) text += "=";
  return text;
}

const values: Record<number, string> = {
  1: "w",
  2: "h",
  4: "q",
  8: "e",
  16: "s",
  32: "t",
  64: "x",
};

/**
 * One column per beat, highest string on top. Marks: h slur, / slide, b bend in semitones,
 * ~ vibrato, x dead, () tied, <> harmonic, = tremolo. Rhythm row: w h q e s t, dot, tuplet, r rest.
 */
export function barLines(part: Part, index: number): string[] {
  const bar = part.bars[index];
  const ticks = [
    ...new Set([
      ...bar.beats.map((b) => b.start),
      ...bar.notes.map((n) => n.start),
    ]),
  ].sort((a, b) => a - b);
  const count = part.tuning.length;
  const names = part.tuning.map((p) =>
    pitchName(p)
      .replace(/-?\d+$/, "")
      .padEnd(2),
  );
  const lines = names.map((name) => `   ${name}|-`);
  let rhythm = "      ";
  for (const tick of ticks) {
    const cells: string[] = names.map(() => "");
    const put = (note: Note, tied: boolean) => {
      const row = count - note.string;
      if (row in cells) cells[row] += fretText(note, tied);
    };
    for (const note of bar.notes) if (note.start === tick) put(note, false);
    for (const note of bar.tied) if (note.start === tick) put(note, true);
    // With several voices, the shortest value shows when the next thing happens.
    const beat = bar.beats
      .filter((b) => b.start === tick)
      .sort((a, b) => Number(a.rest) - Number(b.rest) || a.ticks - b.ticks)[0];
    const mark = beat
      ? `${values[beat.value] ?? "?"}${".".repeat(beat.dots)}${beat.tuplet || ""}${beat.rest ? "r" : ""}`
      : "";
    const width = Math.max(mark.length, ...cells.map((c) => c.length)) + 1;
    cells.forEach((cell, row) => (lines[row] += cell.padEnd(width, "-")));
    rhythm += mark.padEnd(width);
  }
  const seconds =
    secondsAt(part, bar.start + bar.ticks) - secondsAt(part, bar.start);
  return [
    ...lines.map((line) => `${line}|`),
    `${rhythm}  ${bar.numerator}/${bar.denominator}, ${seconds.toFixed(1)} s`,
  ];
}

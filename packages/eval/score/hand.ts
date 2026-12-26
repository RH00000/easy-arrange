/** What the fretting hand has to do for one set of notes. Limits from docs/LEVELS.md sections 4 and 11. */
import type { Note, Part } from "./model.ts";

export const spanMm = (low: number, high: number, capo = 0) =>
  648 * (2 ** (-(low + capo) / 12) - 2 ** (-(high + capo) / 12));

export type Grip = {
  fretted: number;
  fingers: number;
  /** Strings under one flattened finger. 0 when no barre is needed. */
  barre: number;
  mm: number;
  low: number;
  high: number;
  innerMutes: number;
};

type Stop = Pick<Note, "string" | "fret">;

export function gripOf(
  notes: (Stop & Pick<Note, "dead">)[],
  capo: number,
): Grip {
  const sounding = notes.filter((n) => !n.dead);
  const fretted = sounding.filter((n) => n.fret > 0);
  const strings = notes.map((n) => n.string);
  const innerMutes = strings.length
    ? Math.max(...strings) - Math.min(...strings) + 1 - new Set(strings).size
    : 0;
  if (!fretted.length)
    return {
      fretted: 0,
      fingers: 0,
      barre: 0,
      mm: 0,
      low: 0,
      high: 0,
      innerMutes,
    };
  const frets = fretted.map((n) => n.fret);
  const low = Math.min(...frets);
  const high = Math.max(...frets);
  let fingers = 0;
  let barre = 0;
  let underBarre = 0;
  for (const fret of new Set(frets)) {
    const stops = fretted
      .filter((n) => n.fret === fret)
      .map((n) => n.string)
      .sort((a, b) => a - b);
    let from = stops[0];
    let previous = from;
    let size = 1;
    const close = () => {
      fingers++;
      const adjacent = stops.some((s) => stops.includes(s + 1));
      const higherAbove = fretted.some((n) => n.fret > fret);
      const needed =
        fretted.length > 4 ||
        size >= 4 ||
        (fret === low && adjacent && (higherAbove || size === 3));
      const openBeside = sounding.some((n) => n.fret === 0);
      if (size > 1 && needed && (!openBeside || fretted.length > 4)) {
        if (previous - from + 1 > barre) {
          barre = previous - from + 1;
          underBarre = size;
        }
      }
    };
    for (const string of stops.slice(1)) {
      const blocked = sounding.some(
        (n) => n.string > previous && n.string < string && n.fret < fret,
      );
      if (blocked) {
        close();
        from = string;
        size = 0;
      }
      previous = string;
      size++;
    }
    close();
  }
  // Up to here this is the fewest fingers possible. If that works, people use one finger per note outside the barre.
  if (fingers <= 4)
    fingers = Math.min(4, fretted.length - underBarre + (barre ? 1 : 0));
  return {
    fretted: fretted.length,
    fingers,
    barre,
    mm: spanMm(low, high, capo),
    low,
    high,
    innerMutes,
  };
}

/** Reasons nobody could play these notes together. */
export function impossible(notes: Note[], part: Part): string[] {
  const reasons: string[] = [];
  const strings = notes.map((n) => n.string);
  if (new Set(strings).size < strings.length)
    reasons.push("two notes on one string");
  for (const n of notes) {
    if (n.string < 1 || n.string > part.tuning.length)
      reasons.push(`string ${n.string} does not exist`);
    else if (!n.dead && (n.fret < 0 || n.fret + part.capo > 24))
      reasons.push(`fret ${n.fret} does not exist`);
  }
  const grip = gripOf(notes, part.capo);
  if (grip.fingers > 4) reasons.push(`needs ${grip.fingers} fingers`);
  if (grip.mm > 160)
    reasons.push(
      `stretch from fret ${grip.low} to ${grip.high} (${Math.round(grip.mm)} mm)`,
    );
  return reasons;
}

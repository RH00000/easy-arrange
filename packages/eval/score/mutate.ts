/** Arrangements that are bad or good by construction, for checking the evaluator itself. */
import type { Style } from "../src/paths.ts";
import { movesOf, styleOf, type Move } from "./difficulty.ts";
import { bassOf, chordOf, melodyOf, type Element } from "./faithfulness.ts";
import { gripOf } from "./hand.ts";
import { pitchClass, type Note, type Part } from "./model.ts";

/** Same sequence every time, so a validation run can be repeated. */
export function randomFrom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
type Random = () => number;

const openPitch = (part: Part, string: number) =>
  part.tuning[part.tuning.length - string] + part.capo;

function groupBy<T>(items: T[], key: (item: T) => number) {
  const groups = new Map<number, T[]>();
  for (const item of items)
    groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return groups;
}

function mapNotes(part: Part, change: (note: Note) => Note | null): Part {
  const copy = structuredClone(part);
  for (const bar of copy.bars)
    bar.notes = bar.notes.flatMap((n) => change(n) ?? []);
  return copy;
}

/** Rewrites the notes struck together. */
function mapChords(part: Part, change: (notes: Note[]) => Note[]): Part {
  const copy = structuredClone(part);
  for (const bar of copy.bars) {
    const groups = groupBy(bar.notes, (n) => n.start);
    bar.notes = [...groups.values()].flatMap(change);
  }
  return copy;
}

function onString(part: Part, note: Note, string: number): Note | null {
  const fret = note.pitch - openPitch(part, string);
  return fret >= 0 && fret + part.capo <= 20 ? { ...note, string, fret } : null;
}

function withoutLine(
  part: Part,
  hint: Style,
  line: (moves: Move[], style: Style) => Note[],
): Part {
  const drop = new Set<string>();
  const key = (n: Note) => `${n.start}:${n.string}`;
  const byBar = groupBy(movesOf(part), (m) => m.bar);
  for (const moves of byBar.values())
    for (const note of line(moves, styleOf(moves, hint))) drop.add(key(note));
  return mapNotes(part, (n) => (drop.has(key(n)) ? null : n));
}

type Mutation = {
  /** What it must damage. "headline" alone means that is the only promise. */
  damages: Element | "faithfulness" | "levelFit";
  styles?: Style[];
  make: (part: Part, random: Random, style: Style) => Part;
};

export const bad: Record<string, Mutation> = {
  "random fingering": {
    damages: "levelFit",
    make: (part, random) =>
      mapChords(part, (notes) => {
        const free = new Set(part.tuning.map((_, i) => i + 1));
        return notes.map((note) => {
          const options = [...free].flatMap(
            (s) => onString(part, note, s) ?? [],
          );
          const pick =
            (!note.harmonic &&
              options[Math.floor(random() * options.length)]) ||
            note;
          free.delete(pick.string);
          return pick;
        });
      }),
  },
  "everything on one string": {
    damages: "levelFit",
    make: (part) => {
      const pitches = part.bars.flatMap((b) => b.notes.map((n) => n.pitch));
      const low = Math.min(...pitches);
      const string =
        part.tuning.findIndex((p) => p + part.capo <= low) < 0
          ? 1
          : part.tuning.length -
            part.tuning.findIndex((p) => p + part.capo <= low);
      return mapChords(part, (notes) => {
        const top = notes.reduce((a, b) => (b.pitch > a.pitch ? b : a));
        let fret = top.pitch - openPitch(part, string);
        while (fret + part.capo > 24) fret -= 12;
        return [
          { ...top, string, fret, pitch: openPitch(part, string) + fret },
        ];
      });
    },
  },
  "half the notes gone": {
    damages: "faithfulness",
    make: (part, random) => mapNotes(part, (n) => (random() < 0.5 ? null : n)),
  },
  "80% of the notes gone": {
    damages: "faithfulness",
    make: (part, random) => mapNotes(part, (n) => (random() < 0.8 ? null : n)),
  },
  "transposed by a semitone": {
    damages: "melody",
    make: (part) =>
      mapNotes(part, (n) => ({
        ...n,
        fret: n.fret + 1,
        pitch: n.pitch + 1,
        ...(n.bent && { bent: n.bent + 1 }),
      })),
  },
  "melody removed": {
    damages: "melody",
    styles: ["fingerstyle"],
    make: (part, _, style) => withoutLine(part, style, melodyOf),
  },
  "bass removed": {
    damages: "bass",
    styles: ["fingerstyle", "chords"],
    make: (part, _, style) => withoutLine(part, style, bassOf),
  },
  "rhythm scrambled": {
    damages: "rhythm",
    make: (part, random) => {
      const copy = structuredClone(part);
      for (const bar of copy.bars) {
        const starts = [...new Set(bar.notes.map((n) => n.start))];
        const slots = Array.from(
          { length: Math.floor(bar.ticks / 240) },
          (_, i) => bar.start + i * 240,
        );
        const chosen = starts.map(
          () => slots.splice(Math.floor(random() * slots.length), 1)[0],
        );
        for (const n of bar.notes) {
          const start = chosen[starts.indexOf(n.start)] ?? n.start;
          n.end = start + n.end - n.start;
          n.start = start;
        }
        bar.notes.sort((a, b) => a.start - b.start || a.string - b.string);
      }
      return copy;
    },
  },
  "only the first bar kept": {
    damages: "faithfulness",
    make: (part) => {
      const copy = structuredClone(part);
      const first = copy.bars.findIndex((b) => b.notes.length);
      copy.bars.forEach((bar, i) => {
        if (i !== first) bar.notes = [];
      });
      return copy;
    },
  },
  "all rests": {
    damages: "faithfulness",
    make: (part) => mapNotes(part, () => null),
  },
  "bar deleted": {
    damages: "faithfulness",
    make: (part) => {
      const copy = structuredClone(part);
      const at = copy.bars.findIndex((b) => b.notes.length);
      const [gone] = copy.bars.splice(at, 1);
      const back = (n: { start: number; end?: number }) => {
        n.start -= gone.ticks;
        if (n.end) n.end -= gone.ticks;
      };
      for (const bar of copy.bars.slice(at)) {
        bar.start -= gone.ticks;
        [...bar.notes, ...bar.tied, ...bar.beats].forEach(back);
      }
      return copy;
    },
  },
  "one open string throughout": {
    damages: "faithfulness",
    make: (part) =>
      mapChords(part, ([{ start, end }]) => [
        { string: 1, fret: 0, pitch: openPitch(part, 1), start, end },
      ]),
  },
};

const openShapes: Record<string, number[]> = {
  // Lowest string first, -1 for not played.
  "0": [-1, 3, 2, 0, 1, 0],
  "2": [-1, -1, 0, 2, 3, 2],
  "4": [0, 2, 2, 1, 0, 0],
  "7": [3, 2, 0, 0, 0, 3],
  "9": [-1, 0, 2, 2, 2, 0],
  "2m": [-1, -1, 0, 2, 3, 1],
  "4m": [0, 2, 2, 0, 0, 0],
  "9m": [-1, 0, 2, 2, 1, 0],
};

/** Each returns null when the part has nothing to change. */
export const good: Record<
  string,
  { mayLose: number; make: (part: Part) => Part }
> = {
  "octave doublings dropped": {
    mayLose: 5,
    make: (part) =>
      mapChords(part, (notes) => {
        const sorted = [...notes].sort((a, b) => a.pitch - b.pitch);
        const kept = [sorted[0], sorted.at(-1)!];
        return notes.filter(
          (n) =>
            kept.includes(n) ||
            (!kept.some((k) => pitchClass(k.pitch) === pitchClass(n.pitch)) &&
              notes.find((o) => pitchClass(o.pitch) === pitchClass(n.pitch)) ===
                n),
        );
      }),
  },
  "same pitches in a lower position": {
    mayLose: 1,
    make: (part) =>
      mapChords(part, (notes) => {
        if (notes.length > 1) return notes;
        const options = part.tuning.flatMap(
          (_, i) => onString(part, notes[0], i + 1) ?? [],
        );
        return [options.reduce((a, b) => (b.fret < a.fret ? b : a), notes[0])];
      }),
  },
  "repeated strums halved": {
    mayLose: 15,
    make: (part) => {
      const copy = structuredClone(part);
      let repeats = 0;
      const drop = new Set(
        movesOf(part)
          .filter((m, i, all) => {
            repeats =
              i && m.notes.length > 2 && !m.changed && all[i - 1].bar === m.bar
                ? repeats + 1
                : 0;
            return repeats % 2 === 1;
          })
          .map((m) => m.tick),
      );
      for (const bar of copy.bars) {
        // The strum before rings on.
        const next = new Map(
          bar.notes
            .filter((n) => drop.has(n.start))
            .map((n) => [n.start, n.end]),
        );
        bar.notes = bar.notes.filter((n) => !drop.has(n.start));
        for (const n of bar.notes) n.end = next.get(n.end) ?? n.end;
      }
      return copy;
    },
  },
  "barre chords in open voicing": {
    mayLose: 12,
    make: (part) =>
      mapChords(part, (notes) => {
        const standard = "64,59,55,50,45,40";
        if (part.capo || part.tuning.join() !== standard) return notes;
        if (notes.length < 4 || gripOf(notes, 0).barre < 5) return notes;
        const sorted = notes.map((n) => n.pitch).sort((a, b) => a - b);
        const chord = chordOf(
          new Map(notes.map((n) => [pitchClass(n.pitch), 1])),
          pitchClass(sorted[0]),
        );
        const shape = openShapes[`${chord.root}${chord.name}`];
        if (!shape) return notes;
        const { start, end } = notes[0];
        return shape.flatMap((fret, i) =>
          fret < 0
            ? []
            : {
                string: i + 1,
                fret,
                pitch: openPitch(part, i + 1) + fret,
                start,
                end,
              },
        );
      }),
  },
  "tuned down, same sounding pitch": {
    mayLose: 1,
    make: (part) => {
      const copy = mapNotes(part, (n) => ({ ...n, fret: n.fret + 2 }));
      copy.tuning = copy.tuning.map((p) => p - 2);
      return copy;
    },
  },
  "bends replaced by the target note": {
    mayLose: 3,
    make: (part) =>
      mapNotes(part, ({ bend, bent, bendKind, ...n }) =>
        bend && bendKind
          ? { ...n, fret: n.fret + bent! - n.pitch, pitch: bent! }
          : n,
      ),
  },
};

/** Share of notes that differ. A change that touches almost nothing proves nothing. */
export function shareChanged(before: Part, after: Part) {
  const keys = (part: Part) =>
    part.bars.flatMap((b) =>
      b.notes.map((n) => `${n.start}:${n.string}:${n.fret}:${n.bend ?? ""}`),
    );
  const [a, b] = [keys(before), new Set(keys(after))];
  return a.length ? a.filter((k) => !b.has(k)).length / a.length : 0;
}

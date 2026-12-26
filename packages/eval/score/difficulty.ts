/**
 * How hard each bar is, on the scale of published grades: 0 is trivial, 3 is the top of beginner,
 * 5 the top of intermediate, 8 the top of advanced. The limits come from docs/LEVELS.md.
 */
import type { Style } from "../src/paths.ts";
import { gripOf, spanMm, type Grip } from "./hand.ts";
import { onsetsOf, secondsAt, type Onset, type Part } from "./model.ts";

/** Highest grade that still belongs to each level. */
export const levelTop = { beginner: 3, intermediate: 5 } as const;
export const bandOf = (grade: number) =>
  grade <= tuning.bandEdges[0]
    ? "beginner"
    : grade <= tuning.bandEdges[1]
      ? "intermediate"
      : "advanced";

/** The only numbers fitted on graded pieces, using the dev split. Frozen: see docs/EVALUATOR.md. */
export const tuning = {
  /** Added for each further limit within one grade of the worst one. */
  extra: 0.25,
  /** Song grade = median bar and 95th percentile bar, mixed. */
  p95Weight: 0.3,
  bandEdges: [3.5, 5.5],
};

type Limit = [number, number, number, number, number, number];
type Limits = Record<string, Limit>;

// Each row: beginner comfortable, max, intermediate comfortable, max, advanced comfortable, max.
// Limits in seconds are stored as rates, so that higher is always harder.
const anyStyle: Limits = {
  "held stretch (mm)": [60, 70, 80, 100, 100, 130],
  "off-beats": [0.1, 0.25, 0.4, 0.5, 0.75, 1.2],
  "semiquaver syncopation": [0.01, 0.13, 0.4, 1, 1.5, 3],
};
const line: Limits = {
  ...anyStyle,
  "repeated notes/s": [4.3, 5.3, 5.5, 7, 8, 10],
  "shifts/s": [0.15, 0.3, 0.4, 0.7, 1, 1.5],
  "shift distance": [3, 5, 5, 7, 9, 12],
  "shift speed": [1, 1 / 0.6, 2, 1 / 0.3, 4, 1 / 0.15],
  "hand position": [5, 7, 9, 12, 15, 19],
  "string skips/s": [0.3, 0.7, 1, 1.7, 2, 2.5],
  "skip size": [1, 2, 2, 3, 4, 5],
  "barre strings": [0, 2, 3, 4, 5, 6],
  "slurs/s": [0, 1.9, 2, 2.8, 5, 7.2],
  "slur length": [1, 2, 2, 3, 5, 8],
  "bend size": [0, 1, 2, 2, 3, 4],
  "bends per bar": [0, 1, 2, 4, 6, 10],
};
const limits: Record<Style, Limits> = {
  riff: {
    ...line,
    "notes/s": [2, 3, 3.3, 4, 4.8, 5.3],
    "burst notes/s": [3, 4, 4.5, 5.5, 6.4, 8],
    "power chord moves/s": [
      1 / 1.5,
      1 / 0.75,
      1 / 0.6,
      1 / 0.4,
      1 / 0.3,
      1 / 0.2,
    ],
  },
  solo: {
    ...line,
    "notes/s": [2, 2.8, 3, 3.5, 4.1, 5.3],
    "burst notes/s": [3, 4, 4.6, 5.1, 6.4, 7.7],
    "shifts/s": [0.1, 0.25, 0.4, 0.7, 1, 1.5],
    "shift distance": [2, 4, 5, 7, 9, 12],
    "hand position": [5, 7, 10, 12, 15, 19],
    "string skips/s": [0.2, 0.5, 1, 1.7, 2, 2.5],
  },
  chords: {
    ...anyStyle,
    "chord changes/s": [1 / 2.5, 1 / 1.8, 1 / 1.8, 1 / 0.9, 1 / 0.9, 1 / 0.45],
    "fastest chord change": [
      1 / 1.5,
      1 / 0.9,
      1 / 0.9,
      1 / 0.45,
      1 / 0.45,
      1 / 0.25,
    ],
    "strums/s": [3, 5.3, 5.3, 7, 7, 10],
    fingers: [2, 3, 3, 4, 4, 5],
    "barre strings": [0, 2, 3, 4, 6, 7],
    "full barre share": [0, 0, 0.25, 0.6, 1, 2],
    "muted inner strings": [0, 0, 1, 1, 2, 3],
    "hand position": [1, 3, 7, 10, 12, 17],
  },
  // Boards print some of these only for sight-reading, about two grades below the pieces (LEVELS.md
  // section 5), so pluck size, fretted bass and position sit about a grade higher here.
  fingerstyle: {
    ...anyStyle,
    "pattern notes/s": [2.7, 4, 4, 5.1, 5.1, 7.2],
    "burst notes/s": [3.7, 4.6, 5.2, 5.9, 6.8, 7.7],
    "left-hand changes/s": [1.6, 2.2, 2.7, 3.2, 3.7, 4.8],
    "moving pairs/s": [1, 1.5, 1.5, 2.3, 2.3, 3.5],
    "notes plucked together": [2, 3, 3, 4, 5, 6],
    "fretted bass under melody": [0.4, 0.7, 1, 1.5, 2, 3],
    "shifts/s": [0.1, 0.25, 0.3, 0.6, 0.8, 1.2],
    "shift distance": [2, 3, 5, 7, 9, 12],
    "hand position": [2, 4, 5, 7, 10, 14],
    "barre strings": [0, 2, 3, 4, 6, 7],
    "full barre share": [0, 0, 0.1, 0.25, 0.6, 1],
    "shape changes/s": [1 / 2, 1 / 1.2, 1, 1 / 0.6, 1 / 0.5, 1 / 0.3],
    "slurs/s": [0, 1.9, 2, 2.8, 5, 7.2],
  },
};
const grades = [2, 3, 4, 5, 6.5, 8];

/** Turns a measurement into a grade by interpolating between the limits. */
export function gradeOf(value: number, limit: Limit) {
  if (!(value > 0)) return 0;
  const i = limit.findIndex((max) => value <= max + 1e-9);
  if (i < 0) return Math.min(12, 8 * (value / limit[5]));
  const from = i ? limit[i - 1] : 0;
  const base = i ? grades[i - 1] : 0;
  return base + ((value - from) / (limit[i] - from)) * (grades[i] - base);
}

export const rateLimit = (level: "beginner" | "intermediate", style: Style) =>
  limits[style][style === "chords" ? "strums/s" : ratesOf(style)][
    level === "beginner" ? 1 : 3
  ];
const ratesOf = (style: Style) =>
  style === "fingerstyle" ? "pattern notes/s" : "notes/s";

export type Move = Onset & {
  index: number;
  /** Differs from the previous onset. */
  changed: boolean;
  /** The fretting hand has to form something new. */
  shape: { strings: Map<number, number>; onset: number } | null;
  newShape: boolean;
  shift: number;
  /** Seconds between the last fretted note before the shift and this one. */
  shiftTime: number;
  position: number;
  chord: boolean;
  power: boolean;
};

const boxFits = (low: number, high: number, capo: number) =>
  high - low <= 3 || (high - low === 4 && spanMm(low, high, capo) <= 100);

export function movesOf(part: Part): Move[] {
  const moves: Move[] = onsetsOf(part).map((onset, index) => {
    const pitches = onset.notes.filter((n) => !n.dead).map((n) => n.pitch);
    const root = Math.min(...pitches);
    const power =
      pitches.length > 1 &&
      pitches.length < 5 &&
      pitches.every((p) => [0, 5, 7].includes((p - root) % 12));
    return {
      ...onset,
      index,
      changed: true,
      shape: null,
      newShape: false,
      shift: 0,
      shiftTime: Infinity,
      position: 0,
      chord: onset.notes.length > 2 && !power,
      power,
    };
  });

  let shape: Move["shape"] = null;
  moves.forEach((move, i) => {
    const key = (m: Move) => m.notes.map((n) => `${n.string}:${n.fret}`).join();
    move.changed = !i || key(move) !== key(moves[i - 1]);
    const notes = move.notes.filter((n) => !n.dead);
    if (!notes.length) return;
    // A repeat keeps the hand still, even in a grip too wide to add notes to.
    if (shape && notes.every((n) => shape!.strings.get(n.string) === n.fret)) {
      move.shape = shape;
      return;
    }
    const merged = new Map(shape?.strings);
    const clash = notes.some(
      (n) => merged.has(n.string) && merged.get(n.string) !== n.fret,
    );
    for (const n of notes) merged.set(n.string, n.fret);
    const grip = gripOf(
      [...merged].map(([string, fret]) => ({ string, fret })),
      part.capo,
    );
    if (!shape || clash || grip.fingers > 4 || grip.mm > 100) {
      shape = {
        strings: new Map(notes.map((n) => [n.string, n.fret])),
        onset: i,
      };
      move.newShape = i > 0 && notes.some((n) => n.fret > 0);
    } else shape.strings = merged;
    move.shape = shape;
  });

  // Split the part into stretches the hand can cover without moving.
  let low = 0;
  let high = 0;
  let position = 0;
  let segment: Move[] = [];
  let previous: Move | undefined;
  const close = () => {
    // The hand sits as near its last place as the frets allow.
    const lowest = Math.max(1, Math.min(low, high - 3));
    const next = position
      ? Math.min(low, Math.max(lowest, position))
      : high <= 4
        ? lowest
        : low;
    for (const move of segment) move.position = next;
    const first = segment[0];
    const distance = Math.abs(next - position);
    if (position && distance >= 2 && previous) {
      first.shift = distance;
      first.shiftTime = first.notes.some((n) => n.slide)
        ? Infinity
        : first.time - previous.time;
    }
    position = next;
    previous = segment.at(-1);
  };
  for (const move of moves) {
    const frets = move.notes
      // Taps belong to the picking hand.
      .filter(
        (n) => !n.dead && !n.tap && n.fret > 0 && n.harmonic !== "natural",
      )
      .map((n) => n.fret);
    if (!frets.length) continue;
    const min = Math.min(...frets);
    const max = Math.max(...frets);
    if (
      segment.length &&
      boxFits(Math.min(low, min), Math.max(high, max), part.capo)
    ) {
      low = Math.min(low, min);
      high = Math.max(high, max);
    } else {
      if (segment.length) close();
      segment = [];
      low = min;
      high = max;
    }
    segment.push(move);
  }
  if (segment.length) close();
  return moves;
}

/** Which table applies to these onsets. The style of the track settles the unclear cases. */
export function styleOf(moves: Move[], hint: Style): Style {
  const struck = moves.filter((m) => m.notes.some((n) => !n.dead));
  if (!struck.length) return hint;
  const share = (test: (m: Move) => boolean) =>
    struck.filter(test).length / struck.length;
  if (hint === "fingerstyle")
    return share((m) => m.notes.length > 3 && !m.power) > 0.7
      ? "chords"
      : "fingerstyle";
  if (share((m) => m.chord) >= 0.5) return "chords";
  // Picking through a held shape is chord work, not a single line.
  const strings = new Set(struck.flatMap((m) => m.notes.map((n) => n.string)));
  const held = share((m) => m.newShape) <= 0.3;
  if (
    struck.length >= 4 &&
    held &&
    strings.size >= 3 &&
    share((m) => m.changed) > 0.5
  )
    return "chords";
  return hint === "solo" ? "solo" : "riff";
}

/** Whether at least half of the onsets strike a chord or pick one through on three strings. */
function playsChord(moves: Move[]) {
  const picked = new Map<Move["shape"], Set<number>>();
  for (const { shape, notes } of moves)
    for (const { string } of notes)
      picked.set(shape, (picked.get(shape) ?? new Set()).add(string));
  const inChord = moves.filter(
    (m) => m.chord || (m.shape && picked.get(m.shape)!.size > 2),
  );
  return inChord.length >= moves.length / 2;
}

export type BarGrade = {
  grade: number;
  style: Style;
  /** Hardest things first, such as "notes/s 6.2". */
  reasons: string[];
};

export function gradeBars(part: Part, hint: Style): BarGrade[] {
  const moves = movesOf(part);
  const byBar: Move[][] = part.bars.map(() => []);
  for (const move of moves) byBar[move.bar].push(move);
  const last = part.bars.at(-1);
  const songEnd = last ? secondsAt(part, last.start + last.ticks) : 0;

  return part.bars.map((bar, index) => {
    const own = byBar[index];
    const general = styleOf(own, hint);
    // A line that happens to sit in one hand shape still needs the limits for single notes.
    const style =
      general === "chords" && hint !== "fingerstyle" && !playsChord(own)
        ? hint === "solo"
          ? "solo"
          : "riff"
        : general;
    if (!own.length) return { grade: 0, style, reasons: [] };
    const from = secondsAt(part, bar.start);
    const to = secondsAt(part, bar.start + bar.ticks);
    /** Events per second around this bar, over at least the given time. */
    const rate = (seconds: number, test: (m: Move) => boolean) => {
      if (!own.some(test)) return 0;
      const length = Math.max(to - from, seconds);
      const start = Math.max(
        0,
        Math.min((from + to - length) / 2, songEnd - length),
      );
      let first = own[0].index;
      while (first > 0 && moves[first - 1].time >= start - 1e-6) first--;
      let count = 0;
      for (let i = first; i < moves.length; i++) {
        const { time } = moves[i];
        if (time >= start + length - 1e-6) break;
        if (time >= start - 1e-6 && test(moves[i])) count++;
      }
      return count / length;
    };
    const table = limits[style];
    const values = measure(part, moves, own, style, rate, index);
    const found = Object.entries(values)
      .filter(([name]) => name in table)
      .map(([name, value]) => ({
        name,
        value,
        grade: gradeOf(value, table[name]),
      }));
    for (const [name, grade] of techniques(part, index, style))
      found.push({ name, value: 0, grade });
    found.sort((a, b) => b.grade - a.grade);
    const worst = found[0]?.grade ?? 0;
    const others = found
      .slice(1)
      .filter((f) => f.grade >= 2 && f.grade > worst - 1).length;
    return {
      grade: worst + Math.min(1, others * tuning.extra),
      style,
      reasons: found
        .filter((f) => f.grade > Math.max(1, worst - 1))
        .slice(0, 4)
        .map(({ name, value }) =>
          value ? `${name} ${Number(value.toFixed(2))}` : name,
        ),
    };
  });
}

function measure(
  part: Part,
  moves: Move[],
  own: Move[],
  style: Style,
  rate: (seconds: number, test: (move: Move) => boolean) => number,
  index: number,
): Record<string, number> {
  const bar = part.bars[index];
  const max = (pick: (move: Move) => number) =>
    own.reduce((top, move) => Math.max(top, pick(move)), 0);

  const burst = max((move) => {
    const run = moves.slice(move.index, move.index + 5);
    if (run.length < 5) return 0;
    if (style !== "fingerstyle" && run.slice(1).some((m) => !m.changed))
      return 0;
    return 4 / (run[4].time - run[0].time);
  });

  // Chords are judged by the whole grip, revealed over several onsets when picked.
  const grips = own.map((move): Grip => {
    if (style === "chords" && move.shape)
      return {
        ...gripOf(
          [...move.shape.strings].map(([string, fret]) => ({ string, fret })),
          part.capo,
        ),
        innerMutes: move.chord ? gripOf(move.notes, part.capo).innerMutes : 0,
      };
    const held =
      style === "fingerstyle"
        ? moves
            .slice(Math.max(0, move.index - 16), move.index)
            .flatMap((m) => m.notes)
            .filter(
              (n) =>
                n.end > move.tick &&
                !move.notes.some((own) => own.string === n.string),
            )
        : [];
    const struck = gripOf(move.notes, part.capo);
    const all = gripOf([...held, ...move.notes], part.capo);
    // Players let go of a held note early rather than force a grip, so holding can't cost more than a
    // hard intermediate stretch.
    return {
      ...struck,
      mm: Math.max(struck.mm, Math.min(all.mm, 100)),
      fingers: Math.min(4, all.fingers),
      barre:
        struck.barre || (all.fingers <= 4 && all.mm <= 100 ? all.barre : 0),
    };
  });
  const isShape = (m: Move) =>
    m.newShape &&
    [...m.shape!.strings.values()].filter((f) => f > 0).length > 1;
  const fullBarres = own.filter((_, i) => grips[i].barre >= 5).length;
  // A lone fretted note is a melody note. Picking through three strings is still a chord.
  const isChord = (shape: Move["shape"]) =>
    shape !== null &&
    (shape.strings.size > 2 ||
      [...shape.strings.values()].filter((f) => f > 0).length > 1);
  const chordChange = (m: Move) => m.newShape && isChord(m.shape);
  const sinceChord = (move: Move) => {
    for (let i = move.index - 1; i >= 0; i--) {
      const { shape } = moves[i];
      if (shape && isChord(shape)) return move.time - moves[shape.onset].time;
    }
    return Infinity;
  };

  const skip = (move: Move) => {
    const before = moves[move.index - 1];
    return before?.notes.length === 1 &&
      move.notes.length === 1 &&
      !move.notes[0].slur
      ? Math.abs(move.notes[0].string - before.notes[0].string)
      : 0;
  };
  const slurred = (m: Move) => m.notes.some((n) => n.slur);
  let slurRun = 0;
  let longestSlur = 0;
  for (const move of own) {
    slurRun = slurred(move) ? slurRun + 1 : 0;
    longestSlur = Math.max(longestSlur, slurRun);
  }
  const bends = own.flatMap((m) => m.notes.filter((n) => n.bend));

  const beat = (4 / bar.denominator) * 960;
  const at = new Set(own.map((m) => m.tick - bar.start));
  const next = moves[own[own.length - 1].index + 1];
  const answered = new Set(at);
  if (next?.tick === bar.start + bar.ticks) answered.add(bar.ticks);
  const offBeat = (unit: number) =>
    [...at].filter((t) => t % unit !== 0 && !hasBetween(answered, t, unit))
      .length;
  const beats = bar.ticks / beat;

  return {
    "held stretch (mm)": Math.max(...grips.map((g) => g.mm)),
    "off-beats": offBeat(bar.denominator === 8 ? beat * 3 : beat) / beats,
    "semiquaver syncopation":
      [...at].filter((t) => t % 480 === 240 && !hasBetween(answered, t, 480))
        .length / beats,
    "notes/s": rate(2, (m) => m.changed),
    "burst notes/s": burst,
    "repeated notes/s": rate(2, () => true),
    "strums/s": rate(2, () => true),
    "pattern notes/s": rate(2, () => true),
    "left-hand changes/s": rate(2, (m) => m.newShape),
    "shape changes/s": rate(4, isShape),
    "chord changes/s": rate(8, chordChange),
    "fastest chord change": Math.max(
      0,
      ...own.filter(chordChange).map((m) => 1 / sinceChord(m)),
    ),
    "moving pairs/s": rate(
      2,
      (m) => m.newShape && m.notes.filter((n) => n.fret > 0).length === 2,
    ),
    "power chord moves/s": rate(4, (m) => m.power && m.newShape),
    "shifts/s": rate(8, (m) => m.shift > 0),
    "shift distance": max((m) => m.shift),
    "shift speed": max((m) => (m.shift ? 1 / m.shiftTime : 0)),
    "hand position": max((m) => m.position),
    "string skips/s": rate(4, (m) => skip(m) > 1),
    "skip size": max((m) => skip(m) - 1),
    fingers: Math.max(...grips.map((g) => g.fingers)),
    "barre strings": Math.max(...grips.map((g) => g.barre)),
    "full barre share": fullBarres / own.length,
    "muted inner strings": Math.max(...grips.map((g) => g.innerMutes)),
    "notes plucked together": max((m) =>
      m.notes.length > 1 ? m.notes.length : 0,
    ),
    "fretted bass under melody":
      own.filter((m) => {
        const pitches = m.notes.filter((n) => n.fret > 0).map((n) => n.pitch);
        return Math.max(...pitches) - Math.min(...pitches) >= 7;
      }).length / own.length,
    "slurs/s": rate(2, slurred),
    "slur length": longestSlur,
    "bend size": Math.max(0, ...bends.map((n) => n.bend!)),
    "bends per bar": bends.length,
  };
}

const hasBetween = (at: Set<number>, tick: number, unit: number) => {
  const next = Math.ceil(tick / unit) * unit;
  return [...at].some((t) => t > tick && t <= next);
};

/** Things a syllabus introduces at a fixed grade, whatever the speed. LEVELS.md section 5. */
function techniques(
  part: Part,
  index: number,
  style: Style,
): [string, number][] {
  const bar = part.bars[index];
  const found: [string, number][] = [];
  const any = (test: (n: (typeof bar.notes)[number]) => unknown) =>
    bar.notes.some(test);
  if (any((n) => n.tap)) found.push(["tapping", 6.5]);
  if (any((n) => n.harmonic === "artificial"))
    found.push(["artificial harmonic", 6.5]);
  if (any((n) => n.harmonic === "natural"))
    found.push(["natural harmonic", 5.5]);
  if (any((n) => n.tremolo)) found.push(["tremolo picking", 5]);
  if (any((n) => n.bendKind === "prebend")) found.push(["pre-bend", 6]);
  if (any((n) => n.bendKind === "release")) found.push(["bend release", 4]);
  const tuplets = bar.beats.filter((b) => b.tuplet && !b.rest);
  if (tuplets.some((b) => b.tuplet === 3 && b.value >= 8))
    found.push(["triplets", 3]);
  if (tuplets.some((b) => b.tuplet !== 3 || b.value < 8))
    found.push(["complex tuplets", 6]);
  if (bar.graces) found.push(["grace notes", 3.5]);
  if ((style === "solo" || style === "riff") && hasSweep(part, bar.notes))
    found.push(["sweep", 7]);
  return found;
}

function hasSweep(part: Part, notes: Part["bars"][number]["notes"]) {
  let run = 1;
  let direction = 0;
  for (let i = 1; i < notes.length; i++) {
    const [a, b] = [notes[i - 1], notes[i]];
    const step = b.string - a.string;
    const gap = secondsAt(part, b.start) - secondsAt(part, a.start);
    const sweeping =
      Math.abs(step) === 1 && gap > 0.03 && gap < 0.2 && !b.slur && b.fret > 0;
    run = !sweeping ? 1 : step === direction || run === 1 ? run + 1 : 2;
    direction = step;
    if (run >= 4) return true;
  }
  return false;
}

export type PartGrade = {
  grade: number;
  median: number;
  p95: number;
  hardest: { bar: number; grade: number; reasons: string[] };
};

export const quantile = (sorted: number[], q: number) => {
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  return sorted[low] + (sorted[Math.ceil(at)] - sorted[low]) * (at - low) || 0;
};

/** Bars without notes do not make a song easier. */
export function summarize(bars: BarGrade[]): PartGrade {
  const played = bars.filter((b) => b.grade > 0).map((b) => b.grade);
  played.sort((a, b) => a - b);
  const median = played.length ? quantile(played, 0.5) : 0;
  const p95 = played.length ? quantile(played, 0.95) : 0;
  const top = bars.reduce(
    (best, bar, i) => (bar.grade > bars[best].grade ? i : best),
    0,
  );
  return {
    grade: median + (p95 - median) * tuning.p95Weight,
    median,
    p95,
    hardest: {
      bar: top + 1,
      grade: bars[top]?.grade ?? 0,
      reasons: bars[top]?.reasons ?? [],
    },
  };
}

/**
 * How much of the song survives, against the original only. Follows docs/LEVELS.md section 12:
 * the tune first, then bass, chord identity and strong beats. Doublings and repeated filler are cheap.
 */
import type { LevelName, Style } from "../src/paths.ts";
import { movesOf, rateLimit, styleOf, type Move } from "./difficulty.ts";
import {
  pitchClass,
  pitchName,
  quarter,
  secondsAt,
  type Note,
  type Part,
} from "./model.ts";

export const elements = ["melody", "bass", "harmony", "rhythm"] as const;
export type Element = (typeof elements)[number];
type Scores = Record<Element, number | null>;

const weights: Record<Style, Record<Element, number>> = {
  solo: { melody: 0.65, bass: 0, harmony: 0.05, rhythm: 0.3 },
  riff: { melody: 0.6, bass: 0, harmony: 0.1, rhythm: 0.3 },
  chords: { melody: 0.15, bass: 0.2, harmony: 0.4, rhythm: 0.25 },
  fingerstyle: { melody: 0.45, bass: 0.25, harmony: 0.15, rhythm: 0.15 },
};

export type BarFaith = {
  score: number;
  style: Style;
  parts: Scores;
  /** Share of played notes that clash with the original. */
  wrong: number;
  losses: string[];
};
export type Faith = Record<Element, number | null> & {
  hook: number;
  wrongNotes: number;
  total: number;
  hookBars: number[];
  bars: (BarFaith | null)[];
};

/** One thing the listener should still hear, and how much it matters. */
type Target = {
  tick: number;
  end: number;
  note: Note;
  weight: number;
  /** Same pitch as the target before it, so a held note can stand in for it. */
  repeat: boolean;
};

const near = quarter / 8;
const displaced = quarter / 2;
/** A picked note rings at least about a beat, whatever its written length. */
const ringEnd = (note: Note) => Math.max(note.end, note.start + quarter);

const pitched = (move: Move) => move.notes.filter((n) => !n.dead);
const lowest = (notes: Note[]) =>
  notes.reduce((a, b) => (b.pitch < a.pitch ? b : a));
const highest = (notes: Note[]) =>
  notes.reduce((a, b) => (b.pitch > a.pitch ? b : a));

/** The line a listener would sing. */
export function melodyOf(moves: Move[], style: Style): Note[] {
  const line: Note[] = [];
  const sounding = moves.map(pitched).filter((notes) => notes.length);
  if (!sounding.length) return line;
  if (style === "riff")
    // The root carries a power-chord riff. In a double stop or pedal riff the top does.
    return sounding.map((notes) =>
      moves.find((m) => m.notes.includes(notes[0]))!.power
        ? lowest(notes)
        : highest(notes),
    );
  const tops = sounding.map(highest);
  if (style !== "fingerstyle") return tops;
  const peak = Math.max(...tops.map((n) => n.pitch));
  for (const top of tops) {
    const covered = line.some(
      (n) => n.pitch > top.pitch && ringEnd(n) > top.start,
    );
    if (!covered && top.pitch > peak - 15) line.push(top);
  }
  return line;
}

export function bassOf(moves: Move[], style: Style): Note[] {
  if (style === "chords") {
    const line: Note[] = [];
    let low = Infinity;
    for (const move of moves) {
      const notes = pitched(move);
      if (!notes.length) continue;
      const note = lowest(notes);
      if (move.newShape || !line.length) low = Infinity;
      if (note.pitch < low) line.push(note);
      low = Math.min(low, note.pitch);
    }
    return line;
  }
  if (style !== "fingerstyle") return [];
  const line: Note[] = [];
  const all = moves.flatMap(pitched);
  if (!all.length) return line;
  const top = Math.max(...all.map((n) => n.pitch));
  const floor = Math.min(...all.map((n) => n.pitch));
  if (top - floor < 7) return line;
  for (const move of moves) {
    const notes = pitched(move);
    if (!notes.length) continue;
    const note = lowest(notes);
    const covered = line.some(
      (n) => n.pitch < note.pitch && ringEnd(n) > note.start,
    );
    if (!covered && note.pitch <= Math.min(top - 7, floor + 12))
      line.push(note);
  }
  return line;
}

/** Weighs a line: beats, long notes, peaks and phrase edges are the skeleton. */
function targets(line: Note[], start: number, beat: number, thin: number) {
  return line.map((note, i): Target => {
    const [before, after] = [line[i - 1], line[i + 1]];
    const onBeat = (note.start - start) % beat === 0;
    const long = note.end - note.start >= beat;
    const edge = !before || !after;
    const peak =
      !edge && note.pitch > before.pitch && note.pitch >= after.pitch;
    const repeat = before?.pitch === note.pitch;
    const skeleton = onBeat || long || edge || peak;
    return {
      tick: note.start,
      end: note.end,
      note,
      repeat,
      weight:
        (1 + (onBeat ? 1 : 0) + (long ? 0.5 : 0) + (peak ? 0.5 : 0)) *
        (repeat ? 0.4 : 1) *
        (skeleton ? 1 : thin),
    };
  });
}

type Role = "melody" | "bass";

function creditOf(target: Target, played: Move[], role: Role, top: boolean) {
  let best = 0;
  const wanted = target.note.bent ?? target.note.pitch;
  for (const move of played) {
    const distance = Math.abs(move.tick - target.tick);
    const holds =
      target.repeat &&
      move.tick < target.tick &&
      move.notes.some((n) => ringEnd(n) >= target.tick);
    if (distance > displaced && !holds) continue;
    const time = distance <= near ? 1 : holds ? 0.8 : 0.6;
    const notes = pitched(move);
    if (!notes.length) continue;
    const outer = role === "bass" ? lowest(notes) : highest(notes);
    for (const n of notes) {
      const got = [n.pitch, n.bent ?? n.pitch];
      let credit = 0;
      if (got.includes(wanted)) credit = 1;
      else if (got.some((p) => pitchClass(p) === pitchClass(wanted)))
        credit = 0.85;
      else if (got.includes(target.note.pitch)) credit = 0.8;
      // A tune hidden under a higher note is not heard as the tune.
      if (top && n !== outer) credit *= 0.7;
      best = Math.max(best, credit * time);
    }
  }
  return best;
}

const templates: [string, number[]][] = [
  ["", [0, 4, 7]],
  ["m", [0, 3, 7]],
  ["7", [0, 4, 7, 10]],
  ["maj7", [0, 4, 7, 11]],
  ["m7", [0, 3, 7, 10]],
  ["dim", [0, 3, 6]],
  ["sus4", [0, 5, 7]],
  ["sus2", [0, 2, 7]],
  ["5", [0, 7]],
];

/** Best-matching chord and how much each pitch class matters to it. */
export function chordOf(profile: Map<number, number>, bass: number) {
  const total = [...profile.values()].reduce((a, b) => a + b, 0);
  let best = { fit: -Infinity, root: bass, tones: [0], name: "" };
  for (let root = 0; root < 12; root++)
    for (const [name, tones] of templates) {
      let fit = root === bass ? 0.2 * total : 0;
      for (const tone of tones)
        if (!profile.has((root + tone) % 12)) fit -= 0.2 * total;
      for (const [pc, amount] of profile)
        fit += tones.includes((pc - root + 12) % 12) ? amount : -0.8 * amount;
      if (fit > best.fit) best = { fit, root, tones, name };
    }
  return best;
}

const soundingIn = (moves: Move[], from: number, to: number) =>
  moves
    .flatMap(pitched)
    .filter((n) => n.start < to && ringEnd(n) > from && n.start >= from - 1e4);

function harmonyOf(
  original: Move[],
  played: Move[],
  from: number,
  to: number,
  half: number,
  losses: string[],
) {
  let sum = 0;
  let count = 0;
  for (let start = from; start < to; start += half) {
    const notes = original
      .flatMap(pitched)
      .filter((n) => n.start >= start && n.start < start + half);
    const profile = new Map<number, number>();
    for (const n of notes)
      profile.set(
        pitchClass(n.pitch),
        (profile.get(pitchClass(n.pitch)) ?? 0) + (n.end - n.start),
      );
    if (profile.size < 2) continue;
    const chord = chordOf(profile, pitchClass(lowest(notes).pitch));
    const total = [...profile.values()].reduce((a, b) => a + b, 0);
    const heard = new Set(
      soundingIn(played, start, start + half).map((n) => pitchClass(n.pitch)),
    );
    let wanted = 0;
    let kept = 0;
    for (const [pc, amount] of profile) {
      const tone = (pc - chord.root + 12) % 12;
      const weight = !chord.tones.includes(tone)
        ? Math.min(1, (3 * amount) / total)
        : tone === 0 || tone === 3 || tone === 4
          ? 3
          : tone === 10 || tone === 11
            ? 2
            : 0.75;
      wanted += weight;
      if (heard.has(pc)) kept += weight;
    }
    sum += kept / wanted;
    count++;
    if (kept / wanted < 0.6)
      losses.push(
        `chord ${pitchName(chord.root).replace(/-?\d+$/, "")}${chord.name} incomplete`,
      );
  }
  return count ? sum / count : null;
}

function rhythmOf(
  original: Move[],
  played: Move[],
  start: number,
  beat: number,
  thin: number,
) {
  let wanted = 0;
  let kept = 0;
  for (const move of original) {
    const main = (move.tick - start) % beat === 0 || move.newShape;
    // Repeated strums are filler.
    const weight = (main ? 2 : thin) * (move.changed ? 1 : 0.5);
    wanted += weight;
    const distance = Math.min(
      ...played.map((p) => Math.abs(p.tick - move.tick)),
    );
    kept += weight * (distance <= near ? 1 : distance <= quarter / 4 ? 0.4 : 0);
  }
  const extra = played.filter(
    (p) => !original.some((o) => Math.abs(o.tick - p.tick) <= near),
  ).length;
  return (kept / wanted) * (1 - 0.7 * (extra / Math.max(1, played.length)));
}

/** Notes that were never in the original around that moment. */
function wrongNotes(original: Move[], played: Move[], losses: string[]) {
  const source = original.flatMap(pitched);
  const pcs = (notes: Note[]) =>
    new Set(
      notes.flatMap((n) => [
        pitchClass(n.pitch),
        pitchClass(n.bent ?? n.pitch),
      ]),
    );
  const all = pcs(source);
  let wrong = 0;
  const notes = played.flatMap(pitched);
  for (const n of notes) {
    const around = source.filter(
      (o) => o.start <= n.start + quarter && ringEnd(o) >= n.start - quarter,
    );
    const pc = pitchClass(n.pitch);
    if (pcs(around).has(pc)) continue;
    const profile = new Map([...pcs(around)].map((p) => [p, 1]));
    const chord = around.length
      ? chordOf(profile, pitchClass(lowest(around).pitch))
      : null;
    const cost = all.has(pc)
      ? 0.5
      : profile.size > 2 && chord?.tones.includes((pc - chord.root + 12) % 12)
        ? 0.25
        : 1;
    wrong += cost;
    if (cost === 1) losses.push(`added ${pitchName(n.pitch)}`);
  }
  return notes.length ? wrong / notes.length : 0;
}

/** A missing element hurts more than a plain average would show. */
function blend(scores: Scores, style: Style) {
  let sum = 0;
  let total = 0;
  for (const element of elements) {
    const score = scores[element];
    const weight = weights[style][element];
    if (score === null || !weight) continue;
    sum += weight * Math.sqrt(score);
    total += weight;
  }
  return total ? (sum / total) ** 2 : 0;
}

function compareBar(
  part: Part,
  index: number,
  original: Move[],
  played: Move[],
  hint: Style,
  level: LevelName,
): BarFaith | null {
  if (!original.length && !played.length) return null;
  const style = styleOf(original, hint);
  const losses: string[] = [];
  if (!original.length)
    return {
      score: 0,
      style,
      parts: { melody: null, bass: null, harmony: null, rhythm: null },
      wrong: 1,
      losses: ["notes added to a silent bar"],
    };
  const bar = part.bars[index];
  const beat =
    bar.denominator === 8 && bar.numerator % 3 === 0
      ? quarter * 1.5
      : (quarter * 4) / bar.denominator;
  const seconds =
    secondsAt(part, bar.start + bar.ticks) - secondsAt(part, bar.start);
  // Above the level's speed, thinning is the job, so only the skeleton counts in full.
  const thin = original.length / seconds > rateLimit(level, style) ? 0.25 : 1;

  const judge = (line: Note[], role: Role, top: boolean) => {
    if (!line.length) return null;
    let sum = 0;
    let total = 0;
    for (const target of targets(line, bar.start, beat, thin)) {
      const credit = creditOf(target, played, role, top);
      sum += target.weight * credit;
      total += target.weight;
      if (credit < 0.5 && target.weight >= 1)
        losses.push(
          `${role} ${pitchName(target.note.bent ?? target.note.pitch)} at beat ${Number(((target.tick - bar.start) / beat + 1).toFixed(2))}`,
        );
    }
    return sum / total;
  };
  const half =
    bar.ticks >= quarter * 4 && bar.numerator % 2 === 0
      ? bar.ticks / 2
      : bar.ticks;
  const parts: Scores = {
    melody: judge(
      melodyOf(original, style),
      "melody",
      style !== "chords" && style !== "riff",
    ),
    bass: judge(bassOf(original, style), "bass", true),
    harmony:
      original.some((m) => pitched(m).length > 1) || style === "chords"
        ? harmonyOf(
            original,
            played,
            bar.start,
            bar.start + bar.ticks,
            half,
            losses,
          )
        : null,
    rhythm: rhythmOf(original, played, bar.start, beat, thin),
  };
  const wrong = wrongNotes(original, played, losses);
  return {
    score: blend(parts, style) * (1 - Math.min(0.7, 1.5 * wrong)),
    style,
    parts,
    wrong,
    losses: [...new Set(losses)],
  };
}

/** The opening figure and the most repeated one- or two-bar figure. */
function findHook(byBar: Move[][], part: Part) {
  const signature = (index: number) => {
    const moves = byBar[index] ?? [];
    return moves
      .map((m) => {
        const notes = pitched(m);
        return `${m.tick - part.bars[index].start}:${notes.length ? pitchClass(highest(notes).pitch) : "x"}`;
      })
      .join(" ");
  };
  const signatures = byBar.map((_, i) => signature(i));
  const first = signatures.findIndex(Boolean);
  if (first < 0) return [];
  let best: number[] = [];
  for (const length of [2, 1]) {
    const found = new Map<string, number[]>();
    for (let i = 0; i + length <= signatures.length; i++) {
      const figure = signatures.slice(i, i + length);
      if (!figure.some(Boolean)) continue;
      const key = figure.join("|");
      found.set(key, [...(found.get(key) ?? []), i]);
    }
    const top = [...found.values()].sort((a, b) => b.length - a.length)[0];
    if (top && top.length > 1 && top.length * length > best.length)
      best = top.flatMap((i) => Array.from({ length }, (_, k) => i + k));
  }
  return [...new Set([first, first + 1, ...best])]
    .filter((i) => signatures[i])
    .sort((a, b) => a - b);
}

export function compareParts(
  original: Part,
  arranged: Part,
  hint: Style,
  level: LevelName,
): Faith {
  const split = (part: Part) => {
    const bars: Move[][] = original.bars.map(() => []);
    for (const move of movesOf(part)) bars[move.bar]?.push(shifted(part, move));
    return bars;
  };
  // Bars are compared by position, even if an earlier bar has the wrong length.
  const shifted = (part: Part, move: Move): Move => {
    const offset =
      original.bars[move.bar]?.start - part.bars[move.bar].start || 0;
    if (!offset) return move;
    return {
      ...move,
      tick: move.tick + offset,
      notes: move.notes.map((n) => ({
        ...n,
        start: n.start + offset,
        end: n.end + offset,
      })),
    };
  };
  const before = split(original);
  const after = split(arranged);
  const bars = before.map((moves, i) =>
    compareBar(original, i, moves, after[i], hint, level),
  );
  const scored = bars.filter((bar) => bar !== null);
  const average = (values: number[]) =>
    values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  const element = (name: Element) =>
    average(
      scored
        .filter((bar) => weights[bar.style][name] > 0)
        .map((bar) => bar.parts[name])
        .filter((s) => s !== null),
    );
  const hookBars = findHook(before, original);
  const hook = average(hookBars.map((i) => bars[i]?.score ?? 0)) ?? 1;
  const all = average(scored.map((bar) => bar.score)) ?? 1;
  return {
    melody: element("melody"),
    bass: element("bass"),
    harmony: element("harmony"),
    rhythm: element("rhythm"),
    hook,
    wrongNotes: average(scored.map((bar) => bar.wrong)) ?? 0,
    total: 0.8 * all + 0.2 * hook,
    hookBars: hookBars.map((i) => i + 1),
    bars,
  };
}

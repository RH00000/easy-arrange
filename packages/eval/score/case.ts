/** Scores one part at one level. docs/EVALUATOR.md explains the formula. */
import type { LevelName, Style } from "../src/paths.ts";
import {
  gradeBars,
  levelTop,
  summarize,
  type BarGrade,
  type PartGrade,
} from "./difficulty.ts";
import { compareParts, type Faith } from "./faithfulness.ts";
import { impossible } from "./hand.ts";
import { onsetsOf, secondsAt, type Part } from "./model.ts";

export type Failure = { bar: number; reason: string };
export type Graded = { bars: BarGrade[]; song: PartGrade };
export type CaseScore = {
  headline: number;
  faithfulness: number;
  levelFit: number;
  hard: Failure[];
  inherited: Failure[];
  faith: Faith;
  fit: Fit;
  original: PartGrade;
  arranged: PartGrade;
  originalBars: BarGrade[];
  arrangedBars: BarGrade[];
};
type Fit = {
  score: number;
  /** Share of played bars inside the level's limits. */
  within: number;
  tooHard: number;
  tooEasy: number;
  needlessChange: number;
  harderThanOriginal: number;
  fits: boolean;
};

export function gradePart(part: Part, style: Style): Graded {
  const bars = gradeBars(part, style);
  return { bars, song: summarize(bars) };
}

type Place = Failure & { tick: number; what: string };

/** Places no hand can play. `what` tells apart the ones already in the original. */
function unplayable(part: Part, topSpeed = 14) {
  const found: Place[] = [];
  const onsets = onsetsOf(part);
  onsets.forEach((onset, i) => {
    const bar = onset.bar + 1;
    const notes = onset.notes.map((n) => `${n.string}:${n.fret}`).join();
    const tick = onset.tick - part.bars[onset.bar].start;
    for (const reason of impossible(onset.notes, part))
      found.push({ bar, tick, what: `${notes} ${reason}`, reason });
    const run = onsets.slice(i, i + 5);
    if (run.length === 5 && run.every((o) => o.notes.length === 1)) {
      const speed = 4 / (run[4].time - run[0].time);
      // The rhythm came from the original even when the frets differ.
      if (speed > topSpeed)
        found.push({
          bar,
          tick,
          what: "speed",
          reason: `single notes at ${speed.toFixed(0)} per second`,
        });
    }
    const before = onsets[i - 1];
    const frets = (o: typeof onset) =>
      o.notes.filter((n) => n.fret > 0 && !n.dead).map((n) => n.fret);
    if (before && onset.time - before.time < 0.08) {
      const [a, b] = [frets(before), frets(onset)];
      const leap =
        a.length && b.length
          ? Math.max(
              Math.min(...b) - Math.max(...a),
              Math.min(...a) - Math.max(...b),
            )
          : 0;
      if (leap > 5 && !onset.notes.some((n) => n.slide || n.tap))
        found.push({
          bar,
          tick,
          what: "leap",
          reason: `leap of ${leap} frets in ${Math.round((onset.time - before.time) * 1000)} ms`,
        });
    }
  });
  return found;
}

/** The arrangement must keep the form of the song: same bars, meters, lengths and tempo. */
function structure(original: Part, arranged: Part): Failure[] {
  const failures: Failure[] = [];
  if (original.bars.length !== arranged.bars.length)
    failures.push({
      bar: 0,
      reason: `${arranged.bars.length} bars instead of ${original.bars.length}`,
    });
  original.bars.forEach((bar, i) => {
    const other = arranged.bars[i];
    if (!other) return;
    const fail = (reason: string) => failures.push({ bar: i + 1, reason });
    // A bar shorter than its meter may be written with a meter that fits it, since Guitar Pro 7 can only mark the first bar as short.
    const isRewritten =
      bar.ticks < (3840 * bar.numerator) / bar.denominator &&
      bar.ticks === other.ticks;
    if (
      !isRewritten &&
      (bar.numerator !== other.numerator ||
        bar.denominator !== other.denominator)
    )
      fail(
        `meter ${other.numerator}/${other.denominator} instead of ${bar.numerator}/${bar.denominator}`,
      );
    else if (Math.abs(bar.ticks - other.ticks) > 1)
      fail(`bar lasts ${other.ticks} ticks instead of ${bar.ticks}`);
    // The source may itself be over- or underfull. Only a new problem counts.
    // Rounding of tiny tuplets can cost a few ticks.
    const slack = bar.ticks / 100;
    const allowed = [bar.ticks, ...bar.filled];
    const long = Math.max(0, ...other.filled);
    if (long > Math.max(...allowed) + slack)
      fail(`overfull bar: ${long} of ${bar.ticks} ticks`);
    if (long && long < Math.min(bar.ticks, Math.max(0, ...bar.filled)) - slack)
      fail(`underfull bar: ${long} of ${bar.ticks} ticks`);
    const length = (part: Part, b: typeof bar) =>
      secondsAt(part, b.start + b.ticks) - secondsAt(part, b.start);
    const [was, is] = [length(original, bar), length(arranged, other)];
    if (Math.abs(was - is) > 0.02 * was) fail("tempo changed");
  });
  return failures;
}

/** 1 inside the level (half a grade of tolerance), halved for each grade beyond it. */
const barFit = (grade: number, top: number) =>
  2 ** -Math.max(0, grade - top - 0.5);

function levelFit(
  original: Graded,
  arranged: Graded,
  faith: Faith,
  level: LevelName,
): Fit {
  const top = levelTop[level];
  const played = arranged.bars.filter((b) => b.grade > 0);
  const mean = played.length
    ? played.reduce((sum, b) => sum + barFit(b.grade, top), 0) / played.length
    : 1;
  const tooHard =
    1 -
    (0.5 * mean +
      0.3 * barFit(arranged.song.p95, top) +
      0.2 * barFit(arranged.song.hardest.grade, top));
  // Only a song above the level can be made too easy for it.
  const floor = top - 2;
  const tooEasy =
    original.song.grade > top + 0.5
      ? Math.min(0.4, 0.2 * Math.max(0, floor - arranged.song.grade))
      : 0;
  const fitting = faith.bars.filter(
    (bar, i) => bar && original.bars[i].grade <= top,
  );
  const needlessChange = fitting.length
    ? (0.4 * fitting.reduce((sum, bar) => sum + 1 - bar!.score, 0)) /
      faith.bars.filter(Boolean).length
    : 0;
  const harderThanOriginal = Math.min(
    0.5,
    0.25 * Math.max(0, arranged.song.grade - original.song.grade - 0.25),
  );
  const within = played.length
    ? played.filter((b) => b.grade <= top + 0.5).length / played.length
    : 1;
  return {
    score:
      (1 - tooHard) *
      (1 - tooEasy) *
      (1 - needlessChange) *
      (1 - harderThanOriginal),
    within,
    tooHard,
    tooEasy,
    needlessChange,
    harderThanOriginal,
    fits: within >= 0.95 && arranged.song.hardest.grade <= top + 1.5,
  };
}

export function scoreCase(
  original: Part,
  arranged: Part,
  style: Style,
  level: LevelName,
  gradedOriginal = gradePart(original, style),
): CaseScore {
  const graded =
    arranged === original ? gradedOriginal : gradePart(arranged, style);
  const faith = compareParts(original, arranged, style, level);
  const fit = levelFit(gradedOriginal, graded, faith, level);

  const hard = arranged === original ? [] : structure(original, arranged);
  const inherited: Failure[] = [];
  // Export rounds tiny note values, which must not push a borderline run over the line.
  const known = unplayable(original, 13);
  for (const { bar, tick, what, reason } of unplayable(arranged)) {
    const old = known.some(
      (k) => k.bar === bar && k.what === what && Math.abs(k.tick - tick) < 20,
    );
    const list = old ? inherited : hard;
    if (!list.some((f) => f.bar === bar && f.reason === reason))
      list.push({ bar, reason });
  }

  // Squared, because a song with half its notes gone is much less than half a song.
  const [f, l] = [faith.total ** 2, fit.score];
  return {
    headline: hard.length || f + l === 0 ? 0 : (100 * 2 * f * l) / (f + l),
    faithfulness: 100 * faith.total,
    levelFit: 100 * l,
    hard,
    inherited,
    faith,
    fit,
    original: gradedOriginal.song,
    arranged: graded.song,
    originalBars: gradedOriginal.bars,
    arrangedBars: graded.bars,
  };
}

/** The checks behind validate.ts: published grades, damaged and harmlessly changed arrangements, exercises. */
import type { LevelName, Song, Style } from "../src/paths.ts";
import { gradePart, scoreCase, type CaseScore } from "./case.ts";
import { componentScores } from "./cases.ts";
import { bandOf, levelTop, type PartGrade } from "./difficulty.ts";
import { ladders } from "./ladders.ts";
import { partFromTex, type Part } from "./model.ts";
import { bad, good, randomFrom, shareChanged } from "./mutate.ts";

export type Trial = {
  name: string;
  place: string;
  /** Reference and changed scores, 0 to 100. */
  headline: [number, number];
  component: [number, number];
  passed: boolean;
};
export type SongResult = {
  id: string;
  grade?: { song: PartGrade; reason: string };
  bad: Trial[];
  good: Trial[];
  noReference: number;
};

/** "Clearly below" means at least this many points. */
const margin = 5;

export function badTrials(
  original: Part,
  reference: { part: Part; score: CaseScore },
  style: Style,
  level: LevelName,
  place: string,
): Trial[] {
  const trials: Trial[] = [];
  const before = componentScores(reference.score);
  const add = (name: string, part: Part, damages: keyof typeof before) => {
    const score = scoreCase(original, part, style, level);
    const component: Trial["component"] = [
      before[damages]!,
      componentScores(score)[damages] ?? 0,
    ];
    const headline: Trial["headline"] = [
      reference.score.headline,
      score.headline,
    ];
    trials.push({
      name,
      place: `${place}/${level}`,
      headline,
      component,
      passed:
        headline[1] <= headline[0] - margin &&
        component[1] <= component[0] - margin,
    });
  };
  for (const [name, { damages, styles, make }] of Object.entries(bad)) {
    if (styles && !styles.includes(style)) continue;
    if (before[damages] === null) continue;
    const part = make(reference.part, randomFrom(place.length * 7 + 1), style);
    if (shareChanged(reference.part, part) < 0.1) continue;
    add(name, part, damages);
  }
  // Only a fair test when the original is well above the level.
  if (
    reference.part !== original &&
    reference.score.original.grade > levelTop[level] + 2
  )
    add("hard original returned unchanged", original, "levelFit");
  return trials;
}

export function goodTrials(
  original: Part,
  style: Style,
  place: string,
  graded = gradePart(original, style),
): Trial[] {
  return Object.entries(good).flatMap(([name, { mayLose, make }]) => {
    const part = make(original);
    if (shareChanged(original, part) < 0.02) return [];
    const score = scoreCase(original, part, style, "beginner", graded);
    const kept = score.faithfulness;
    return {
      name,
      place,
      headline: [100, score.headline],
      component: [100, kept],
      passed: kept >= 100 - mayLose,
    };
  });
}

/** Published grades of all boards on one 0 to 8 scale. RCM has ten levels, mapped by the bands in LEVELS.md. */
export function gradeNumber(system: string, grade: string) {
  const number = Number(/\d+/.exec(grade)?.[0] ?? 0);
  if (!/RCM/i.test(system)) return number;
  return [0, 1, 2, 3, 4, 4.5, 5, 6, 7, 7.5, 8][number];
}

export function spearman(xs: number[], ys: number[]) {
  const ranks = (values: number[]) =>
    values.map(
      (v) =>
        values.filter((w) => w < v).length +
        (values.filter((w) => w === v).length + 1) / 2,
    );
  const [a, b] = [ranks(xs), ranks(ys)];
  const mean = (xs.length + 1) / 2;
  let [top, left, right] = [0, 0, 0];
  a.forEach((x, i) => {
    top += (x - mean) * (b[i] - mean);
    left += (x - mean) ** 2;
    right += (b[i] - mean) ** 2;
  });
  return top / Math.sqrt(left * right);
}

const bands = ["beginner", "intermediate", "advanced"];

export function publishedGrades(
  songs: Song[],
  results: Map<string, SongResult>,
) {
  const seen = new Set<string>();
  const pieces = songs.flatMap((song) => {
    const published = song.publishedGrade;
    const grade = results.get(song.id)?.grade;
    // Two boards or two files can grade the same piece.
    const key = `${song.creator}|${song.title}`
      .toLowerCase()
      .replace(/[^a-z0-9|]/g, "");
    if (!published || !grade || seen.has(key)) return [];
    seen.add(key);
    return {
      id: song.id,
      // Trinity grades its own simplified arrangements, not the full tabs we have.
      group: /^Trinity Rock/.test(published.system) ? "full songs" : song.split,
      style: song.tracks[0].style,
      published: `${published.system} ${published.grade}`,
      number: gradeNumber(published.system, published.grade),
      band: published.band as string,
      grade: Number(grade.song.grade.toFixed(1)),
      measured: bandOf(grade.song.grade) as string,
      median: Number(grade.song.median.toFixed(2)),
      p95: Number(grade.song.p95.toFixed(2)),
      reason: grade.reason,
    };
  });
  return Object.fromEntries(
    (["dev", "heldout", "full songs"] as const).map((split) => {
      const group = pieces.filter((p) => p.group === split);
      const gap = (p: (typeof group)[number]) =>
        Math.abs(bands.indexOf(p.band) - bands.indexOf(p.measured));
      return [
        split,
        {
          pieces: group.length,
          spearman: spearman(
            group.map((p) => p.number),
            group.map((p) => p.grade),
          ),
          rightBand: group.filter((p) => gap(p) === 0).length,
          withinOneBand: group.filter((p) => gap(p) <= 1).length,
          perBand: Object.fromEntries(
            bands.map((band) => {
              const inBand = group.filter((p) => p.band === band);
              return [
                band,
                {
                  pieces: inBand.length,
                  right: inBand.filter((p) => gap(p) === 0).length,
                },
              ];
            }),
          ),
          disagreements: group.filter((p) => gap(p) > 0),
          all: group,
        },
      ];
    }),
  );
}

export function checkLadders() {
  return Object.entries(ladders).map(([style, steps]) => {
    const grades = steps.map(({ name, level, tex }) => {
      const { grade } = gradePart(partFromTex(tex), style as Style).song;
      return { name, level, grade, measured: bandOf(grade) };
    });
    return {
      style,
      grades,
      ordered: grades.every((g, i) => !i || g.grade > grades[i - 1].grade),
      rightBand: grades.every((g) => g.level === g.measured),
    };
  });
}

export function tally(trials: Trial[]) {
  return [...new Set(trials.map((t) => t.name))].map((name) => {
    const group = trials.filter((t) => t.name === name);
    const mean = (pick: (t: Trial) => number) =>
      group.reduce((sum, t) => sum + pick(t), 0) / group.length;
    return {
      name,
      trials: group.length,
      passed: group.filter((t) => t.passed).length,
      headlineBelow: group.filter(
        (t) => t.headline[1] <= t.headline[0] - margin,
      ).length,
      headline: [mean((t) => t.headline[0]), mean((t) => t.headline[1])],
      component: [mean((t) => t.component[0]), mean((t) => t.component[1])],
      failures: group.filter((t) => !t.passed),
    };
  });
}

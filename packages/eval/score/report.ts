/** Averages over cases: tracks within a song first, then songs, so that long or many-track songs don't dominate. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { reports } from "../src/paths.ts";
import {
  components,
  type CaseRecord,
  type Component,
  type RejectCheck,
} from "./cases.ts";

export type Row = {
  songs: number;
  cases: number;
  headline: number;
  scores: Record<Component, number | null>;
  /** Share of cases where 95% of bars are inside the level. */
  fits: number;
  originalGrade: number;
  arrangedGrade: number;
  hardFailures: number;
  inheritedUnplayable: number;
};
export type Report = {
  run: string;
  split: "dev" | "heldout";
  groups: Record<string, Row>;
  /** Of the parts above intermediate, how many get easier in clear steps. */
  ladder: Record<string, { parts: number; ordered: number; distinct: number }>;
  rejects: { passed: number; total: number };
  /** Named only for dev. */
  failedRejects?: string[];
  unreadable: string[] | number;
  cases?: CaseRecord[];
};

const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

export function averageOf(
  cases: CaseRecord[],
  pick: (record: CaseRecord) => number | null | undefined,
) {
  const songs = new Map<string, number[]>();
  for (const record of cases) {
    const value = pick(record);
    if (value === null || value === undefined) continue;
    songs.set(record.song, [...(songs.get(record.song) ?? []), value]);
  }
  return mean([...songs.values()].map((values) => mean(values)!));
}

export const tenth = (value: number | null) =>
  value === null ? null : Math.round(value * 10) / 10;

export function rowOf(cases: CaseRecord[]): Row {
  return {
    songs: new Set(cases.map((c) => c.song)).size,
    cases: cases.length,
    headline: tenth(averageOf(cases, (c) => c.headline)) ?? 0,
    scores: Object.fromEntries(
      components.map((name) => [
        name,
        tenth(averageOf(cases, (c) => c.scores[name])),
      ]),
    ) as Row["scores"],
    fits: tenth(averageOf(cases, (c) => (c.fit?.fits ? 100 : 0))) ?? 0,
    originalGrade: tenth(averageOf(cases, (c) => c.original?.grade)) ?? 0,
    arrangedGrade: tenth(averageOf(cases, (c) => c.arranged?.grade)) ?? 0,
    hardFailures: cases.filter((c) => c.hard.length).length,
    inheritedUnplayable: cases.filter((c) => c.inherited.length).length,
  };
}

/** Keys look like "real/default/beginner/riff". */
export function groupsOf(cases: CaseRecord[]) {
  const groups = new Map<string, CaseRecord[]>();
  for (const record of cases) {
    const base = `${record.kind}/${record.variant}/${record.level}`;
    for (const key of [
      base,
      `${base}/${record.style}`,
      `${base}/format:${record.format}`,
    ])
      groups.set(key, [...(groups.get(key) ?? []), record]);
  }
  return Object.fromEntries(
    [...groups]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, group]) => [key, rowOf(group)]),
  );
}

function ladderOf(cases: CaseRecord[]): Report["ladder"] {
  const parts = new Map<string, Partial<Record<string, CaseRecord>>>();
  for (const record of cases) {
    const key = `${record.kind}/${record.variant}|${record.song}/${record.track}`;
    parts.set(key, { ...parts.get(key), [record.level]: record });
  }
  const result: Report["ladder"] = {};
  for (const [key, { beginner, intermediate }] of parts) {
    if (!beginner?.arranged || !intermediate?.arranged) continue;
    const original = beginner.original!.grade;
    if (original <= 5.5) continue;
    const row = (result[key.split("|")[0]] ??= {
      parts: 0,
      ordered: 0,
      distinct: 0,
    });
    const [b, i] = [beginner.arranged.grade, intermediate.arranged.grade];
    row.parts++;
    if (b <= i + 0.25 && i <= original + 0.25) row.ordered++;
    if (b <= i - 0.5 && i <= original - 0.5) row.distinct++;
  }
  return result;
}

export function reportOf(
  run: string,
  split: Report["split"],
  cases: CaseRecord[],
  rejects: RejectCheck[],
  unreadable: string[],
): Report {
  const report: Report = {
    run,
    split,
    groups: groupsOf(cases),
    ladder: ladderOf(cases),
    rejects: {
      passed: rejects.filter((r) => r.passed).length,
      total: rejects.length,
    },
    unreadable: split === "dev" ? unreadable : unreadable.length,
  };
  if (split === "dev") {
    report.failedRejects = rejects.filter((r) => !r.passed).map((r) => r.song);
    report.cases = cases;
  }
  return report;
}

export function readReport(run: string): Report {
  const file = path.join(reports, `${run}.json`);
  return JSON.parse(readFileSync(file, "utf8"));
}

const cell = (value: number | null) =>
  (value === null ? "-" : value.toFixed(1)).padStart(6);

export function printRows(rows: [string, Row][]) {
  const names = ["total", "faith", "level", "melody", "bass", "harm", "rhythm"];
  console.log(
    `${"".padEnd(44)}songs ${[...names, "hook", "fits%", "orig", "arr"].map((n) => n.padStart(6)).join(" ")}  hard inherited`,
  );
  for (const [name, row] of rows)
    console.log(
      `${name.padEnd(44)}${String(row.songs).padStart(5)} ${[row.headline, ...components.map((c) => row.scores[c]), row.fits, row.originalGrade, row.arrangedGrade].map(cell).join(" ")} ${String(row.hardFailures).padStart(5)} ${String(row.inheritedUnplayable).padStart(9)}`,
    );
}

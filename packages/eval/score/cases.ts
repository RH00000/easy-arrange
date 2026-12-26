/** Reads songs and runner output from disk and turns them into scored cases. */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  corpus,
  runs,
  type LevelName,
  type LevelResult,
  type Meta,
  type Song,
  type Style,
} from "../src/paths.ts";
import { gradePart, scoreCase, type CaseScore, type Failure } from "./case.ts";
import type { PartGrade } from "./difficulty.ts";
import { elements } from "./faithfulness.ts";
import { loadBytes, toPart, type Part } from "./model.ts";

export const levels: LevelName[] = ["beginner", "intermediate"];
export const variants = ["default", "switches"] as const;
export type Variant = (typeof variants)[number];

export const components = [
  "faithfulness",
  "levelFit",
  ...elements,
  "hook",
] as const;
export type Component = (typeof components)[number];

export type CaseRecord = {
  song: string;
  title: string;
  kind: Song["kind"];
  format: string;
  track: number;
  style: Style;
  level: LevelName;
  variant: Variant;
  status: LevelResult["status"] | "refused" | "missing" | "crashed";
  headline: number;
  /** All 0 to 100. Null when the song has none, such as bass in a solo. */
  scores: Record<Component, number | null>;
  hard: Failure[];
  inherited: Failure[];
  original?: PartGrade;
  arranged?: PartGrade;
  fit?: CaseScore["fit"];
  wrongNotes?: number;
  hookBars?: number[];
  bars?: {
    bar: number;
    original: number;
    arranged: number;
    faith: number | null;
    reasons: string[];
    losses: string[];
  }[];
};
export type RejectCheck = { song: string; passed: boolean };

export const loadPart = (file: string, track: number) =>
  toPart(loadBytes(readFileSync(file)), track);

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** The file a player would open: the arrangement, or the original when none was offered. */
export function arrangedPart(
  folder: string,
  level: LevelName,
  original: Part,
): { status: CaseRecord["status"]; part?: Part; problem?: string } {
  const metaFile = path.join(folder, "meta.json");
  if (!existsSync(metaFile))
    return { status: "missing", problem: "no output for this part" };
  const result = (JSON.parse(readFileSync(metaFile, "utf8")) as Meta).levels[
    level
  ];
  if (!result) return { status: "missing", problem: "level missing" };
  if (result.status === "not-offered")
    return { status: result.status, part: original };
  if (result.status === "error")
    return { status: "error", problem: `arranger error: ${result.error}` };
  try {
    return {
      status: "ok",
      part: loadPart(path.join(folder, `${level}.gp`), 0),
    };
  } catch (error) {
    return { status: "ok", problem: `file won't reopen: ${message(error)}` };
  }
}

export function scoreSong(
  song: Song,
  run: string,
  wanted: readonly Variant[],
  crash: string | undefined,
): { cases: CaseRecord[]; reject?: RejectCheck; unreadable?: string } {
  const root = path.join(runs, run);
  const refusal = path.join(root, "default", song.id, "import-error.json");
  const refused = existsSync(refusal);
  if (song.expect === "reject")
    return { cases: [], reject: { song: song.id, passed: refused && !crash } };

  let score: ReturnType<typeof loadBytes> | undefined;
  let unreadable: string | undefined;
  try {
    score = loadBytes(readFileSync(path.join(corpus, song.file)));
  } catch (error) {
    unreadable = `${song.id}: ${message(error)}`;
  }
  const cases: CaseRecord[] = [];
  for (const { index, style } of song.tracks) {
    let original: Part | undefined;
    try {
      original = score && toPart(score, index);
    } catch (error) {
      unreadable = `${song.id} track ${index}: ${message(error)}`;
    }
    const graded = original && gradePart(original, style);
    for (const variant of wanted)
      for (const level of levels) {
        const base = {
          song: song.id,
          title: song.title,
          kind: song.kind,
          format: song.format,
          track: index,
          style,
          level,
          variant,
        };
        const failed = (status: CaseRecord["status"], reason: string) =>
          cases.push({
            ...base,
            status,
            headline: 0,
            scores: Object.fromEntries(
              components.map((name) => [name, 0]),
            ) as CaseRecord["scores"],
            hard: [{ bar: 0, reason }],
            inherited: [],
            original: graded?.song,
          });
        if (crash) {
          failed("crashed", crash);
          continue;
        }
        if (refused) {
          const { error } = JSON.parse(readFileSync(refusal, "utf8"));
          failed("refused", `import refused: ${error}`);
          continue;
        }
        if (!original || !graded) continue;
        const folder = path.join(root, variant, song.id, String(index));
        const { status, part, problem } = arrangedPart(folder, level, original);
        if (!part) {
          failed(status, problem!);
          continue;
        }
        const result = scoreCase(original, part, style, level, graded);
        cases.push({ ...base, status, ...recordOf(result) });
      }
  }
  return { cases, unreadable };
}

const round = (value: number | null) =>
  value === null ? null : Math.round(value * 10) / 10;

export function componentScores(result: CaseScore): CaseRecord["scores"] {
  const { faith } = result;
  const percent = (value: number | null) =>
    round(value === null ? null : value * 100);
  return {
    faithfulness: round(result.faithfulness),
    levelFit: round(result.levelFit),
    melody: percent(faith.melody),
    bass: percent(faith.bass),
    harmony: percent(faith.harmony),
    rhythm: percent(faith.rhythm),
    hook: percent(faith.hook),
  };
}

function recordOf(result: CaseScore) {
  const { faith } = result;
  return {
    headline: round(result.headline)!,
    scores: componentScores(result),
    hard: result.hard,
    inherited: result.inherited,
    original: result.original,
    arranged: result.arranged,
    fit: result.fit,
    wrongNotes: faith.wrongNotes,
    hookBars: faith.hookBars,
    bars: result.originalBars.map((bar, i) => ({
      bar: i + 1,
      original: round(bar.grade)!,
      arranged: round(result.arrangedBars[i]?.grade ?? 0)!,
      faith: round(100 * (faith.bars[i]?.score ?? NaN)),
      reasons: result.arrangedBars[i]?.reasons ?? [],
      losses: faith.bars[i]?.losses ?? [],
    })),
  };
}

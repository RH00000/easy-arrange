import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

/** The checkout this file belongs to, which may be a linked worktree. */
export const repo = path.resolve(import.meta.dirname, "../../..");

/** Songs and runs live once, in the main checkout, so every worktree compares against the same data. */
export const data = path.join(
  path.dirname(
    execFileSync(
      "git",
      ["rev-parse", "--path-format=absolute", "--git-common-dir"],
      { cwd: repo, encoding: "utf8" },
    ).trim(),
  ),
  ".generated",
);
export const corpus = path.join(data, "corpus");
export const runs = path.join(data, "eval", "runs");
export const reports = path.join(data, "eval", "reports");

export type Style = "riff" | "chords" | "solo" | "fingerstyle";
export type LevelName = "beginner" | "intermediate";
export type Song = {
  id: string;
  title: string;
  creator: string;
  kind: "real" | "synthetic";
  file: string;
  format: string;
  tracks: {
    index: number;
    name: string;
    style: Style;
    strings: number;
    tuning: number[];
    capo: number;
  }[];
  genre: string;
  bars: number;
  features: string[];
  publishedGrade?: {
    system: string;
    grade: string;
    band: "beginner" | "intermediate" | "advanced";
    url: string;
  };
  expect?: "reject";
  split: "dev" | "heldout";
};
export type LevelResult = {
  status: "ok" | "not-offered" | "error";
  error?: string;
  ms: number;
  flaggedBars: number[];
};
export type Meta = { levels: Record<LevelName, LevelResult> };

export function readManifest(): Song[] {
  return JSON.parse(
    readFileSync(path.join(repo, "packages/eval/corpus/manifest.json"), "utf8"),
  );
}

/** A small fixed sample for everyday iteration: every nth short song within each style. */
export function quickSubset(songs: Song[], size = 24) {
  const groups = new Map<string, Song[]>();
  for (const song of songs) {
    if (song.bars > 120) continue;
    const style = song.tracks[0]?.style ?? "none";
    groups.set(style, [...(groups.get(style) ?? []), song]);
  }
  const each = Math.ceil(size / groups.size);
  return [...groups.values()].flatMap((group) => {
    const sorted = [...group].sort((a, b) => (a.id < b.id ? -1 : 1));
    const step = Math.max(1, sorted.length / each);
    return Array.from(
      { length: Math.min(each, sorted.length) },
      (_, i) => sorted[Math.floor(i * step)],
    );
  });
}

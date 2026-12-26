/**
 * Prints the original above the arrangement as tab, with difficulty and losses per bar.
 * node packages/eval/score/show.ts <run> <songId> <track> <level> [--bars 5-12] [--variant switches] [--allow-heldout]
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { corpus, readManifest, runs, type LevelName } from "../src/paths.ts";
import { scoreCase, type Failure } from "./case.ts";
import { arrangedPart, componentScores, levels } from "./cases.ts";
import { barLines, describe } from "./tab.ts";
import { loadBytes, toPart } from "./model.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    bars: { type: "string" },
    variant: { type: "string", default: "default" },
    "allow-heldout": { type: "boolean", default: false },
  },
});
const [run, id, track, level] = positionals;
const song = readManifest().find((s) => s.id === id);
if (!song) throw new Error(`No song called ${id}.`);
if (song.split === "heldout" && !values["allow-heldout"])
  throw new Error("This song is held out. Don't look at it while improving.");
if (!levels.includes(level as LevelName))
  throw new Error("The level must be beginner or intermediate.");
const info = song.tracks.find((t) => t.index === Number(track));
if (!info) throw new Error(`Track ${track} is not one of the song's parts.`);

const original = toPart(
  loadBytes(readFileSync(path.join(corpus, song.file))),
  info.index,
);
const folder = path.join(
  runs,
  run,
  values.variant,
  song.id,
  String(info.index),
);
const { status, part, problem } = arrangedPart(
  folder,
  level as LevelName,
  original,
);
if (!part) throw new Error(problem);
const result = scoreCase(original, part, info.style, level as LevelName);

console.log(`${song.title} – ${song.creator}, ${info.name}, ${info.style}`);
console.log(`Original:    ${describe(original)}`);
console.log(
  `${level}: ${status === "not-offered" ? "not offered, the player gets the original" : describe(part)}`,
);
console.log(
  `Total ${result.headline.toFixed(0)}  ${Object.entries(
    componentScores(result),
  )
    .map(([name, value]) => `${name} ${value?.toFixed(0) ?? "-"}`)
    .join("  ")}`,
);
console.log(
  `Grade ${result.original.grade.toFixed(1)} → ${result.arranged.grade.toFixed(1)}, hardest bar ${result.arranged.hardest.bar} (${result.arranged.hardest.reasons.join(", ")})`,
);
const list = (title: string, failures: Failure[]) => {
  for (const reason of new Set(failures.map((f) => f.reason)))
    console.log(
      `${title}: ${reason}, bars ${failures
        .filter((f) => f.reason === reason)
        .map((f) => f.bar)
        .join(" ")}`,
    );
};
list("HARD FAILURE", result.hard);
list("Unplayable in the original too", result.inherited);

const [from, to = from] = values.bars?.split("-").map(Number) ?? [
  1,
  original.bars.length,
];
for (let i = from - 1; i < Math.min(to, original.bars.length); i++) {
  const [was, is] = [result.originalBars[i], result.arrangedBars[i]];
  const faith = result.faith.bars[i];
  console.log(
    `\nBar ${i + 1}${result.faith.hookBars.includes(i + 1) ? " [hook]" : ""}  grade ${was.grade.toFixed(1)} → ${is?.grade.toFixed(1) ?? "?"}  kept ${faith ? (100 * faith.score).toFixed(0) : "-"}`,
  );
  console.log(barLines(original, i).join("\n"));
  if (was.reasons.length) console.log(`   hard: ${was.reasons.join(", ")}`);
  if (status === "not-offered" || !part.bars[i]) continue;
  console.log(barLines(part, i).join("\n"));
  if (is.reasons.length) console.log(`   hard: ${is.reasons.join(", ")}`);
  if (faith?.losses.length) console.log(`   lost: ${faith.losses.join(", ")}`);
}

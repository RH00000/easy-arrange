/**
 * Checks the evaluator itself. node packages/eval/score/validate.ts [--run baseline] [--heldout]
 * Held-out grades stay hidden without the flag. Look at them only after freezing the parameters.
 * Prints a summary and writes .generated/eval/reports/validation.json.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  isMainThread,
  parentPort,
  Worker,
  workerData,
} from "node:worker_threads";
import { availableParallelism } from "node:os";
import {
  corpus,
  readManifest,
  reports,
  runs,
  type Song,
} from "../src/paths.ts";
import { gradePart, scoreCase } from "./case.ts";
import { arrangedPart, levels, loadPart } from "./cases.ts";
import {
  badTrials,
  checkLadders,
  goodTrials,
  publishedGrades,
  tally,
  type SongResult,
} from "./checks.ts";
import { tuning } from "./difficulty.ts";

if (isMainThread) await main();
else
  parentPort!.on("message", (song: Song) =>
    parentPort!.postMessage(checkSong(song, workerData.run)),
  );

function checkSong(song: Song, run: string): SongResult {
  const result: SongResult = {
    id: song.id,
    bad: [],
    good: [],
    noReference: 0,
  };
  for (const { index, style } of song.tracks) {
    const original = loadPart(path.join(corpus, song.file), index);
    const graded = gradePart(original, style);
    if (!result.grade || graded.song.grade > result.grade.song.grade)
      result.grade = {
        song: graded.song,
        reason: graded.song.hardest.reasons.join(", "),
      };
    // Held-out pieces are only here for their published grade.
    if (song.split !== "dev") continue;
    result.good.push(
      ...goodTrials(original, style, `${song.id}/${index}`, graded),
    );
    for (const level of levels) {
      const folder = path.join(runs, run, "default", song.id, String(index));
      const arranged = arrangedPart(folder, level, original).part;
      const candidates = [original, ...(arranged ? [arranged] : [])].map(
        (part) => ({
          part,
          score: scoreCase(original, part, style, level, graded),
        }),
      );
      const reference = candidates.reduce((a, b) =>
        b.score.headline > a.score.headline ? b : a,
      );
      // Damage can only show on something that was decent before.
      if (reference.score.headline < 50) {
        result.noReference++;
        continue;
      }
      result.bad.push(
        ...badTrials(original, reference, style, level, `${song.id}/${index}`),
      );
    }
  }
  return result;
}

async function main() {
  const { values } = parseArgs({
    options: {
      run: { type: "string", default: "baseline" },
      heldout: { type: "boolean", default: false },
    },
  });
  const songs = readManifest().filter(
    (s) =>
      s.expect !== "reject" &&
      (s.split === "dev" || (values.heldout && s.publishedGrade)),
  );
  if (!existsSync(path.join(runs, values.run, "run.json")))
    throw new Error(`Run ${values.run} is missing or not finished.`);
  const results = new Map<string, SongResult>();
  const errors: string[] = [];
  const queue = [...songs].sort((a, b) => b.bars - a.bars);
  const lane = () =>
    new Promise<void>((resolve) => {
      let song: Song | undefined;
      let worker: Worker;
      const next = () => {
        song = queue.shift();
        if (song) worker.postMessage(song);
        else worker.terminate().then(() => resolve());
      };
      const start = () => {
        worker = new Worker(new URL(import.meta.url), {
          workerData: { run: values.run },
        });
        worker.on("message", (result: SongResult) => {
          results.set(result.id, result);
          next();
        });
        worker.on("error", (error) => {
          errors.push(`${song?.id}: ${error.message}`);
          start();
        });
        next();
      };
      start();
    });
  await Promise.all(
    Array.from({ length: Math.max(1, availableParallelism() - 4) }, lane),
  );

  const all = [...results.values()];
  const validation = {
    parameters: tuning,
    published: publishedGrades(songs, results),
    ladders: checkLadders(),
    bad: tally(all.flatMap((r) => r.bad)),
    good: tally(all.flatMap((r) => r.good)),
    noReference: all.reduce((sum, r) => sum + r.noReference, 0),
    errors,
  };
  mkdirSync(reports, { recursive: true });
  writeFileSync(
    path.join(reports, "validation.json"),
    JSON.stringify(validation, null, 1),
  );

  for (const [split, p] of Object.entries(validation.published)) {
    if (!p.pieces) continue;
    console.log(
      `\nPublished grades, ${split}: ${p.pieces} pieces, Spearman ${p.spearman.toFixed(2)}, right band ${p.rightBand}/${p.pieces}, within one band ${p.withinOneBand}/${p.pieces}`,
    );
    for (const [band, row] of Object.entries(p.perBand))
      console.log(`  ${band}: ${row.right}/${row.pieces}`);
    for (const d of p.disagreements)
      console.log(
        `  ${d.id}: ${d.published} = ${d.band}, measured ${d.grade} = ${d.measured} (${d.reason})`,
      );
  }
  console.log("\nLadders");
  for (const { style, grades, ordered, rightBand } of validation.ladders)
    console.log(
      `  ${style}: ${grades.map((g) => g.grade.toFixed(1)).join(" < ")} ${ordered ? "in order" : "OUT OF ORDER"}, ${rightBand ? "right bands" : "WRONG BANDS"}`,
    );
  for (const [title, rows] of [
    ["Bad arrangements must score clearly lower", validation.bad],
    ["Good changes must cost little", validation.good],
  ] as const) {
    console.log(`\n${title}`);
    for (const r of rows)
      console.log(
        `  ${r.name.padEnd(34)} ${String(r.passed).padStart(4)}/${String(r.trials).padEnd(4)} total ${r.headline.map((v) => v.toFixed(0)).join("→")}  element ${r.component.map((v) => v.toFixed(0)).join("→")}`,
      );
  }
  const trials = all.flatMap((r) => r.bad);
  console.log(
    `\nBad overall: ${trials.filter((t) => t.passed).length}/${trials.length}. No decent reference for ${validation.noReference} cases.`,
  );
  if (errors.length) console.log(`Errors: ${errors.join("; ")}`);
}

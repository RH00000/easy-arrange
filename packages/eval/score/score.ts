/**
 * Scores a run. node packages/eval/score/score.ts <run> [--variant default|switches]
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  isMainThread,
  parentPort,
  Worker,
  workerData,
} from "node:worker_threads";
import { readManifest, reports, runs, type Song } from "../src/paths.ts";
import {
  scoreSong,
  variants,
  type CaseRecord,
  type RejectCheck,
  type Variant,
} from "./cases.ts";
import { printRows, reportOf } from "./report.ts";

type RunFile = {
  split: "dev" | "heldout";
  songs: string[];
  failures: Record<string, string>;
};

if (isMainThread) await main();
else {
  const { run, wanted, failures } = workerData;
  parentPort!.on("message", (song: Song) => {
    parentPort!.postMessage(scoreSong(song, run, wanted, failures[song.id]));
  });
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { variant: { type: "string" } },
  });
  const run = positionals[0];
  if (!run || !/^[\w-]+$/.test(run)) throw new Error("Name the run to score.");
  if (values.variant && !variants.includes(values.variant as Variant))
    throw new Error("--variant must be default or switches.");
  const wanted = values.variant ? [values.variant as Variant] : variants;
  const file = path.join(runs, run, "run.json");
  if (!existsSync(file)) throw new Error(`${file} does not exist.`);
  const {
    split,
    songs: ids,
    failures,
  }: RunFile = JSON.parse(readFileSync(file, "utf8"));
  const started = performance.now();
  const manifest = new Map(readManifest().map((song) => [song.id, song]));
  const songs = ids.map((id) => {
    const song = manifest.get(id);
    if (!song) throw new Error(`${id} is in the run but not in the manifest.`);
    // The manifest decides, so a mislabeled run can't leak held-out songs.
    if (song.split !== split)
      throw new Error(`${id} is not in the ${split} split.`);
    return song;
  });

  const cases: CaseRecord[] = [];
  const rejects: RejectCheck[] = [];
  const unreadable: string[] = [];
  const queue = [...songs].sort((a, b) => b.bars - a.bars);
  const lane = () =>
    new Promise<void>((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url), {
        workerData: { run, wanted, failures },
      });
      const next = () => {
        const song = queue.shift();
        if (song) worker.postMessage(song);
        else worker.terminate().then(() => resolve(), reject);
      };
      worker.on("message", (result: ReturnType<typeof scoreSong>) => {
        cases.push(...result.cases);
        if (result.reject) rejects.push(result.reject);
        if (result.unreadable) unreadable.push(result.unreadable);
        next();
      });
      worker.on("error", reject);
      next();
    });
  const lanes = Math.max(1, Math.min(songs.length, availableParallelism() - 4));
  await Promise.all(Array.from({ length: lanes }, lane));
  const key = (c: CaseRecord) =>
    `${c.song}/${String(c.track).padStart(3)}/${c.level}/${c.variant}`;
  cases.sort((a, b) => (key(a) < key(b) ? -1 : 1));

  const report = reportOf(run, split, cases, rejects, unreadable);
  mkdirSync(reports, { recursive: true });
  writeFileSync(
    path.join(reports, `${run}.json`),
    JSON.stringify(report, null, 1),
  );
  const details = path.join(reports, `${run}.heldout-details.json`);
  rmSync(details, { force: true });
  if (split === "heldout")
    writeFileSync(details, JSON.stringify({ cases, rejects, unreadable }));

  console.log(
    `${run} (${split}): ${songs.length} songs, ${cases.length} cases in ${((performance.now() - started) / 1000).toFixed(1)} s`,
  );
  printRows(
    Object.entries(report.groups).filter(([name]) => !name.includes("format:")),
  );
  for (const [name, row] of Object.entries(report.ladder))
    console.log(
      `${name}: of ${row.parts} hard parts, ${row.ordered} stay in order and ${row.distinct} have clear steps`,
    );
  console.log(
    `corrupt files refused: ${rejects.filter((r) => r.passed).length}/${rejects.length}`,
  );
  if (unreadable.length)
    console.log(
      `NOT SCORED, the evaluator can't read them: ${split === "dev" ? unreadable.join("; ") : unreadable.length}`,
    );
  if (split === "dev") {
    const failed = cases.filter((c) => c.hard.length);
    for (const c of failed.slice(0, 20))
      console.log(
        `  HARD ${c.song} track ${c.track} ${c.level} ${c.variant} bar ${c.hard[0].bar}: ${c.hard[0].reason}${c.hard.length > 1 ? ` (+${c.hard.length - 1})` : ""}`,
      );
    if (failed.length > 20)
      console.log(`  and ${failed.length - 20} more in the report`);
  }
}

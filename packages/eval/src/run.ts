/**
 * Runs the arranger over the corpus and saves what a user would download.
 * node packages/eval/src/run.ts <run name> [--split dev|heldout] [--quick] [--ref <git ref>] [--only <text>]
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { Worker } from "node:worker_threads";
import { build } from "esbuild";
import {
  data,
  quickSubset,
  readManifest,
  repo,
  runs,
  type Song,
} from "./paths.ts";

// One song is up to three parts, each arranged four times, and other jobs may be using the computer.
const songTimeoutMs = 180_000;

/** Bundles one version of the app's own import, arrange and export code. */
async function bundleArranger(ref: string | undefined, name: string) {
  const engines = path.join(data, "eval", "engines");
  let root = repo;
  if (ref) {
    const commit = execFileSync("git", ["rev-parse", "--short", ref], {
      cwd: repo,
      encoding: "utf8",
    }).trim();
    root = path.join(engines, commit);
    if (!existsSync(root)) {
      await mkdir(root, { recursive: true });
      const archive = execFileSync(
        "git",
        ["archive", commit, "apps/web/src", "packages/engine"],
        { cwd: repo, maxBuffer: 1 << 28 },
      );
      execFileSync("tar", ["-xf", "-"], { cwd: root, input: archive });
    }
  }
  const outfile = path.join(engines, `${name}.mjs`);
  await build({
    stdin: {
      contents: `
        export * from "@easy-arrange/engine";
        export { exportScore } from "./apps/web/src/export-score";
        export { importScore } from "./apps/web/src/import-score";`,
      resolveDir: root,
    },
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    logLevel: "error",
    alias: {
      "@easy-arrange/engine": path.join(root, "packages/engine/src/index.ts"),
      "@coderline/alphatab": path.join(
        repo,
        "packages/eval/node_modules/@coderline/alphatab",
      ),
    },
    plugins: [
      {
        name: "raw",
        setup({ onResolve, onLoad }) {
          onResolve({ filter: /\?raw$/ }, (args) => ({
            path: path.resolve(args.resolveDir, args.path.slice(0, -4)),
            namespace: "raw",
          }));
          onLoad({ filter: /.*/, namespace: "raw" }, async (args) => ({
            contents: await readFile(args.path, "utf8"),
            loader: "text",
          }));
        },
      },
    ],
  });
  return outfile;
}

/** Feeds songs to a few workers. A song that hangs or kills its worker is reported and the rest go on. */
async function runAll(songs: Song[], bundle: string, out: string) {
  const queue = [...songs].sort((a, b) => b.bars - a.bars);
  const failures: Record<string, string> = {};
  async function lane() {
    let worker: Worker | undefined;
    for (let song = queue.shift(); song; song = queue.shift()) {
      const { id } = song;
      worker ??= new Worker(new URL("worker.ts", import.meta.url), {
        workerData: { bundle, out },
        // alphaTab prints a line for every unusual bend.
        stdout: true,
        stderr: true,
      });
      worker.stdout.resume();
      worker.stderr.resume();
      const current = worker;
      const error = await new Promise<string | undefined>((resolve) => {
        const timer = setTimeout(
          () => done(`timed out after ${songTimeoutMs / 1000} s`),
          songTimeoutMs,
        );
        const finished = (result: { error?: string }) => done(result.error);
        const crashed = (cause: Error) => done(`crashed: ${cause.message}`);
        const exited = () => done("worker exited");
        function done(reason?: string) {
          clearTimeout(timer);
          current.off("message", finished);
          current.off("error", crashed);
          current.off("exit", exited);
          resolve(reason);
        }
        current.on("message", finished);
        current.on("error", crashed);
        current.on("exit", exited);
        current.postMessage(song);
      });
      if (error) {
        failures[id] = error;
        await current.terminate();
        worker = undefined;
      }
    }
    await worker?.terminate();
  }
  const lanes = Math.max(1, Math.min(8, availableParallelism() - 4));
  await Promise.all(Array.from({ length: lanes }, lane));
  return failures;
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    split: { type: "string", default: "dev" },
    ref: { type: "string" },
    only: { type: "string" },
    quick: { type: "boolean", default: false },
  },
});
const name = positionals[0];
if (!name || !/^[\w-]+$/.test(name))
  throw new Error("Name the run, using letters, numbers, - and _.");
if (!["dev", "heldout"].includes(values.split))
  throw new Error("--split must be dev or heldout.");

let songs = readManifest().filter(({ split }) => split === values.split);
if (values.quick) songs = quickSubset(songs);
if (values.only) songs = songs.filter(({ id }) => id.includes(values.only!));
const started = performance.now();
const out = path.join(runs, name);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const bundle = await bundleArranger(values.ref, name);
const failures = await runAll(songs, bundle, out);
const seconds = (performance.now() - started) / 1000;
await writeFile(
  path.join(out, "run.json"),
  JSON.stringify(
    {
      split: values.split,
      quick: values.quick,
      ref: values.ref ?? "working tree",
      songs: songs.map(({ id }) => id),
      failures,
      seconds,
    },
    null,
    2,
  ),
);
console.log(
  `${name}: ${songs.length} songs in ${seconds.toFixed(1)} s, ${Object.keys(failures).length} failed to finish`,
);
for (const [id, reason] of Object.entries(failures))
  console.log(`  ${id}: ${reason}`);

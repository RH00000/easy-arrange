import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parentPort, workerData } from "node:worker_threads";
import { corpus, type LevelResult, type Song } from "./paths.ts";

const { bundle, out } = workerData as { bundle: string; out: string };
const {
  arrange,
  exportScore,
  importScore,
  planArrangements,
  // Older versions started with the switches off.
  simplifyByDefault = false,
} = await import(pathToFileURL(bundle).href);
const levels = { beginner: 1, intermediate: 2 } as const;
const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

async function runSong(song: Song) {
  const bytes = await readFile(path.join(corpus, song.file));
  let imported;
  try {
    imported = await importScore(new File([bytes], path.basename(song.file)));
  } catch (error) {
    const folder = path.join(out, "default", song.id);
    await mkdir(folder, { recursive: true });
    await writeFile(
      path.join(folder, "import-error.json"),
      JSON.stringify({ error: message(error) }),
    );
    return;
  }
  for (const { index } of song.tracks) {
    const plan = planArrangements(imported.score.tracks[index]);
    for (const [variant, switches] of [
      ["default", simplifyByDefault],
      ["switches", true],
    ] as const) {
      const folder = path.join(out, variant, song.id, String(index));
      await mkdir(folder, { recursive: true });
      const results: Record<string, LevelResult> = {};
      for (const [name, level] of Object.entries(levels)) {
        // The app also lets a Beginner original use Easier chords.
        const offered =
          plan.targets.includes(level) ||
          (switches && level === 1 && !plan.targets.length);
        if (!offered) {
          results[name] = { status: "not-offered", ms: 0, flaggedBars: [] };
          continue;
        }
        const start = performance.now();
        try {
          const result = arrange(
            imported.score,
            index,
            level,
            switches && plan.targets.length > 0,
            switches,
          );
          const ms = Math.round(performance.now() - start);
          const file: File = exportScore(
            result.score,
            index,
            path.basename(song.file),
            name,
          );
          await writeFile(
            path.join(folder, `${name}.gp`),
            new Uint8Array(await file.arrayBuffer()),
          );
          results[name] = {
            status: "ok",
            ms,
            flaggedBars: result.difficultBars,
          };
        } catch (error) {
          results[name] = {
            status: "error",
            error: message(error),
            ms: Math.round(performance.now() - start),
            flaggedBars: [],
          };
        }
      }
      await writeFile(
        path.join(folder, "meta.json"),
        JSON.stringify({ levels: results }, null, 2),
      );
    }
  }
}

parentPort!.on("message", async (song: Song) => {
  let error: string | undefined;
  try {
    await runSong(song);
  } catch (caught) {
    error = message(caught);
  }
  parentPort!.postMessage({ id: song.id, error });
});

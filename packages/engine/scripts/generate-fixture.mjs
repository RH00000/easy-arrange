import { exporter, importer, Settings } from "@coderline/alphatab";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const name = process.argv[2] ?? "ornament-study";
if (name !== "ornament-study" && name !== "grace-study") {
  throw new Error("Choose ornament-study or grace-study.");
}
const fixture = new URL(`../fixtures/${name}.alphatex`, import.meta.url);
const outDir = new URL("../../../.generated/", import.meta.url);
const target = new URL(`${name}.gp`, outDir);
const settings = new Settings();
const score = importer.ScoreLoader.loadAlphaTex(
  await readFile(fixture, "utf8"),
  settings,
);
const bytes = new exporter.Gp7Exporter().export(score, settings);
await mkdir(outDir, { recursive: true });
await writeFile(target, bytes);
console.log(fileURLToPath(target));

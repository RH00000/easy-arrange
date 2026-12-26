/** Builds the passages for the rating page: node packages/eval/rating/pick.ts <old run> <new run> */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { CaseRecord } from "../score/cases.ts";
import { corpus, data, readManifest, reports } from "../src/paths.ts";
import type { Passage } from "./serve.ts";

const barCount = 4;

/** Song, track, level, and why it is worth hearing. */
const picks = [
  ["poko-mun-sivu", 5, "beginner", "barre chords become open chords"],
  ["simon-sound-of-silence", 1, "beginner", "new chord shapes"],
  ["pdmx-the-cure", 0, "beginner", "unsure: large gain, but notes are lost"],
  ["daftpunk-get-lucky", 0, "beginner", "unsure: is the groove still there"],
  ["bartolini-funky-blues-4", 0, "beginner", "unsure: the score fell"],
  ["gnr-sweet-child", 2, "beginner", "unsure: a famous riff made slower"],
  ["berry-johnny-b-goode-intro", 0, "beginner", "a famous lick made slower"],
  ["tull-aqualung-solo", 0, "intermediate", "a rock solo with bends"],
  ["johnson-cliffs-of-dover", 0, "intermediate", "unsure: many notes gone"],
  ["jones-sweet-georgia-brown", 0, "intermediate", "unsure: many notes gone"],
  ["albeniz-asturias", 1, "beginner", "unsure: score up, tune thinned"],
  ["bach-bwv999", 1, "beginner", "unsure: arpeggios thinned"],
  ["tarrega-recuerdos", 1, "intermediate", "tremolo reduced"],
  ["tarrega-lagrima", 1, "intermediate", "new fingering only"],
  ["egset12-01", 0, "beginner", "unsure: the score fell, but it may be easier"],
  ["villa-lobos-etude-08", 0, "beginner", "unsure: may sound hollow"],
  ["metallica-enter-sandman", 3, "beginner", "a well-known riff"],
  ["arctic-do-i-wanna-know", 2, "beginner", "a riff with large hand shifts"],
  ["soad-chop-suey", 0, "intermediate", "pull-offs dropped"],
  ["scallon-rain", 1, "intermediate", "unsure: fast part cut a lot"],
] as const;

const [oldRun, newRun] = process.argv.slice(2);
if (!newRun) throw new Error("Usage: pick.ts <old run> <new run>");

const songs = new Map(readManifest().map((song) => [song.id, song]));
const report: { cases: CaseRecord[] } = JSON.parse(
  readFileSync(path.join(reports, `${newRun}.json`), "utf8"),
);

const passages = picks.map(([song, track, level, why], i): Passage => {
  const info = songs.get(song);
  const scored = report.cases.find(
    (c) =>
      c.song === song &&
      c.track === track &&
      c.level === level &&
      c.variant === "default",
  );
  if (info?.split !== "dev" || !scored?.bars)
    throw new Error(`${song} track ${track} has no ${level} result.`);
  const output = (run: string) => {
    const file = path.join(
      "eval/runs",
      run,
      "default",
      song,
      String(track),
      `${level}.gp`,
    );
    if (!existsSync(path.join(data, file))) throw new Error(`No ${file}`);
    return file.replaceAll("\\", "/");
  };
  // How much each bar changed in difficulty and content.
  const change = new Map(
    scored.bars.map((bar) => [
      bar.bar,
      Math.abs(bar.original - bar.arranged) + (100 - (bar.faith ?? 100)) / 20,
    ]),
  );
  const totals = scored.bars.map(({ bar }) => ({
    bar,
    total: Array.from({ length: barCount }, (_, j) =>
      change.get(bar + j),
    ).reduce<number>((sum, value) => sum + (value ?? -1), 0),
  }));
  // The first clearly changed passage, since the start is what people know.
  const most = Math.max(...totals.map(({ total }) => total));
  const start = totals.find(({ total }) => total >= most * 0.6)!;
  return {
    id: `${song}-${track}-${level}`,
    title: info.title,
    style: scored.style,
    level,
    startBar: start.bar,
    barCount,
    originalFile: path
      .relative(data, path.join(corpus, info.file))
      .replaceAll("\\", "/"),
    originalTrack: track,
    oldFile: output(oldRun),
    newFile: output(newRun),
    // Ten each way, in an order that says nothing about which is which.
    a: (i * 7 + 3) % 20 < 10 ? "old" : "new",
    why,
  };
});

const folder = path.join(data, "human-check");
// Ratings belong to the passages they were made for.
if (existsSync(path.join(folder, "ratings.json")))
  throw new Error("Move ratings.json away before choosing new passages.");
mkdirSync(folder, { recursive: true });
writeFileSync(
  path.join(folder, "passages.json"),
  JSON.stringify(passages, null, 2),
);
for (const { id, startBar, why } of passages)
  console.log(`${id.padEnd(46)} bar ${String(startBar).padStart(3)}  ${why}`);

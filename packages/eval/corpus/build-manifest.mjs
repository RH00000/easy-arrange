// Turns picks.json into manifest.json: checks each file, drops duplicates, copies it into place.
// Usage: node packages/eval/corpus/build-manifest.mjs
import { exporter, importer, Settings } from "@coderline/alphatab";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import { format as prettier } from "prettier";
import {
  classify,
  features,
  inspectScore,
  inspectTrack,
  load,
} from "./inspect.mjs";

const here = new URL("./", import.meta.url);
const corpus = new URL("../../../.generated/corpus/", here);
const picks = JSON.parse(readFileSync(new URL("picks.json", here), "utf8"));
const manifestUrl = new URL("manifest.json", here);
const previous = existsSync(manifestUrl)
  ? new Map(
      JSON.parse(readFileSync(manifestUrl, "utf8")).map((e) => [e.id, e.split]),
    )
  : new Map();

const sha = (data) => createHash("sha256").update(data).digest("hex");
const plain = (s) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

/** Runs of eight attacks, relative to the first, to spot the same music twice. Chugging on one shape says nothing. */
function phrases(track) {
  const set = new Set();
  for (let i = 0; i + 8 <= track.seq.length; i++) {
    const attacks = track.seq.slice(i, i + 8);
    if (new Set(attacks).size < 4) continue;
    const run = attacks.map((s) => s.split(".").map(Number));
    set.add(run.map((c) => c.map((n) => n - run[0][0]).join(".")).join(" "));
  }
  return set;
}
function overlap(a, b) {
  if (Math.min(a.size, b.size) < 20) return 0;
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  let shared = 0;
  for (const p of small) if (big.has(p)) shared++;
  return shared / small.size;
}

/** The busiest guitar part of each style, at most three. */
function chooseTracks(all, pick) {
  const styled = all.map((t) => ({
    ...t,
    style: pick.styles?.[t.index] ?? classify(t),
  }));
  if (pick.tracks)
    return pick.tracks.map((i) => {
      const t = styled.find((s) => s.index === i);
      if (!t) throw new Error(`track ${i} is not a guitar part`);
      return t;
    });
  const usable = styled.filter(
    (t) => !t.badNotes && t.notes >= 30 && t.bars >= 8,
  );
  // Some exports set no instrument, so the guitar sound only decides when a file uses it.
  const guitars = usable.filter((t) => t.guitarProgram);
  const best = new Map();
  for (const t of guitars.length ? guitars : usable) {
    if (t.notes > (best.get(t.style)?.notes ?? 0)) best.set(t.style, t);
  }
  return [...best.values()]
    .sort((a, b) => b.notes - a.notes)
    .slice(0, 3)
    .sort((a, b) => a.index - b.index);
}

// The alphaTex studies become .gp files, so they load the same way as everything else.
mkdirSync(new URL("raw/synthetic/", corpus), { recursive: true });
for (const dir of [
  new URL("synthetic/", here),
  new URL("../../engine/fixtures/", here),
])
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".alphatex"))) {
    const settings = new Settings();
    const score = importer.ScoreLoader.loadAlphaTex(
      readFileSync(new URL(name, dir), "utf8"),
      settings,
    );
    const target = new URL(
      `raw/synthetic/${name.replace(".alphatex", ".gp")}`,
      corpus,
    );
    // Exports carry random ids, so an existing file is kept and its hash stays put.
    // Delete raw/synthetic/ after editing a study.
    if (!existsSync(target))
      writeFileSync(target, new exporter.Gp7Exporter().export(score, settings));
  }

const accepted = [];
const dropped = [];
for (const pick of picks) {
  const drop = (why) => dropped.push(`${pick.id}: ${why}`);
  const from = new URL(
    pick.from.split("/").map(encodeURIComponent).join("/"),
    corpus,
  );
  if (!existsSync(from)) {
    drop("file missing, download it from its source");
    continue;
  }
  const format = pick.from.split(".").pop().toLowerCase();
  const file = `${pick.kind}/${pick.id}.${format}`;
  const entry = {
    id: pick.id,
    title: pick.title,
    creator: pick.creator,
    kind: pick.kind,
    file,
    format,
    sha256: sha(readFileSync(from)),
    source: pick.source,
    license: pick.license,
    licenseStatus: pick.licenseStatus,
    retrieved: pick.retrieved,
  };
  if (accepted.some((a) => a.entry.id === pick.id))
    throw new Error(`Repeated id ${pick.id}`);
  if (accepted.some((a) => a.entry.sha256 === entry.sha256)) {
    drop("same bytes as another song");
    continue;
  }
  if (pick.expect === "reject") {
    Object.assign(entry, {
      tracks: [],
      genre: pick.genre,
      bars: 0,
      tempo: 0,
      features: [],
      expect: "reject",
    });
    accepted.push({ entry, from, group: "reject", sets: [] });
    continue;
  }
  try {
    if (statSync(from).size > 10 * 2 ** 20) throw new Error("over 10 MiB");
    const score = load(fileURLToPath(from));
    const facts = inspectScore(score);
    if (facts.bars > 1000) throw new Error("over 1000 bars");
    if (score.tracks.length > 64) throw new Error("over 64 tracks");
    const tracks = chooseTracks(
      score.tracks.map(inspectTrack).filter(Boolean),
      pick,
    );
    if (!tracks.length) throw new Error("no guitar part with enough music");
    const sets = tracks.map(phrases);
    const twin = accepted.find(
      (a) =>
        a.entry.kind === "real" &&
        pick.kind === "real" &&
        (plain(a.entry.title + a.entry.creator) ===
          plain(pick.title + pick.creator) ||
          a.sets.some((x) => sets.some((y) => overlap(x, y) > 0.5))),
    );
    if (twin) throw new Error(`same song as ${twin.entry.id}`);
    entry.tracks = tracks.map(
      ({ index, name, style, strings, tuning, capo }) => ({
        index,
        name,
        style,
        strings,
        tuning,
        capo,
      }),
    );
    Object.assign(entry, {
      genre: pick.genre,
      bars: facts.bars,
      tempo: facts.tempo,
      features: features(facts, tracks),
    });
    if (pick.publishedGrade) entry.publishedGrade = pick.publishedGrade;
    const main = tracks.reduce((a, b) => (b.notes > a.notes ? b : a));
    accepted.push({
      entry,
      from,
      sets,
      group: pick.publishedGrade
        ? `graded ${pick.publishedGrade.band}`
        : `${pick.kind} ${main.style}`,
    });
  } catch (error) {
    drop(error.message);
  }
}

// Every third or fourth song of a group is held out. Earlier assignments never change.
const groups = Map.groupBy(accepted, (a) => a.group);
for (const songs of groups.values()) {
  songs.sort((a, b) => (sha(a.entry.id) < sha(b.entry.id) ? -1 : 1));
  let held = songs.filter((s) => previous.get(s.entry.id) === "heldout").length;
  let known = songs.filter((s) => previous.has(s.entry.id)).length;
  for (const { entry } of songs) {
    entry.split = previous.get(entry.id);
    if (entry.split) continue;
    known++;
    entry.split = held < Math.round(known * 0.3) ? "heldout" : "dev";
    if (entry.split === "heldout") held++;
  }
}

for (const kind of ["real", "synthetic"]) {
  const dir = new URL(`${kind}/`, corpus);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
}
for (const { entry, from } of accepted)
  copyFileSync(from, new URL(entry.file, corpus));

const entries = accepted
  .map((a) => a.entry)
  .sort((a, b) => (a.id < b.id ? -1 : 1));
writeFileSync(
  manifestUrl,
  await prettier(JSON.stringify(entries), { parser: "json" }),
);

const count = (values) =>
  Object.fromEntries(
    [...Map.groupBy(values, (v) => v)].map(([k, v]) => [k, v.length]),
  );
const songs = entries.filter((e) => !e.expect);
console.log("songs", count(entries.map((e) => `${e.kind} ${e.split}`)));
for (const kind of ["real", "synthetic"]) {
  const of = songs.filter((e) => e.kind === kind);
  console.log(kind, "formats", count(of.map((e) => e.format)));
  console.log(
    kind,
    "tracks",
    count(of.flatMap((e) => e.tracks.map((t) => t.style))),
  );
  console.log(kind, "licenses", count(of.map((e) => e.licenseStatus)));
  console.log(kind, "features", count(of.flatMap((e) => e.features)));
}
console.log(
  "grades",
  count(
    songs
      .filter((e) => e.publishedGrade)
      .map((e) => `${e.publishedGrade.band} ${e.split}`),
  ),
);
console.log("genres", count(songs.map((e) => e.genre)));
console.log(`dropped ${dropped.length}`);
for (const line of dropped) console.log(" ", line);

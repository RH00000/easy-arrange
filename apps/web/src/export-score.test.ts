import { readFileSync } from "node:fs";
import { importer, model } from "@coderline/alphatab";
import { arrange, trackNotes, validateTiming } from "@easy-arrange/engine";
import { expect, it } from "vitest";
import { exportScore } from "./export-score";
import { importScore } from "./import-score";

it("keeps meter, repeat and tempo changes in the downloaded file", async () => {
  const original = importer.ScoreLoader.loadAlphaTex(
    readFileSync(
      new URL(
        "../../../packages/engine/fixtures/export-study.alphatex",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const { score } = arrange(original, 1, 1);
  const file = exportScore(score, 1, "export-study.gp", "Beginner");
  const { score: reopened } = await importScore(file);
  expect(reopened.tracks.map((track) => track.name)).toEqual([
    "Practice guitar",
  ]);
  validateTiming(
    Object.assign(new model.Score(), score, { tracks: [score.tracks[1]] }),
    reopened,
  );
  expect(
    reopened.masterBars.flatMap((bar) =>
      bar.tempoAutomations.map((tempo) => [
        bar.index,
        tempo.ratioPosition,
        tempo.value,
      ]),
    ),
  ).toEqual([
    [0, 0, 96],
    [1, 0, 120],
  ]);
});

it("reopens just the selected arrangement track with its bars, tempo and voices", async () => {
  const study = readFileSync(
    new URL(
      "../../../packages/engine/fixtures/timing-study.alphatex",
      import.meta.url,
    ),
    "utf8",
  );
  const original = importer.ScoreLoader.loadAlphaTex(
    study.replace("\\ts", String.raw`\track "Timing guitar" \ts`) +
      String.raw`\track "Selected guitar"
        :8 5.2{umordent} | 1.2.8{tu 3} 3.2.8{tu 3} 0.1.8{tu 3} 1.1.4 |
        0.1.4 3.2.4 | 1.2.2
        \voice
        r.8 | 3.5.2 | 3.5.4 -.5.4 | 3.5.2`,
  );
  const { score } = arrange(original, 1, 1);
  const expected = Object.assign(new model.Score(), score, {
    tracks: [score.tracks[1]],
  });
  const file = exportScore(score, 1, "source.gp", "Beginner");
  const { score: reopened } = await importScore(file);

  expect(file.name).toBe("Timing Study - Beginner.gp");
  expect(reopened.tracks.map((track) => [track.index, track.name])).toEqual([
    [0, "Selected guitar"],
  ]);
  validateTiming(expected, reopened);
  expect(reopened.tempo).toBe(expected.tempo);
  const notes = (track: model.Track) =>
    [...trackNotes(track)].map((note) => [
      note.realValue,
      note.beat.playbackStart,
      note.beat.playbackDuration,
      note.ornament,
      note.isTieDestination,
    ]);
  expect(notes(reopened.tracks[0])).toEqual(notes(score.tracks[1]));
  expect(score.tracks.map((track) => track.index)).toEqual([0, 1]);
  expect([...trackNotes(original.tracks[1])][0].ornament).not.toBe(
    model.NoteOrnament.None,
  );
  expect([...trackNotes(reopened.tracks[0])][0].ornament).toBe(
    model.NoteOrnament.None,
  );
});

it("uses the source filename for a missing title", () => {
  const score = importer.ScoreLoader.loadAlphaTex("0.1.1");
  expect(exportScore(score, 0, "source.gpx", "Intermediate").name).toBe(
    "source - Intermediate.gp",
  );
  expect(score.title).toBe("");
});

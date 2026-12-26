import { readFileSync } from "node:fs";
import { importer, midi, model, Settings } from "@coderline/alphatab";
import { arrange, trackNotes, validateTiming } from "@easy-arrange/engine";
import { expect, it } from "vitest";
import {
  exportScore,
  lostBendBars,
  tuxGuitarPickupMeter,
} from "./export-score";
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
  const { score } = arrange(original, 1, 1, false, false);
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
  const { score } = arrange(original, 1, 1, false, false);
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

it("keeps short bars after the first one short in the downloaded file", async () => {
  // MusicXML splits a bar in two where a repeat starts partway through it.
  const score = importer.ScoreLoader.loadAlphaTex(
    String.raw`\ts 2 4 \ac 0.1.8 | 0.1.4 1.1.4 | 3.1.4{d} |
      \ro \ac 0.2.8 | 1.2.4 3.2.4 | \rc 2 0.1.4 0.1.4 |
      \ts 6 8 \ac 0.1.8 1.1.8 3.1.8{tempo 60} | 0.1.4{d} 0.1.4{d}`,
  );
  const { score: reopened } = await importScore(
    exportScore(score, 0, "split.gp", "Beginner"),
  );
  const lengths = ({ masterBars }: model.Score) =>
    masterBars.map((bar) => bar.calculateDuration());
  expect(lengths(score).slice(3, 5)).toEqual([480, 1920]);
  expect(lengths(reopened)).toEqual(lengths(score));
  const tempos = ({ masterBars }: model.Score) =>
    masterBars.flatMap((bar) =>
      bar.tempoAutomations.map(({ value, ratioPosition }) => [
        bar.index,
        value,
        Math.round(ratioPosition * bar.calculateDuration(false)),
      ]),
    );
  expect(tempos(reopened)).toEqual(tempos(score));
  // The file can mark the first bar as a pickup, so its meter stays.
  expect(
    reopened.masterBars.map(
      (bar) => `${bar.timeSignatureNumerator}/${bar.timeSignatureDenominator}`,
    ),
  ).toEqual(["2/4", "2/4", "2/4", "1/8", "2/4", "2/4", "3/8", "6/8"]);
  expect(score.masterBars[3].isAnacrusis).toBe(true);
});

it("keeps Timing Study's playback in both GP7 downloads", async () => {
  const source = importer.ScoreLoader.loadAlphaTex(
    readFileSync(
      new URL(
        "../../../packages/engine/fixtures/timing-study.alphatex",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const { score } = arrange(source, 0, 1, false, false);
  const compatible = exportScore(
    score,
    0,
    "timing-study.gp",
    "Beginner",
    "tuxguitar",
  );
  const regular = exportScore(score, 0, "timing-study.gp", "Beginner");
  const { score: fromRegular } = await importScore(regular);
  const { score: fromCompatible } = await importScore(compatible);

  expect(regular.name).toBe("Timing Study - Beginner.gp");
  expect(compatible.name).toBe("Timing Study - Beginner - TuxGuitar.gp");
  validateTiming(score, fromRegular);
  expect(fromRegular.masterBars[0].calculateDuration(false)).toBe(1920);
  expect(fromCompatible.masterBars[0].calculateDuration(false)).toBe(480);
  expect(
    fromCompatible.masterBars.map((bar) => [
      bar.timeSignatureNumerator,
      bar.timeSignatureDenominator,
      bar.start,
      bar.calculateDuration(),
    ]),
  ).toEqual([
    [1, 8, 0, 480],
    [2, 4, 480, 1920],
    [2, 4, 2400, 1920],
    [2, 4, 4320, 1920],
  ]);

  function noteEvents(version: model.Score) {
    const file = new midi.MidiFile();
    const handler = new midi.AlphaSynthMidiFileHandler(file, true);
    new midi.MidiFileGenerator(version, new Settings(), handler).generate();
    return file.events.flatMap((event) =>
      event instanceof midi.NoteOnEvent || event instanceof midi.NoteOffEvent
        ? [[event.tick, event.noteKey, event.type]]
        : [],
    );
  }
  expect(noteEvents(fromRegular)).toEqual(noteEvents(score));
  expect(noteEvents(fromCompatible)).toEqual(noteEvents(score));
  expect(score.masterBars[0].timeSignatureDenominator).toBe(4);
});

it("offers a TuxGuitar meter only when the pickup fits a standard short bar", () => {
  const fullBar = importer.ScoreLoader.loadAlphaTex("0.1.1");
  const tupletPickup = importer.ScoreLoader.loadAlphaTex(
    String.raw`\ts (2 4) \ac :8 0.2{tu 3} | 0.2.2`,
  );
  expect(tupletPickup.masterBars[0].calculateDuration()).toBe(320);
  expect(tuxGuitarPickupMeter(fullBar, 0)).toBeNull();
  expect(tuxGuitarPickupMeter(tupletPickup, 0)).toBeNull();
});

it("lists exactly the bends and whammy bar moves the download drops", async () => {
  const score = importer.ScoreLoader.loadAlphaTex(
    String.raw`:2 7.3{be (custom 0 0 15 4 30 0 60 4)} 5.3 |
      7.3{be (custom 0 0 10 4 20 0 30 4 60 0)} 7.3{be (custom 0 0 10 4 20 0 30 4 60 0)} |
      7.3{tbe (custom 0 0 10 -4 20 0 30 -4 60 0)} 5.3`,
  );
  const effects = (track: model.Track) =>
    [...trackNotes(track)].map(
      (note) => note.hasBend || note.beat.hasWhammyBar,
    );
  const track = score.tracks[0];
  expect(effects(track)).toEqual([true, false, true, true, true, false]);
  expect(lostBendBars(track)).toEqual([1, 1, 2]);

  const { score: reopened } = await importScore(
    exportScore(score, 0, "bends.gp", "Beginner"),
  );
  expect(effects(reopened.tracks[0])).toEqual([
    true,
    false,
    false,
    false,
    false,
    false,
  ]);
  expect(lostBendBars(reopened.tracks[0])).toEqual([]);
});

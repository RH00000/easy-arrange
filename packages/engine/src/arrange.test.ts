import { readFileSync } from "node:fs";
import { exporter, importer, model, Settings } from "@coderline/alphatab";
import { describe, expect, it } from "vitest";
import { arrange, trackNotes, validateTiming } from "./index";

const settings = new Settings();
function study(name = "ornament-study") {
  return importer.ScoreLoader.loadAlphaTex(
    readFileSync(
      new URL(`../fixtures/${name}.alphatex`, import.meta.url),
      "utf8",
    ),
    settings,
  );
}

function ornaments(track: model.Track) {
  return [...trackNotes(track)].filter(
    (note) => note.ornament !== model.NoteOrnament.None,
  );
}

describe("ornament rule and timing validator", () => {
  it.each([1, 2] as const)(
    "removes the two ornaments at level %s without changing the source or pitches",
    (level) => {
      const original = study();
      const result = arrange(original, 0, level);
      expect(ornaments(original.tracks[0])).toHaveLength(2);
      expect(ornaments(result.score.tracks[0])).toHaveLength(0);
      expect(result.ornamentsRemoved).toBe(2);
      const positions = (track: model.Track) =>
        [...trackNotes(track)].map(({ string, fret }) => [string, fret]);
      expect(positions(result.score.tracks[0])).toEqual(
        positions(original.tracks[0]),
      );
      expect(() => validateTiming(original, result.score)).not.toThrow();
    },
  );

  it("returns the exact original object at level 3", () => {
    const original = study();
    expect(arrange(original, 0, 3)).toEqual({
      score: original,
      ornamentsRemoved: 0,
    });
    expect(arrange(original, 0, 3).score).toBe(original);
  });

  it("rejects a missing bar", () => {
    const original = study();
    const changed = study();
    changed.masterBars.pop();
    expect(() => validateTiming(original, changed)).toThrow(/bar count/);
  });

  it("rejects changes in bar timing even when total ticks are unchanged", () => {
    const original = study();
    const changed = study();
    changed.masterBars[0].timeSignatureNumerator = 3;
    changed.masterBars[1].timeSignatureNumerator = 5;
    expect(() => validateTiming(original, changed)).toThrow(/timing/);
  });

  it("rejects a shorter voice with the same master bars", () => {
    const original = study();
    const changed = study();
    changed.tracks[0].staves[0].bars[0].voices[0].beats[0].playbackDuration /= 2;
    expect(() => validateTiming(original, changed)).toThrow(/timing/);
  });

  it("imports the generated GP7 fixture with its ornaments intact", () => {
    const original = study();
    const bytes = new exporter.Gp7Exporter().export(original, settings);
    const imported = importer.ScoreLoader.loadScoreFromBytes(bytes, settings);
    expect(ornaments(imported.tracks[0])).toHaveLength(2);
    expect(() => validateTiming(original, imported)).not.toThrow();
    expect(arrange(imported, 0, 1).ornamentsRemoved).toBe(2);
  });
});

describe("Timing Study", () => {
  it.each([1, 2] as const)(
    "preserves pickup, tuplet, voice, tie and repeat timing at level %s",
    (level) => {
      const original = study("timing-study");
      const { score, ornamentsRemoved } = arrange(original, 0, level);
      expect(ornamentsRemoved).toBe(2);
      expect(ornaments(original.tracks[0])).toHaveLength(2);
      expect(ornaments(score.tracks[0])).toHaveLength(0);
      expect(() => validateTiming(original, score)).not.toThrow();

      for (const version of [original, score]) {
        expect(
          version.masterBars.map((bar) => [bar.start, bar.calculateDuration()]),
        ).toEqual([
          [0, 480],
          [480, 1920],
          [2400, 1920],
          [4320, 1920],
        ]);
        expect(version.masterBars.map((bar) => bar.isAnacrusis)).toEqual([
          true,
          false,
          false,
          false,
        ]);
        expect(
          version.masterBars.map((bar) => [
            bar.isRepeatStart,
            bar.repeatCount,
            bar.alternateEndings,
          ]),
        ).toEqual([
          [false, 0, 0],
          [true, 0, 0],
          [false, 2, 1],
          [false, 0, 2],
        ]);

        const bars = version.tracks[0].staves[0].bars;
        const voiceTiming = (
          start: "displayStart" | "playbackStart",
          duration: "displayDuration" | "playbackDuration",
        ) =>
          bars.map((bar) =>
            bar.voices.map((voice) =>
              voice.beats.map((beat) => [beat[start], beat[duration]]),
            ),
          );
        const expectedTiming = [
          [[[0, 480]], [[0, 480]]],
          [
            [
              [0, 320],
              [320, 320],
              [640, 320],
              [960, 960],
            ],
            [[0, 1920]],
          ],
          [
            [
              [0, 960],
              [960, 960],
            ],
            [
              [0, 960],
              [960, 960],
            ],
          ],
          [[[0, 1920]], [[0, 1920]]],
        ];
        expect(voiceTiming("displayStart", "displayDuration")).toEqual(
          expectedTiming,
        );
        expect(voiceTiming("playbackStart", "playbackDuration")).toEqual(
          expectedTiming,
        );
        expect(
          bars[1].voices[0].beats
            .slice(0, 3)
            .map((beat) => [beat.tupletNumerator, beat.tupletDenominator]),
        ).toEqual([
          [3, 2],
          [3, 2],
          [3, 2],
        ]);
        expect(bars[2].voices[1].beats[1].notes[0].tieOrigin).toBe(
          bars[2].voices[1].beats[0].notes[0],
        );
      }
    },
  );

  it.each(["displayDuration", "playbackDuration"] as const)(
    "rejects %s changes that cancel across voices in the same bar",
    (duration) => {
      const original = study("timing-study");
      const changed = study("timing-study");
      const [melody, bass] = changed.tracks[0].staves[0].bars[1].voices;
      melody.beats[0][duration] -= 160;
      bass.beats[0][duration] += 160;
      expect(() => validateTiming(original, changed)).toThrow(/voice timing/);
    },
  );
});

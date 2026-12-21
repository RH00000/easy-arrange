import { importer, model } from "@coderline/alphatab";
import { expect, it } from "vitest";
import { separatedAttackBars } from "./picking-advice";

it("flags coincident attacks on separated strings across voices", () => {
  const score = importer.ScoreLoader.loadAlphaTex(String.raw`
    :1 0.1 | 0.1 | 0.1
    \voice
    :1 0.6 | 0.2 | r`);
  expect(separatedAttackBars(score.tracks[0])).toEqual([0]);
});

it("ignores tied continuations and explicitly brushed attacks", () => {
  const score = importer.ScoreLoader.loadAlphaTex(
    ":1 (0.1 0.6) | (-.1 -.6) | (0.1 0.6)",
  );
  const track = score.tracks[0];
  track.staves[0].bars[2].voices[0].beats[0].brushType =
    model.BrushType.BrushDown;
  expect(separatedAttackBars(track)).toEqual([0]);
});

it("keeps separated-string observations specific to the selected track", () => {
  const score = importer.ScoreLoader.loadAlphaTex(String.raw`
    \track "Lead" :1 0.1
    \track "Bass and melody" :1 (0.1 0.6)`);
  expect(separatedAttackBars(score.tracks[0])).toEqual([]);
  expect(separatedAttackBars(score.tracks[1])).toEqual([0]);
});

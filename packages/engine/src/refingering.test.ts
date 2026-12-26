import { importer, type model } from "@coderline/alphatab";
import { expect, it } from "vitest";
import { arrange, trackNotes } from "./index";

function refinger(tex: string, level: 1 | 2 = 1) {
  const original = importer.ScoreLoader.loadAlphaTex(tex);
  const { score } = arrange(original, 0, level, false, false);
  const pitches = (from: model.Score) =>
    [...trackNotes(from.tracks[0])].map((note) => note.realValue);
  expect(pitches(score)).toEqual(pitches(original));
  const notes = [...trackNotes(score.tracks[0])];
  return {
    notes,
    tab: score.tracks[0].staves[0].bars.map((bar) =>
      bar.voices
        .flatMap((voice) => voice.beats)
        .map((beat) =>
          beat.notes.map((note) => `${note.fret}.${7 - note.string}`).join("+"),
        )
        .join(" "),
    ),
  };
}

it("keeps the hand in place over a bar line when there is no time to move", () => {
  const run = (rest: string) =>
    refinger(
      `\\tempo 160 :16 ${"15.1 12.1 15.2 12.2 ".repeat(4)}| ${rest} 3.1 5.1 3.1 5.1 x.6`,
      2,
    ).tab.at(-1);
  expect(run(":16")).toBe("12.3 14.3 12.3 14.3 0.6");
  expect(run(":1 r | :1 r | :16")).toBe("3.1 5.1 3.1 5.1 0.6");
});

it("moves both ends of a hammer-on to the same string", () => {
  const { notes } = refinger(":4 12.3{h} 14.3 12.3{sl} 14.3");
  expect(notes[0].fret).toBeLessThan(6);
  expect(notes[0].hammerPullDestination).toBe(notes[1]);
  expect(notes[2].slideTarget).toBe(notes[3]);
  expect(notes[1].string).toBe(notes[0].string);
  expect(notes[3].string).toBe(notes[2].string);
});

it("lowers a ringing pattern and keeps every note ringing as long", () => {
  const { tab } = refinger(
    ":8 7.6{lr} 5.4{lr} 7.3{lr} 5.4{lr} 7.3{lr} 5.4{lr} 7.3{lr} 5.4{lr}",
  );
  expect(tab).toEqual(["2.5 0.3 3.2 0.3 3.2 0.3 3.2 0.3"]);
});

it("counts a note written in two voices once", () => {
  const { tab } = refinger(
    String.raw`\ts (2 4) :2 (0.5 3.4 4.3 3.2) | r
\voice
:2 3.2 | r`,
    2,
  );
  expect(tab[0]).toBe("0.5+3.4+4.3+3.2 3.2");
});

it("moves a power chord to lower frets as one shape", () => {
  const { tab } = refinger(":2 (7.6 9.5 9.4) x.6");
  expect(tab).toEqual(["2.5+4.4+4.3 0.6"]);
});

it("keeps a comfortable fingering as written", () => {
  const tune = "1.2 3.2 0.1 1.1 3.1 1.1 0.1 3.2";
  expect(refinger(`:8 ${tune}`).tab).toEqual([tune]);
});

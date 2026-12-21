import { importer, midi, Settings } from "@coderline/alphatab";
import { expect, it } from "vitest";
import { applyGuitarTone } from "./guitar-tone";

it("changes every instrument of the selected track in playback only", () => {
  const score = importer.ScoreLoader.loadAlphaTex(
    `\\track "Lead" \\instrument 25
      0.1 0.1 {instrument 27} 0.1 0.1
     \\track "Rhythm" \\instrument 26
      0.1 0.1 0.1 0.1`,
  );
  score.tracks[0].playbackInfo.bank = 2;
  const generate = () => {
    const file = new midi.MidiFile();
    new midi.MidiFileGenerator(
      score,
      new Settings(),
      new midi.AlphaSynthMidiFileHandler(file),
    ).generate();
    return file;
  };
  const programs = (file: midi.MidiFile, track: number) => [
    ...new Set(
      file.events.flatMap((event) =>
        event instanceof midi.ProgramChangeEvent && event.track === track
          ? [event.program]
          : [],
      ),
    ),
  ];
  const banks = (file: midi.MidiFile) =>
    file.events.flatMap((event) =>
      event instanceof midi.ControlChangeEvent &&
      event.track === 0 &&
      (event.controller === midi.ControllerType.BankSelectCoarse ||
        event.controller === midi.ControllerType.BankSelectFine)
        ? [event.value]
        : [],
    );

  const written = generate();
  applyGuitarTone(written, 0, "written");
  expect(programs(written, 0)).toEqual([25, 27]);
  expect(Math.max(...banks(written))).toBe(2);

  const distorted = generate();
  applyGuitarTone(distorted, 0, "distortion");
  expect(programs(distorted, 0)).toEqual([30]);
  expect(Math.max(...banks(distorted))).toBe(0);
  expect(programs(distorted, 1)).toEqual([26]);
  expect(score.tracks[0].playbackInfo.program).toBe(25);
});

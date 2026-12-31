import { importer, midi, Settings } from "@coderline/alphatab";
import { expect, it } from "vitest";
import { addClicks, clickChannel } from "./metronome";

it("accents beat 1 on a channel of its own, and not a pickup", () => {
  const score = importer.ScoreLoader.loadAlphaTex(
    `\\track "Lead" \\ts 3 4 \\ac 0.1.4 | 0.1.4 0.1 0.1 | \\ts 6 8 0.1.8 0.1 0.1 0.1 0.1 0.1
     \\track "Rhythm" 0.1.4 | 0.1.4 0.1 0.1 | 0.1.8 0.1 0.1 0.1 0.1 0.1`,
  );
  const file = new midi.MidiFile();
  new midi.MidiFileGenerator(
    score,
    new Settings(),
    new midi.AlphaSynthMidiFileHandler(file),
  ).generate();
  const used = file.events.flatMap((event) =>
    event instanceof midi.NoteOnEvent ? [event.channel] : [],
  );
  const channel = clickChannel(score);
  expect(used).not.toContain(channel);

  addClicks(file, channel);
  const notes = file.events.flatMap((event) =>
    event instanceof midi.NoteOnEvent && event.channel === channel
      ? [[event.tick, event.noteKey === 72 ? "accent" : "beat"]]
      : [],
  );
  expect(notes).toEqual([
    [0, "beat"],
    [960, "accent"],
    [1920, "beat"],
    [2880, "beat"],
    [3840, "accent"],
    [4320, "beat"],
    [4800, "beat"],
    [5280, "beat"],
    [5760, "beat"],
    [6240, "beat"],
  ]);
});

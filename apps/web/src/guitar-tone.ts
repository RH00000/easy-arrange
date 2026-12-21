import { midi } from "@coderline/alphatab";

// General MIDI programs, counted from zero.
const programs = {
  acoustic: 25,
  nylon: 24,
  clean: 27,
  overdrive: 29,
  distortion: 30,
};

export type GuitarTone = "written" | keyof typeof programs;

export const guitarTones: Record<GuitarTone, string> = {
  written: "As written",
  acoustic: "Acoustic",
  nylon: "Nylon",
  clean: "Clean electric",
  overdrive: "Overdrive",
  distortion: "Distortion",
};

/** Changes how one track sounds in the generated playback. The score keeps its instrument. */
export function applyGuitarTone(
  file: midi.MidiFile,
  trackIndex: number,
  tone: GuitarTone,
) {
  if (tone === "written") return;
  for (const event of file.events) {
    if (event.track !== trackIndex) continue;
    if (event instanceof midi.ProgramChangeEvent)
      event.program = programs[tone];
    // These guitars are in the soundfont's first bank.
    else if (
      event instanceof midi.ControlChangeEvent &&
      (event.controller === midi.ControllerType.BankSelectCoarse ||
        event.controller === midi.ControllerType.BankSelectFine)
    )
      event.value = 0;
  }
}

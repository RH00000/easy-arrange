import { midi, type model } from "@coderline/alphatab";

const sampleRate = 44100;
const clickSeconds = 0.04;
// A bank of its own keeps the clicks apart from the guitar soundfont.
const bank = 100;
// MIDI keys that only pick a click. The accent marks beat 1.
const accent = { key: 72, hertz: 2000 };
const beat = { key: 60, hertz: 1000 };
const clicks = [accent, beat];

/** A channel no track plays on, past the drums on 9. */
export function clickChannel(score: model.Score): number {
  return (
    1 +
    Math.max(
      9,
      ...score.tracks.flatMap(({ playbackInfo }) => [
        playbackInfo.primaryChannel,
        playbackInfo.secondaryChannel,
      ]),
    )
  );
}

/** Adds a click at each written beat, so the synthesizer keeps it in time at any speed. alphaTab's own metronome has no accent. */
export function addClicks(file: midi.MidiFile, channel: number) {
  // Playback files have one track. MidiFile.addEvent searches it for every event, which takes seconds on long scores.
  const { events } = file.tracks[0];
  const written = events.splice(0);
  events.push(
    new midi.ControlChangeEvent(
      0,
      0,
      channel,
      midi.ControllerType.BankSelectCoarse,
      bank,
    ),
    new midi.ProgramChangeEvent(0, 0, channel, 0),
  );
  for (const event of written) {
    events.push(event);
    if (event instanceof midi.AlphaTabMetronomeEvent)
      events.push(
        new midi.NoteOnEvent(
          0,
          event.tick,
          channel,
          (event.metronomeNumerator === 0 ? accent : beat).key,
          127,
        ),
      );
  }
}

/** One bar of clicks to play before the score starts `offset` ticks into a bar. */
export function countInFile(
  { timeSignatureNumerator, timeSignatureDenominator }: model.MasterBar,
  offset: number,
  tempo: number,
  channel: number,
): midi.MidiFile {
  const file = new midi.MidiFile();
  const ticks = (file.division * 4) / timeSignatureDenominator;
  const click = (tick: number, count: number) =>
    file.addEvent(new midi.AlphaTabMetronomeEvent(0, tick, count, ticks, 0));
  file.addEvent(new midi.TempoChangeEvent(0, 60_000_000 / tempo));
  for (let i = 0; i < timeSignatureNumerator; i++) click(i * ticks, i);
  let end = timeSignatureNumerator * ticks;
  // Between beats, click the current beat and wait out its start, so the pulse stays even.
  // Playback positions are rounded, so a few ticks still count as on the beat.
  const late = offset % ticks;
  if (late > 10) {
    click(end, Math.floor(offset / ticks));
    end += late;
  }
  file.addEvent(new midi.EndOfTrackEvent(0, end));
  addClicks(file, channel);
  return file;
}

const words = (...values: number[]) =>
  new Uint8Array(Uint16Array.from(values).buffer);

function chunk(id: string, ...parts: Uint8Array[]): Uint8Array {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  return Uint8Array.from([
    ...new TextEncoder().encode(id),
    ...words(size & 0xffff, size >> 16),
    ...parts.flatMap((part) => [...part]),
  ]);
}

/** A SoundFont 2 file with the two clicks: short sine beeps that fade out evenly. */
export function clickSoundFont(): Uint8Array {
  const length = sampleRate * clickSeconds;
  const samples = clicks.flatMap(({ hertz }) =>
    Array.from(
      { length },
      (_, i) =>
        32767 *
        Math.sin((2 * Math.PI * hertz * i) / sampleRate) *
        (1 - i / length),
    ),
  );
  const name = Array<number>(10).fill(0);
  const text = new TextEncoder();
  // Each table ends with a closing record, as the format requires.
  return chunk(
    "RIFF",
    text.encode("sfbk"),
    chunk(
      "LIST",
      text.encode("sdta"),
      chunk("smpl", new Uint8Array(Int16Array.from(samples).buffer)),
    ),
    chunk(
      "LIST",
      text.encode("pdta"),
      chunk(
        "phdr",
        words(...name, 0, bank, 0, 0, 0, 0, 0, 0, 0),
        words(...name, 0, 0, 1, 0, 0, 0, 0, 0, 0),
      ),
      chunk("pbag", words(0, 0, 1, 0)),
      chunk("pgen", words(41, 0, 0, 0)), // instrument 0
      chunk("inst", words(...name, 0), words(...name, clicks.length)),
      chunk("ibag", words(0, 0, 2, 0, 4, 0)),
      chunk(
        "igen",
        // Key range, then sample.
        ...clicks.map(({ key }, i) => words(43, key | (key << 8), 53, i)),
        words(0, 0),
      ),
      chunk(
        "shdr",
        ...clicks.map(({ key }, i) =>
          words(
            ...name,
            ...[i * length, 0, (i + 1) * length, 0], // start, end
            ...[0, 0, 0, 0], // no loop
            ...[sampleRate, 0, key, 0, 1], // plays unshifted at its key, mono
          ),
        ),
        words(...Array<number>(23).fill(0)),
      ),
    ),
  );
}

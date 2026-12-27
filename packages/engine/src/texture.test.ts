import { importer, model, Settings } from "@coderline/alphatab";
import { describe, expect, it } from "vitest";
import { arrange, trackNotes, validateTiming } from "./index";

/** Arranges a part and returns the pitches struck at each onset of each bar, low to high. */
function reduce(tex: string, level: 1 | 2 = 1, thinFast = true) {
  const original = importer.ScoreLoader.loadAlphaTex(tex);
  const { score, chordNotesRemoved } = arrange(
    original,
    0,
    level,
    thinFast,
    false,
  );
  validateTiming(original, score);
  const read = (from: typeof score) => {
    const bars: number[][][] = [];
    const onsets = new Map<number, number[]>();
    for (const { beat, realValue, isTieDestination } of trackNotes(
      from.tracks[0],
    )) {
      if (isTieDestination) continue;
      const start = beat.absolutePlaybackStart;
      if (!onsets.has(start)) {
        onsets.set(start, []);
        (bars[beat.voice.bar.index] ??= []).push(onsets.get(start)!);
      }
      onsets.get(start)!.push(realValue);
    }
    for (const pitches of onsets.values()) pitches.sort((a, b) => a - b);
    return bars;
  };
  return {
    before: read(original),
    after: read(score),
    removed: chordNotesRemoved,
  };
}

describe("reducing fingerstyle texture", () => {
  // A major: bass A, then A, C# and A above it.
  const plucked = String.raw`\tempo 80 :4 (0.5 7.4 6.3 5.1) 5.2 7.4 5.2`;

  it("drops the doubled note and keeps the third, tune and bass", () => {
    const { after, removed } = reduce(plucked);
    expect(after[0]).toEqual([[45, 61, 69], [64], [57], [64]]);
    expect(removed).toBe(1);
  });

  it("leaves what the level can already play", () => {
    expect(reduce(plucked, 2).removed).toBe(0);
    const easy = reduce(String.raw`\tempo 80 :4 (0.5 2.3 0.1) 1.2 2.3 1.2`);
    expect(easy.after).toEqual(easy.before);
  });

  it("only runs with the thinning switch", () => {
    const { before, after } = reduce(plucked, 1, false);
    expect(after).toEqual(before);
  });

  it("leaves arpeggios and strummed chords alone", () => {
    for (const tex of [
      String.raw`\tempo 60 :8 0.5 2.4 2.3 1.2 0.1 1.2 2.3 2.4`,
      String.raw`\tempo 80 :4 (0.5 2.4 2.3 1.2 0.1)*4`,
    ]) {
      const { before, after } = reduce(tex);
      expect(after).toEqual(before);
    }
  });

  it("keeps an easy chord that has a bar to itself", () => {
    const { after } = reduce(`${plucked} | :1 (0.5 2.4 2.3 1.2 0.1)`);
    expect(after[1][0]).toHaveLength(5);
  });

  it("keeps the tune and bass of every onset, and treats equal bars alike", () => {
    const bar =
      ":8 (3.5 0.3 1.2 0.1) 1.2 (0.5 2.3 3.2 5.1) 3.2 (3.6 3.4 0.2 3.1) 0.2 (1.6 2.3 1.2 1.1) 3.2";
    const { before, after, removed } = reduce(
      String.raw`\tempo 80 ${bar} | ${bar}`,
    );
    const ends = (bars: number[][][]) =>
      bars.map((onsets) => onsets.map((p) => [p[0], p.at(-1)]));
    expect(removed).toBeGreaterThanOrEqual(8);
    expect(ends(after)).toEqual(ends(before));
    expect(after[1]).toEqual(after[0]);
  });

  it("counts a muted string as strummed", () => {
    const { before, after } = reduce(
      String.raw`\tempo 100 :8 (3.6 x.5 0.4 0.3 3.2 3.1) 3.1 (3.6 x.5 0.4 0.3 3.2 3.1) 3.2 (2.6 x.5 0.4 2.3 3.2 2.1) 2.1 (2.6 x.5 0.4 2.3 3.2 2.1) 3.2`,
    );
    expect(after).toEqual(before);
  });

  it("keeps a root that only an inner voice plays", () => {
    // C over G, then D over A, too quick to fret every note with ease.
    const { after } = reduce(
      String.raw`\tempo 170 :8 (3.6 5.3 5.2) 5.2 (5.6 7.3 7.2) 7.2 (3.6 5.3 5.2) 5.2 (5.6 7.3 7.2) 7.2`,
    );
    const chords = after[0].filter(({ length }) => length > 1);
    expect(chords.map((pitches) => pitches[1])).toEqual([60, 62, 60, 62]);
  });

  it("keeps the bass and third of a chord it cut down", () => {
    // The bends can't be played together, so later rules also look for notes to drop.
    const { after } = reduce(
      String.raw`\tempo 80 :4 (2.6 4.5 4.4 3.3 7.1) 7.1 5.1 3.1 | :1 (1.6{b (0 4)} 12.1{b (0 4)})`,
    );
    expect(after[0][0]).toEqual([42, 58, 71]);
  });

  it("treats the second beat of 6/8 as a beat", () => {
    const { after } = reduce(
      String.raw`\ts 6 8 \tempo 150 :8 (3.6 5.2) 5.2 (3.6 5.1) (3.6 5.3 5.2) 5.2 7.2`,
    );
    expect(after[0][3]).toEqual([43, 60, 64]);
  });

  it("drops one of two notes written on one string", () => {
    const { before, after } = reduce(
      String.raw`\tempo 80 \voice :2 (0.6 2.4 2.1) (0.5 2.1) \voice :2 0.4 r`,
      2,
    );
    expect(before[0][0]).toEqual([40, 50, 52, 66]);
    expect(after[0][0]).toEqual([40, 50, 66]);
  });
});

it("doesn't search a chord no guitar could play", () => {
  const original = importer.ScoreLoader.loadAlphaTex(
    String.raw`\tempo 80 :4 (0.5 7.4 6.3 5.1) 5.2 7.4 5.2`,
  );
  const [beat] = original.tracks[0].staves[0].bars[0].voices[0].beats;
  // A broken or hostile file can stack any number of notes on one string.
  for (let fret = 1; fret <= 22; fret++) {
    const note = new model.Note();
    note.string = 3;
    note.fret = fret;
    beat.addNote(note);
  }
  original.finish(new Settings());
  const started = performance.now();
  arrange(original, 0, 1, true, false);
  expect(performance.now() - started).toBeLessThan(1000);
});

import { importer } from "@coderline/alphatab";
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
});

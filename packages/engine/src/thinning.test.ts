import { importer, model } from "@coderline/alphatab";
import { describe, expect, it } from "vitest";
import { arrange, trackNotes, validateTiming } from "./index";

/** Thins a tune and returns its attacks as [bar, tick, pitch]. */
function thin(tex: string, level: 1 | 2 = 1, fixedLength = false) {
  const original = importer.ScoreLoader.loadAlphaTex(tex);
  if (fixedLength)
    for (const { beat } of trackNotes(original.tracks[0]))
      beat.overrideDisplayDuration = beat.displayDuration;
  const { score, fastNotesRemoved } = arrange(original, 0, level, true, false);
  validateTiming(original, score);
  const attacks = [...trackNotes(score.tracks[0])]
    .filter((note) => !note.isTieDestination)
    .map(({ beat, realValue }) => [
      beat.voice.bar.index,
      Math.round(beat.displayStart),
      realValue,
    ])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { score, attacks, removed: fastNotesRemoved };
}

const inBar = (attacks: number[][], bar: number) =>
  attacks.filter(([index]) => index === bar).map(([, ...rest]) => rest);

describe("thinning fast notes", () => {
  const scale = ":8 0.1 1.1 3.1 5.1 7.1 5.1 3.1 1.1";

  it("goes by the tempo, not the note value", () => {
    expect(thin(String.raw`\tempo 60 ${scale}`).removed).toBe(0);
    expect(
      thin(
        String.raw`\tempo 40 :16 0.1 1.1 3.1 5.1 7.1 5.1 3.1 1.1 0.1 1.1 3.1 5.1 7.1 5.1 3.1 1.1`,
      ).removed,
    ).toBe(0);
    const fast = thin(String.raw`\tempo 150 ${scale}`);
    // 1.6 seconds at 3 notes a second.
    expect(fast.attacks.length).toBeLessThanOrEqual(4);
    expect(fast.attacks.every(([, tick]) => tick % 960 === 0)).toBe(true);
    expect(thin(String.raw`\tempo 100 ${scale}`, 2).removed).toBe(0);
  });

  it("follows a tempo change", () => {
    const { attacks } = thin(
      String.raw`\tempo 60 ${scale} | \tempo 150 ${scale}`,
    );
    expect(inBar(attacks, 0)).toHaveLength(8);
    expect(inBar(attacks, 1).length).toBeLessThanOrEqual(4);
  });

  it("keeps repeated strums that a tune at the same speed would lose", () => {
    const strums = ":8 (0.1 1.2 0.3)*8";
    expect(thin(String.raw`\tempo 130 ${strums}`).removed).toBe(0);
    expect(thin(String.raw`\tempo 130 ${scale}`).removed).toBeGreaterThan(0);
  });

  it("thins a repeated figure the same way each time", () => {
    const figure = ":16 0.6 2.4 0.3 2.4 1.2 2.4 0.3 2.4";
    const { attacks, removed } = thin(
      String.raw`\tempo 120 ${figure} ${figure} | ${figure} ${figure}`,
    );
    expect(removed).toBeGreaterThan(0);
    expect(inBar(attacks, 1)).toEqual(inBar(attacks, 0));
    const half = (from: number) =>
      inBar(attacks, 0)
        .filter(([tick]) => tick >= from && tick < from + 1920)
        .map(([tick, pitch]) => [tick - from, pitch]);
    expect(half(1920)).toEqual(half(0));
  });

  it("keeps the peak of an arpeggio over its inner notes", () => {
    const { attacks } = thin(
      String.raw`\ts 3 4 \tempo 95 :4 0.4 :16 7.3 6.2 5.1 6.2 7.3 6.2 7.3 7.4`,
    );
    expect(attacks.map(([, , pitch]) => pitch)).toContain(69);
  });

  it("keeps both the tune and the bass of a tremolo", () => {
    const beat = "r.32 5.1.32 5.1.32 5.1.32 r.32 5.1.32 5.1.32 5.1.32";
    const { attacks } = thin(String.raw`\ts 2 4 \tempo 80
      ${beat} ${beat} | r.2
      \voice :8 0.5 2.4 2.3 2.4 | r.2`);
    const pitches = inBar(attacks, 0).map(([, pitch]) => pitch);
    expect(pitches).toContain(69);
    expect(pitches).toContain(45);
    // 1.5 seconds at 4 notes a second.
    expect(pitches.length).toBeLessThanOrEqual(6);
  });

  it("keeps a short pickup whole when each note has room", () => {
    const { removed } = thin(
      String.raw`\tempo 76 \ac :8 4.3 :16 3.2 5.2 | \ts 4 4 r.1`,
    );
    expect(removed).toBe(0);
  });

  it("turns an even run into an even rhythm that keeps the tune", () => {
    // The tune is on the eighths, over a pedal.
    const { attacks } = thin(
      String.raw`\ts 3 4 \tempo 120 :16 2.5 0.2 4.5 0.2 0.4 0.2 2.5 0.2 4.5 0.2 0.4 0.2`,
    );
    const ticks = attacks.map(([, tick]) => tick);
    const gaps = ticks.map((tick, i) => (ticks[i + 1] ?? 2880) - tick);
    expect(ticks[0]).toBe(0);
    expect(new Set(gaps).size).toBe(1);
    expect(attacks.map(([, , pitch]) => pitch)).not.toContain(59);
  });

  it("brings back every attack that fits without a limp", () => {
    // Only the sixteenths on beat 1 are too fast.
    const { attacks } = thin(
      String.raw`\tempo 80 :16 0.1 1.1 3.1 5.1 :4 7.1 5.1 3.1`,
    );
    expect(attacks.map(([, tick]) => tick)).toEqual([0, 480, 960, 1920, 2880]);
  });

  it("keeps a peak that stands alone between the counts", () => {
    const { attacks } = thin(
      String.raw`\tempo 115 :16 0.1 0.1 0.1 0.1 0.1 0.1 0.1 0.1 0.1 0.1 0.1 5.1 r.4`,
    );
    expect(attacks.map(([, , pitch]) => pitch)).toContain(69);
  });

  it("keeps the tune and the bass of a tremolo on every beat", () => {
    const beat = "r.32 5.1.32 5.1.32 5.1.32 r.32 5.1.32 5.1.32 5.1.32";
    const { attacks } = thin(String.raw`\ts 3 4 \tempo 80
      ${beat} ${beat} ${beat}
      \voice :8 0.5 2.4 2.3 2.4 2.3 2.4`);
    for (const beat of [0, 1, 2]) {
      const pitches = attacks
        .filter(([, tick]) => Math.floor(tick / 960) === beat)
        .map(([, , pitch]) => pitch);
      expect(pitches).toContain(69);
      expect(pitches.length).toBeGreaterThan(1);
    }
  });

  it("ignores a written tempo of 0", () => {
    const original = importer.ScoreLoader.loadAlphaTex(
      String.raw`\tempo 150 ${scale} | ${scale}`,
    );
    const [change] = original.masterBars[0].tempoAutomations;
    const stop = new model.Automation();
    stop.type = change.type;
    stop.ratioPosition = 0.5;
    original.masterBars[0].tempoAutomations.push(stop);
    const { fastNotesRemoved } = arrange(original, 0, 1, true, false);
    expect(fastNotesRemoved).toBeGreaterThan(4);
  });

  it.each([
    [
      1,
      220,
      "0.5 2.4 2.4 1.2 5.1 0.2 2.4 0.5 0.1 2.3 2.4 0.5 3.1 0.1 0.1 2.4",
      45,
    ],
    [
      2,
      160,
      "0.1 5.1 0.5 3.5 2.3 0.1 2.3 5.1 3.5 0.2 3.1 1.2 1.2 5.1 2.4 0.2",
      64,
    ],
  ] as const)(
    "never drops a pitched note on beat 1 at level %i",
    (level, tempo, notes, pitch) => {
      const { attacks, removed } = thin(
        String.raw`\tempo ${tempo} :16 ${notes}`,
        level,
      );
      expect(removed).toBeGreaterThan(0);
      expect(attacks[0]).toEqual([0, 0, pitch]);
    },
  );

  it("holds a note that two voices write at once", () => {
    const { score, removed } = thin(String.raw`\tempo 115
      :16 0.5 2.3 1.2 2.3 3.5 2.3 0.1 2.3 0.5 2.3 1.2 2.3 3.5 2.3 0.1 2.3 | r.1
      \voice :4 0.5 3.5 0.5 3.5 | r.1`);
    expect(removed).toBe(8);
    const [voice] = score.tracks[0].staves[0].bars[0].voices;
    expect(voice.beats.map(({ displayDuration }) => displayDuration)).toEqual(
      Array(8).fill(480),
    );
    expect(voice.beats.some(({ isRest }) => isRest)).toBe(false);
  });

  it.each([
    // 3.8 notes a second.
    [115, "0.5 2.3 3.5 2.3 3.4 2.3 2.4 2.3"],
    [150, "0.5 1.2 3.5 0.1 2.5 3.2 0.4 1.2"],
    [150, "r 0.1 4.1 5.1 7.1 5.1 4.1 3.1"],
  ])("keeps steady eighths steady at %i bpm", (tempo, notes) => {
    const { attacks } = thin(String.raw`\tempo ${tempo} :8 ${notes}`);
    const ticks = attacks.map(([, tick]) => tick);
    const gaps = ticks.slice(1).map((tick, i) => tick - ticks[i]);
    expect(new Set(gaps).size).toBe(1);
  });

  it("keeps a triplet whole or only its beat", () => {
    for (const tempo of [90, 120, 150]) {
      const { attacks } = thin(
        String.raw`\ts 3 4 \tempo ${tempo} :16 {tu 3} 0.5 7.2 8.1 2.5 7.2 8.1 3.5 7.2 8.1 0.5 7.2 8.1 2.5 7.2 8.1 3.5 7.2 8.1`,
      );
      for (const beat of [0, 1, 2]) {
        const parts = attacks.filter(
          ([, tick]) => Math.floor(tick / 960) === beat && tick % 480,
        );
        expect([0, 4]).toContain(parts.length);
      }
    }
  });

  it("prefers a note that moves over a third repeat", () => {
    const { attacks } = thin(
      String.raw`\ts 3 4 \tempo 95 :16 0.4 7.3 6.2 5.1 6.2 7.3 6.2 7.3 7.4 7.3 8.5 7.3`,
    );
    expect(attacks.map(([, , pitch]) => pitch)).toContain(69);
  });

  it.each([
    [130, 1],
    [130, 2],
    [150, 2],
  ] as const)(
    "keeps a repeated riff in eighths without its pull-offs at %i bpm, level %i",
    (tempo, level) => {
      const { attacks } = thin(
        String.raw`\tempo ${tempo} :16 ${"3.5 2.5 ".repeat(8)}`,
        level,
      );
      expect(attacks.map(([, tick]) => tick)).toEqual(
        [0, 1, 2, 3, 4, 5, 6, 7].map((i) => i * 480),
      );
    },
  );

  it("counts a held chord that gains or loses a string as held", () => {
    const { removed } = thin(
      String.raw`\tempo 170 :8 (3.5 5.4) (3.5 5.4) (3.5 5.4 5.3) (3.5 5.4) (3.5 5.4) (3.5 5.4 5.3) (3.5 5.4) (3.5 5.4 5.3)`,
      2,
    );
    expect(removed).toBe(0);
  });

  it("doesn't empty the middle of an odd bar", () => {
    const { attacks } = thin(
      String.raw`\ts 11 8 \tempo 210 (0.6 2.5).8 (0.6 2.5).4 (0.6 2.5).4 (0.6 2.5).8 (0.6 2.5).8 0.5.8 3.5.16 5.5.16 7.5.16 0.5.16 2.5.8 3.5.16 5.5.16`,
    );
    const ticks = [...attacks.map(([, tick]) => tick), 5280];
    const gaps = ticks.slice(1).map((tick, i) => tick - ticks[i]);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(1920);
  });

  it("writes a plain note where a tied triplet loses its last attack", () => {
    const chord = "(5.5 4.4 3.3)";
    const { score } = thin(
      String.raw`\tempo 200 :8 {tu 3} ${Array(4)
        .fill(`${chord} (-.5 -.4 -.3) ${chord}`)
        .join(" ")}`,
    );
    const { beats } = score.tracks[0].staves[0].bars[0].voices[0];
    expect(beats.map(({ duration }) => duration)).toEqual([4, 4, 4, 4]);
    expect(beats.some(({ hasTuplet }) => hasTuplet)).toBe(false);
  });

  it("keeps a note that is held into the next bar", () => {
    const { attacks, score } = thin(
      String.raw`\tempo 150 :8 0.1 1.1 3.1 5.1 7.1 5.1 3.1 1.1 | -.1.2 r.2`,
    );
    expect(attacks.at(-1)).toEqual([0, 3360, 65]);
    const [held] = trackNotes({
      ...score.tracks[0],
      staves: [{ bars: [score.tracks[0].staves[0].bars[1]] }],
    } as unknown as model.Track);
    expect(held.tieOrigin?.fret).toBe(1);
  });

  it("does not hold a note on a string that another voice needs", () => {
    const { score, removed } = thin(String.raw`\ts 2 4 \tempo 160
      3.3.16 5.1.8{d} r.4 | r.2
      \voice r.8 2.3.8 r.4 | r.2`);
    expect(removed).toBe(1);
    const [first, second] = trackNotes(score.tracks[0]);
    expect([first.realValue, second.realValue]).toEqual([58, 57]);
    expect(first.beat.displayDuration).toBeLessThanOrEqual(
      second.beat.displayStart,
    );
  });

  it.each([
    ["swing", String.raw`\tf triplet-8th \tempo 180 ${scale}`],
    [
      "septuplets",
      String.raw`\ts 2 4 :16 {tu 7} 0.1 1.1 3.1 5.1 3.1 1.1 0.1 :4 0.1`,
    ],
    [
      "a grace note",
      String.raw`\tempo 150 :8 0.1 3.1{gr} 1.1 3.1 5.1 7.1 5.1 3.1{gr} 3.1 1.1`,
    ],
  ])("keeps every bar's length with %s", (_name, tex) => {
    for (const fixedLength of [false, true])
      expect(thin(tex, 1, fixedLength).removed).toBeGreaterThan(0);
  });
});

it("keeps a tie whole when it is held over dropped notes", () => {
  const { score } = thin(
    String.raw`\tempo 180 :16 (0.1 0.3 2.4 0.6) 0.5 1.5 3.5 3.5 -.4 r 0.2 r r 2.1 2.3 r 0.1 r r`,
  );
  const notes = new Set(trackNotes(score.tracks[0]));
  for (const note of notes)
    if (note.isTieDestination) {
      expect(notes).toContain(note.tieOrigin);
      expect(note.tieOrigin!.tieDestination).toBe(note);
    }
});

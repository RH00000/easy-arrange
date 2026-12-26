import { readFileSync } from "node:fs";
import { exporter, importer, midi, model, Settings } from "@coderline/alphatab";
import { describe, expect, it } from "vitest";
import { arrange, planArrangements, trackNotes, validateTiming } from "./index";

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

describe("grade-first arrangement workflow", () => {
  it.each([
    [
      "Beginner",
      () => importer.ScoreLoader.loadAlphaTex(":4 0.1 1.1 0.1 r"),
      1,
      [],
      [],
    ],
    [
      "Intermediate",
      () => importer.ScoreLoader.loadAlphaTex("(1.6 2.5 3.4 4.1).1"),
      2,
      [1],
      [1],
    ],
    ["a barre chord", () => study("capo-study"), 2, [1], [1]],
    [
      "a barre that isn't an E or A shape",
      () =>
        importer.ScoreLoader.loadAlphaTex(
          ":1 (5.5 4.4 2.3 3.2 2.1){barre 2 full}",
        ),
      3,
      [1, 2],
      [1, 1],
    ],
    [
      "one advanced passage",
      () =>
        importer.ScoreLoader.loadAlphaTex(
          ":1 0.1 | :1 0.1 | :32 0.1*8 :4 0.1*3 | :1 0.1",
        ),
      3,
      [1, 2],
      [3, 3],
    ],
  ] as const)(
    "grades %s before arranging and regrades every available target",
    (_name, load, originalLevel, targets, outputLevels) => {
      const original = load();
      const plan = planArrangements(original.tracks[0]);
      expect(plan.grade.level).toBe(originalLevel);
      expect(plan.targets).toEqual(targets);

      const results = plan.targets.map((target) =>
        arrange(original, 0, target, false, false),
      );
      expect(results.map(({ grade }) => grade.level)).toEqual(outputLevels);
      for (const result of results) validateTiming(original, result.score);

      if (_name === "one advanced passage") {
        expect(plan.grade.reasons.map(({ bar }) => bar)).toEqual([3]);
        for (const result of results) {
          expect(result.difficultBars).toEqual([3]);
          expect(result.difficultyWarnings[0].reasons.join(" ")).toMatch(
            /fast melody/i,
          );
        }
      } else {
        for (const result of results)
          expect(result.difficultyWarnings).toEqual([]);
      }
    },
  );
});

describe("ornament rule and timing validator", () => {
  it.each([1, 2] as const)(
    "removes the two ornaments at level %s without changing the source or pitches",
    (level) => {
      const original = study();
      const result = arrange(original, 0, level, false, false);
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
    const result = arrange(original, 0, 3);
    expect(result.score).toBe(original);
    expect(result.ornamentsRemoved).toBe(0);
    expect(result.graceNotesRemoved).toBe(0);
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

  it("rejects a different meter with the same bar duration", () => {
    const original = study();
    const changed = study();
    changed.masterBars[0].timeSignatureNumerator = 8;
    changed.masterBars[0].timeSignatureDenominator = 8;
    expect(() => validateTiming(original, changed)).toThrow(/bar 1.*meter/i);
  });

  it.each([
    { index: 0, label: "Pickup" },
    { index: 1, label: "Bar 1" },
    { index: 2, label: "Bar 1a" },
  ])(
    "names $label as printed when a score has a pickup",
    ({ index, label }) => {
      const tex = String.raw`\ts (2 4) \ac :4 0.1 | 0.1 0.1 | \barNumber "1a" 0.1 0.1`;
      const original = importer.ScoreLoader.loadAlphaTex(tex);
      const changed = importer.ScoreLoader.loadAlphaTex(tex);
      changed.masterBars[index].repeatCount = 2;
      expect(() => validateTiming(original, changed)).toThrow(
        `${label}: meter`,
      );
    },
  );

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
    expect(arrange(imported, 0, 1, false, false).ornamentsRemoved).toBe(2);
  });
});

describe("Grace Study", () => {
  function attacks(score: model.Score) {
    const file = new midi.MidiFile();
    const handler = new midi.AlphaSynthMidiFileHandler(file, true);
    new midi.MidiFileGenerator(score, settings, handler).generate();
    return file.events
      .filter((event) => event instanceof midi.NoteOnEvent)
      .map((event) => [event.tick, event.noteKey]);
  }

  it.each([1, 2] as const)(
    "silences leading, cross-bar and on-beat grace notes at level %s",
    (level) => {
      const original = study("grace-study");
      const { score, graceNotesRemoved } = arrange(
        original,
        0,
        level,
        false,
        false,
      );
      expect(graceNotesRemoved).toBe(3);

      const profile = (version: model.Score) =>
        version.tracks[0].staves[0].bars.map((bar) =>
          bar.voices.map((voice) =>
            voice.beats.map((beat) => [
              beat.displayStart,
              beat.displayDuration,
              beat.playbackStart,
              beat.playbackDuration,
            ]),
          ),
        );
      expect(profile(score)).toEqual(profile(original));
      expect(() => validateTiming(original, score)).not.toThrow();

      const removedPitches = [...trackNotes(original.tracks[0])]
        .filter((note) => note.beat.graceType !== model.GraceType.None)
        .map((note) => note.realValue);
      expect(removedPitches).toHaveLength(3);
      expect(
        attacks(original).filter(([, pitch]) => removedPitches.includes(pitch)),
      ).toHaveLength(3);
      expect(attacks(score)).toEqual(
        attacks(original).filter(
          ([, pitch]) => !removedPitches.includes(pitch),
        ),
      );
      expect(
        [...trackNotes(score.tracks[0])].every(
          (note) => note.beat.graceType === model.GraceType.None,
        ),
      ).toBe(true);
    },
  );

  it("tags the highest sounding attack across voices and its tied continuation", () => {
    const original = study("grace-study");
    const { score, melodyCandidates } = arrange(original, 0, 1, false, false);
    const bars = score.tracks[0].staves[0].bars;
    const otherVoice = bars[1].voices[1].beats[0].notes[0];
    expect(melodyCandidates.has(otherVoice)).toBe(true);
    expect(
      bars[1].voices[0].beats[0].notes.some((note) =>
        melodyCandidates.has(note),
      ),
    ).toBe(false);
    expect(melodyCandidates.has(bars[0].voices[0].beats[1].notes[1])).toBe(
      true,
    );
    const tiedBeats = bars[3].voices[0].beats;
    expect(tiedBeats.every((beat) => melodyCandidates.has(beat.notes[0]))).toBe(
      true,
    );
    const arrangedNotes = new Set(trackNotes(score.tracks[0]));
    expect([...melodyCandidates].every((note) => arrangedNotes.has(note))).toBe(
      true,
    );
  });

  it("keeps a grace-only pickup's duration and the following bar's start", () => {
    const original = importer.ScoreLoader.loadAlphaTex(
      String.raw`\ts (2 4) \ac :8 7.2{gr bb} | :2 1.2`,
    );
    const { score, graceNotesRemoved } = arrange(original, 0, 1, false, false);
    expect(graceNotesRemoved).toBe(1);
    expect(score.masterBars.map((bar) => bar.start)).toEqual([0, 120]);
    expect([...trackNotes(score.tracks[0])]).toHaveLength(1);
    expect(() => validateTiming(original, score)).not.toThrow();
  });

  it("keeps a main note that was tied from a removed bend grace", () => {
    const original = importer.ScoreLoader.loadAlphaTex(
      ":4 5.2{gr b} -.2 2.3 4.3 5.3",
    );
    const { score, melodyCandidates } = arrange(original, 0, 1, false, false);
    const main = score.tracks[0].staves[0].bars[0].voices[0].beats[1].notes[0];
    expect(main.tieOrigin).toBeNull();
    expect(main.isTieDestination).toBe(false);
    expect(melodyCandidates.has(main)).toBe(true);
    expect(attacks(score)[0]).toEqual([480, main.realValue]);
  });
});

describe("Timing Study", () => {
  it.each([1, 2] as const)(
    "preserves pickup, tuplet, voice, tie and repeat timing at level %s",
    (level) => {
      const original = study("timing-study");
      const { score, ornamentsRemoved } = arrange(
        original,
        0,
        level,
        false,
        false,
      );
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

describe("Rhythm Study", () => {
  function melodyMidi(score: model.Score) {
    const file = new midi.MidiFile();
    const handler = new midi.AlphaSynthMidiFileHandler(file, true);
    new midi.MidiFileGenerator(score, settings, handler).generate();
    return file.events
      .filter(
        (event) =>
          (event instanceof midi.NoteOnEvent ||
            event instanceof midi.NoteOffEvent) &&
          event.noteKey >= 64,
      )
      .map((event) => {
        const note = event as midi.NoteOnEvent | midi.NoteOffEvent;
        return [note.type, note.tick, note.noteKey];
      });
  }

  it.each([
    { level: 1, cells: 4, bassTicks: 480, warnings: [2] },
    { level: 2, cells: 1, bassTicks: 240, warnings: [] },
  ] as const)(
    "simplifies accompaniment at level $level and preserves melody attacks and releases",
    ({ level, cells, bassTicks, warnings }) => {
      const original = study("rhythm-study");
      const result = arrange(original, 0, level, false, false);
      const bars = result.score.tracks[0].staves[0].bars;
      expect(result.rhythmCellsSimplified).toBe(cells);
      expect(result.difficultBars).toEqual(warnings);
      if (level === 1) {
        expect(result.difficultyWarnings[0].reasons).toContain(
          "Fast melody kept at its original timing (6.1 notes or strums a second, limit 5)",
        );
      } else {
        expect(result.difficultyWarnings).toEqual([]);
      }
      expect(bars[2].voices[1].beats[0].playbackDuration).toBe(bassTicks);
      expect(bars[2].voices[1].beats[0].displayDuration).toBe(bassTicks);
      expect(bars[2].voices[0].beats[1].notes[0].tieOrigin).toBe(
        bars[2].voices[0].beats[0].notes[0],
      );
      expect(melodyMidi(result.score)).toEqual(melodyMidi(original));
      expect(melodyMidi(original)).toContainEqual([
        midi.MidiEventType.NoteOn,
        0,
        64,
      ]);
      validateTiming(original, result.score);
      expect(
        original.tracks[0].staves[0].bars[2].voices[1].beats[0]
          .playbackDuration,
      ).toBe(120);
    },
  );

  it("merges repeated accompaniment under fast melody without moving that melody", () => {
    const original = importer.ScoreLoader.loadAlphaTex(String.raw`\ts 2 4
      :16 0.1 2.1 :4 0.1 :8 r | :2 r
      \voice :16 0.6 0.6 :4 r :8 r | :2 r`);
    const result = arrange(original, 0, 1, false, false);
    expect(result.rhythmCellsSimplified).toBe(1);
    expect(result.difficultBars).toEqual([1]);
    const [bass, rest] =
      result.score.tracks[0].staves[0].bars[0].voices[1].beats;
    expect([
      bass.playbackStart,
      bass.playbackDuration,
      rest.playbackStart,
    ]).toEqual([0, 480, 480]);
    expect(melodyMidi(result.score)).toEqual(melodyMidi(original));
    validateTiming(original, result.score);
  });

  it("keeps a hammer-on aimed at its note across another string's attack", () => {
    const original = importer.ScoreLoader.loadAlphaTex(
      ":8 0.2{h} 5.3 3.2 0.1 :2 r",
    );
    for (const level of [1, 2] as const) {
      const [origin] = trackNotes(
        arrange(original, 0, level, false, false).score.tracks[0],
      );
      expect(origin.hammerPullDestination?.fret).toBe(3);
    }
  });

  it.each([
    ["sixteenths", ":16 0.1 1.1 3.1 5.1 :4 0.1 :2 r", 1, [0, 480, 960], 2],
    ["eighth triplets", ":8 {tu 3} 0.1 1.1 3.1 :4 0.1 :2 r", 1, [0, 960], 2],
    [
      "thirty-seconds at Intermediate",
      ":32 0.1 1.1 3.1 5.1 :8 0.1 :4 r :2 r",
      2,
      [0, 240, 480],
      2,
    ],
    [
      "a tie out of the cell",
      ":16 0.1 1.1 3.1 5.1 -.1 r r r :2 r",
      1,
      [0, 480, 720],
      1,
    ],
    [
      "a tie that passes through the cell",
      ":32 0.1 1.1 -.1 -.1 :8 -.1 :4 0.1 :2 r",
      1,
      [0, 120, 960],
      0,
    ],
    [
      "a rest on the beat",
      ":16 r 1.1 3.1 5.1 :4 0.1 :2 r",
      1,
      [240, 480, 960],
      1,
    ],
    ["a dotted rhythm", "0.1.8 {d} 1.1.16 :4 0.1 :2 r", 1, [0, 720, 960], 0],
    [
      "a chord after a muted hit",
      ":16 x.3 (0.1 1.2 0.3) x.3 x.3 :4 0.1 :2 r",
      1,
      [240, 480, 960],
      2,
    ],
    [
      "a chord held over later notes",
      ":32 x.3 (0.1 1.2) 1.1 3.1 :8 0.1 :4 0.1 :2 r",
      1,
      [120, 480, 960],
      3,
    ],
    [
      "a triplet that starts with a muted hit",
      ":16 {tu 3} x.3 0.1 1.1 :8 0.1 :4 0.1 :2 r",
      1,
      [160, 480, 960],
      2,
    ],
    [
      "a muted hit under a ringing note",
      ":8 3.5{lr} :16 x.3 0.1 :4 0.1 :2 r",
      1,
      [0, 480, 720, 960],
      0,
    ],
  ] as const)(
    "thins fast melody on request: %s",
    (_name, tex, level, onsets, removed) => {
      const original = importer.ScoreLoader.loadAlphaTex(tex);
      const attacks = (score: model.Score) =>
        [...trackNotes(score.tracks[0])]
          .filter((note) => !note.isTieDestination)
          .map((note) => [note.beat.absolutePlaybackStart, note.realValue]);
      const kept = arrange(original, 0, level, false, false);
      expect(kept.fastNotesRemoved).toBe(0);
      expect(attacks(kept.score)).toEqual(attacks(original));

      const thinned = arrange(original, 0, level, true, false);
      expect(thinned.fastNotesRemoved).toBe(removed);
      expect(attacks(thinned.score)).toEqual(
        attacks(original).filter(([tick]) =>
          (onsets as readonly number[]).includes(tick),
        ),
      );
      validateTiming(original, thinned.score);
    },
  );

  it("rests on the muted hit and holds the chord to the end of the cell", () => {
    const original = importer.ScoreLoader.loadAlphaTex(
      ":32 x.3 (0.1 1.2) 1.1 3.1 :8 0.1 :4 0.1 :2 r",
    );
    const { score } = arrange(original, 0, 1, true, false);
    const [muted, chord] = score.tracks[0].staves[0].bars[0].voices[0].beats;
    expect(muted.isRest).toBe(true);
    expect(chord.notes).toHaveLength(2);
    expect(chord.playbackDuration).toBe(360);
  });

  // MusicXML import gives every beat a fixed length besides its note value.
  it.each([
    ["the first note", ":16 0.1 1.1 3.1 5.1 :4 0.1 :2 r", [480, 480]],
    ["a triplet", ":8 {tu 3} 0.1 1.1 3.1 :4 0.1 :2 r", [960]],
    [
      "a note after a muted hit",
      ":32 x.3 0.1 1.1 3.1 :8 0.1 :4 0.1 :2 r",
      [120, 360],
    ],
  ])("holds %s when beats have a fixed length", (_name, tex, lengths) => {
    const original = importer.ScoreLoader.loadAlphaTex(tex);
    for (const beat of original.tracks[0].staves[0].bars[0].voices[0].beats)
      beat.overrideDisplayDuration = beat.displayDuration;
    const { score, fastNotesRemoved } = arrange(original, 0, 1, true);
    expect(fastNotesRemoved).toBeGreaterThan(0);
    const { beats } = score.tracks[0].staves[0].bars[0].voices[0];
    expect(
      beats.slice(0, lengths.length).map((beat) => beat.displayDuration),
    ).toEqual(lengths);
    validateTiming(original, score);
  });

  it("does not thin a note held from a grace note", () => {
    const original = importer.ScoreLoader.loadAlphaTex(
      "3.1.16 {gr} 0.2.16 (-.1 1.3).16 -.1.8 0.1.4 r.2",
    );
    const result = arrange(original, 0, 1, true, false);
    expect(result.fastNotesRemoved).toBe(0);
    validateTiming(original, result.score);
  });

  it("holds a thinned note and clears its link to a removed note", () => {
    const original = importer.ScoreLoader.loadAlphaTex(
      ":16 5.1{h} 7.1 8.1{sl} 10.1 :4 0.1 :2 r",
    );
    const { score, difficultBars } = arrange(original, 0, 1, true, false);
    const [first, second] = trackNotes(score.tracks[0]);
    expect(first.beat.playbackDuration).toBe(480);
    expect(first.isHammerPullOrigin).toBe(false);
    expect(second.slideTarget).toBeNull();
    expect(difficultBars).toEqual([]);
  });

  it("keeps the landing note of a hammer-on in the accompaniment", () => {
    const original = importer.ScoreLoader.loadAlphaTex(String.raw`\ts 2 4
      :8 0.1 :16 0.1 0.1 :4 r | :2 r
      \voice :16 0.6{h} 0.4 r 3.6 :4 r | :2 r`);
    const notes = [
      ...trackNotes(arrange(original, 0, 1, false, false).score.tracks[0]),
    ];
    expect(
      notes.find((note) => note.isHammerPullOrigin)?.hammerPullDestination
        ?.realValue,
    ).toBe(43);
  });

  it.each([
    ["a grace note", ":4 5.3{lr} 7.2{gr} 8.2 5.1 r"],
    [
      "a dropped bass beat",
      String.raw`\voice :4 r (0.1 1.2 0.3) 0.1 0.1
        \voice :4 3.5{lr} 2.4 3.5 r`,
    ],
  ])("keeps a let-ring note sounding through %s", (_name, tex) => {
    const original = importer.ScoreLoader.loadAlphaTex(tex);
    for (const level of [1, 2] as const) {
      const result = arrange(original, 0, level, false, false);
      expect(melodyMidi(result.score)).toEqual(melodyMidi(original));
      expect(result.difficultBars).toEqual([1]);
    }
  });

  it("flags accompaniment held above a later melody attack", () => {
    const original = importer.ScoreLoader.loadAlphaTex(String.raw`\ts 2 4
      :4 0.1 0.3 | :2 r
      \voice :2 3.2 | r`);
    const result = arrange(original, 0, 2, false, false);
    expect(result.difficultChordBars).toEqual([]);
    expect(result.difficultBars).toEqual([1]);
    expect(result.difficultyWarnings).toEqual([
      { bar: 1, reasons: ["Accompaniment sounds above the melody"] },
    ]);
    expect(result.melodyCandidates.size).toBe(2);
    expect([...result.melodyCandidates].map((note) => note.realValue)).toEqual([
      64, 55,
    ]);
    validateTiming(original, result.score);
  });
});

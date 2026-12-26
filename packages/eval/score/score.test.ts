import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Style } from "../src/paths.ts";
import { gradePart, scoreCase } from "./case.ts";
import type { CaseRecord } from "./cases.ts";
import { movesOf } from "./difficulty.ts";
import { gripOf, impossible } from "./hand.ts";
import { ladders } from "./ladders.ts";
import { partFromTex } from "./model.ts";
import { reportOf } from "./report.ts";
import { barLines } from "./tab.ts";
import {
  badTrials,
  checkLadders,
  goodTrials,
  gradeNumber,
  spearman,
} from "./checks.ts";

const grip = (frets: (number | null)[]) =>
  gripOf(
    frets.flatMap((fret, i) => (fret === null ? [] : { string: i + 1, fret })),
    0,
  );
const x = null;

it("never imports the arranger or the app", () => {
  for (const file of readdirSync(import.meta.dirname)) {
    if (!file.endsWith(".ts")) continue;
    const text = readFileSync(path.join(import.meta.dirname, file), "utf8");
    const imports = [
      ...text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g),
    ].map((m) => m[1]);
    for (const target of imports)
      expect(target, file).toMatch(
        /^(\.\/[\w-]+\.ts|\.\.\/src\/paths\.ts|node:[\w/]+|vitest|@coderline\/alphatab)$/,
      );
  }
});

describe("fretting hand", () => {
  it("counts fingers and barres", () => {
    expect(grip([0, 2, 2, 1, 0, 0])).toMatchObject({ fingers: 3, barre: 0 });
    expect(grip([1, 3, 3, 2, 1, 1])).toMatchObject({ fingers: 4, barre: 6 });
    expect(grip([x, 2, 4, 4, 3, 2])).toMatchObject({ fingers: 4, barre: 5 });
    expect(grip([x, x, 3, 2, 1, 1])).toMatchObject({ barre: 2 });
    expect(grip([x, x, 0, 2, 3, 2])).toMatchObject({ fingers: 3, barre: 0 });
    expect(grip([3, 5, 5, x, x, x])).toMatchObject({ fingers: 3, barre: 0 });
  });

  it("rejects what no hand can do", () => {
    const part = partFromTex(":1 0.1");
    const note = (string: number, fret: number) => ({
      string,
      fret,
      pitch: 60,
      start: 0,
      end: 960,
    });
    expect(impossible([note(1, 3), note(1, 5)], part)).toHaveLength(1);
    expect(impossible([note(7, 3)], part)).toHaveLength(1);
    expect(impossible([note(1, 30)], part)).toHaveLength(1);
    expect(impossible([note(1, 1), note(2, 8)], part)[0]).toContain("stretch");
    expect(
      impossible(
        [1, 2, 3, 4, 5].map((s) => note(s, [5, 4, 3, 2, 1][s - 1])),
        part,
      )[0],
    ).toContain("5 fingers");
    expect(
      impossible(
        [1, 3, 3, 2, 1, 1].map((fret, i) => note(i + 1, fret)),
        part,
      ),
    ).toEqual([]);
  });
});

it("puts the exercises of each style in order and in the right level", () => {
  for (const { style, ordered, rightBand, grades } of checkLadders()) {
    expect(ordered, `${style} ${JSON.stringify(grades)}`).toBe(true);
    expect(rightBand, `${style} ${JSON.stringify(grades)}`).toBe(true);
  }
});

it("judges speed in seconds, not note values", () => {
  const run = "5.3 7.3 5.2 8.2 5.1 8.1 5.2 7.3";
  const grade = (tempo: number, bars: string) =>
    gradePart(partFromTex(`\\tempo ${tempo}\n.\n${bars}`), "solo").song.grade;
  const quavers = `:8 ${run} | ${run}`;
  expect(grade(120, quavers)).toBeCloseTo(grade(60, `:16 ${run} ${run}`), 0);
  expect(grade(160, quavers)).toBeGreaterThan(grade(80, quavers) + 1);
});

it("doesn't count repeats of a wide grip as chord changes", () => {
  // Frets 5 to 10 stretch too far to add notes to, but repeats keep the hand still.
  const repeated = partFromTex(
    "\\tempo 180 . " + ":8 (10.4 7.5 5.6)*8 | ".repeat(4),
  );
  expect(movesOf(repeated).filter((move) => move.newShape)).toHaveLength(0);
  const moving = partFromTex(
    "\\tempo 180 . " + ":8 (10.4 7.5 5.6)*4 (9.4 7.5 5.6)*4 | ".repeat(4),
  );
  expect(movesOf(moving).filter((move) => move.newShape)).toHaveLength(7);
});

describe("chord changes", () => {
  const four = (bar: string) =>
    partFromTex(`\\tempo 120\n.\n${Array(4).fill(bar).join("|")}`);
  const second = (bar: string) => gradePart(four(bar), "riff").bars[1];
  const changes = /chord change/;

  it("don't include a lone fretted note", () => {
    const strum = "(0.1 1.2 0.3 2.4 3.5)";
    const bar = second(`:8 ${Array(5).fill(strum).join(" ")} 3.6 1.6 3.6`);
    expect(bar.style).toBe("chords");
    expect(bar.reasons.join()).not.toContain("fastest chord change 4");
    expect(bar.grade).toBeLessThan(6);
  });

  it("include picked chords", () => {
    const bar = second(":8 3.5 2.4 0.3 1.2 3.6 0.4 0.3 3.2");
    expect(bar.style).toBe("chords");
    expect(bar.reasons.join()).toMatch(changes);
  });

  it("leave single lines to the limits for single notes", () => {
    const fast = second(
      ":16 0.6 3.6 5.6 3.6 0.5 3.5 5.5 3.5 0.6 3.6 5.6 3.6 0.5 3.5 5.5 3.5",
    );
    expect(fast.style).toBe("riff");
    expect(fast.grade).toBeGreaterThan(8);
    // Pull-offs to open strings keep one hand shape, but it is still a melody.
    const open = second(
      ":8 {tu 3} 0.2 0.2 3.2 2.1 0.1 2.1 0.1 2.1 0.1 3.2 2.3 0.3",
    );
    expect(open.style).toBe("riff");
    expect(open.reasons.join()).toMatch(/notes\/s/);
  });
});

describe("faithfulness", () => {
  it("is full for the original itself", () => {
    for (const [style, steps] of Object.entries(ladders)) {
      const part = partFromTex(steps[1].tex);
      const { faith } = scoreCase(
        part,
        structuredClone(part),
        style as Style,
        "beginner",
      );
      expect(faith.total).toBeCloseTo(1);
    }
  });

  it("drops clearly for damage of every kind", () => {
    for (const [style, steps] of Object.entries(ladders)) {
      const part = partFromTex(steps[1].tex);
      const score = scoreCase(part, part, style as Style, "intermediate");
      const trials = badTrials(
        part,
        { part, score },
        style as Style,
        "intermediate",
        style,
      );
      expect(trials.length).toBeGreaterThan(5);
      for (const trial of trials)
        if (trial.name !== "random fingering" && !/one string/.test(trial.name))
          expect(trial, `${style}: ${trial.name}`).toMatchObject({
            passed: true,
          });
    }
  });

  it("costs little for changes that keep the music", () => {
    const seen = new Set<string>();
    for (const [style, steps] of Object.entries(ladders))
      for (const { tex, name } of steps)
        for (const trial of goodTrials(
          partFromTex(tex),
          style as Style,
          name,
        )) {
          seen.add(trial.name);
          expect(trial, `${name}: ${trial.name}`).toMatchObject({
            passed: true,
          });
        }
    expect([...seen].sort()).toEqual([
      "barre chords in open voicing",
      "bends replaced by the target note",
      "octave doublings dropped",
      "repeated strums halved",
      "same pitches in a lower position",
      "tuned down, same sounding pitch",
    ]);
  });
});

describe("hard failures", () => {
  const original = partFromTex(":4 0.6 3.6 5.6 3.6 | 0.6 3.6 5.6 3.6");
  const reasons = (tex: string) =>
    scoreCase(original, partFromTex(tex), "riff", "beginner");

  it("finds a missing bar, a changed meter and a changed tempo", () => {
    expect(reasons(":4 0.6 3.6 5.6 3.6").hard[0].reason).toContain("1 bars");
    expect(
      reasons("\\ts 3 4 :4 0.6 3.6 5.6 | 0.6 3.6 5.6").hard[0].reason,
    ).toContain("meter");
    expect(
      reasons("\\tempo 60 . :4 0.6 3.6 5.6 3.6 | 0.6 3.6 5.6 3.6").hard[0]
        .reason,
    ).toContain("tempo");
  });

  it("accepts a new meter only for a short bar that keeps its length", () => {
    const split = partFromTex("\\ts 2 4 :4 0.6 3.6 | \\ac 5.6.8 | 0.6.4 3.6.4");
    const hard = (tex: string) =>
      scoreCase(split, partFromTex(tex), "riff", "beginner").hard.map(
        ({ bar, reason }) => [bar, reason.split(" ")[0]],
      );
    const end = "\\ts 2 4 0.6.4 3.6.4";
    expect(hard(`\\ts 2 4 :4 0.6 3.6 | \\ts 1 8 5.6.8 | ${end}`)).toEqual([]);
    expect(
      hard(`\\ts 2 4 :4 0.6 3.6 | \\ts 1 4 5.6.4 | ${end}`),
    ).toContainEqual([2, "meter"]);
    expect(hard(`\\ts 4 8 :4 0.6 3.6 | \\ts 1 8 5.6.8 | ${end}`)).toEqual([
      [1, "meter"],
    ]);
  });

  it("finds bars with too little or too much in them", () => {
    expect(reasons(":4 0.6 3.6 | 0.6 3.6 5.6 3.6").hard).toMatchObject([
      { bar: 1, reason: expect.stringContaining("underfull") },
    ]);
    expect(
      reasons(":4 0.6 3.6 5.6 3.6 0.6 | 0.6 3.6 5.6 3.6").hard,
    ).toMatchObject([{ bar: 1, reason: expect.stringContaining("overfull") }]);
  });

  it("zeroes the total, but not for a grip the original already had", () => {
    const wide = partFromTex(":2 (1.6 9.5) (1.6 9.5)");
    const broken = scoreCase(
      partFromTex(":2 (1.6 3.5) (1.6 3.5)"),
      wide,
      "riff",
      "beginner",
    );
    expect(broken.hard.length).toBeGreaterThan(0);
    expect(broken.headline).toBe(0);
    const same = scoreCase(wide, structuredClone(wide), "riff", "beginner");
    expect(same.hard).toEqual([]);
    expect(same.inherited.length).toBeGreaterThan(0);
    // Export rounds tuplets, so the same place can sit a tick or two away.
    const rounded = structuredClone(wide);
    for (const note of rounded.bars[0].notes) note.start += 2;
    expect(scoreCase(wide, rounded, "riff", "beginner").hard).toEqual([]);
  });
});

it("doesn't reward leaving a hard song alone or gutting it", () => {
  const hard = partFromTex(ladders.solo[3].tex);
  const total = (tex: string) =>
    scoreCase(hard, partFromTex(tex), "solo", "beginner").headline;
  const skeleton = total(
    `\\tempo 110\n.\n${Array(4).fill(":4 5.3 5.1 3.1 3.2").join("|")}`,
  );
  expect(total(ladders.solo[3].tex)).toBeLessThan(skeleton / 3);
  expect(
    total(`\\tempo 110\n.\n${Array(4).fill(":1 5.3").join("|")}`),
  ).toBeLessThan(skeleton - 5);
});

it("keeps individual held-out results out of the report", () => {
  const record = {
    song: "secret-song",
    kind: "real",
    variant: "default",
    level: "beginner",
    style: "riff",
    format: "gp",
    headline: 50,
    scores: {},
    hard: [],
    inherited: [],
  } as unknown as CaseRecord;
  const text = JSON.stringify(
    reportOf(
      "x",
      "heldout",
      [record],
      [{ song: "bad-file", passed: false }],
      ["secret-song: unreadable"],
    ),
  );
  expect(text).not.toContain("secret-song");
  expect(text).not.toContain("bad-file");
});

it("averages the tracks of a song before the songs", () => {
  const record = (song: string, headline: number) =>
    ({
      song,
      kind: "real",
      variant: "default",
      level: "beginner",
      style: "riff",
      format: "gp",
      headline,
      scores: {},
      hard: [],
      inherited: [],
    }) as unknown as CaseRecord;
  const { groups } = reportOf(
    "x",
    "dev",
    [record("a", 0), record("a", 0), record("b", 90)],
    [],
    [],
  );
  expect(groups["real/default/beginner"].headline).toBe(45);
});

it("ranks and maps published grades", () => {
  expect(spearman([1, 2, 3], [10, 20, 30])).toBeCloseTo(1);
  expect(spearman([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1);
  expect(gradeNumber("RCM", "Preparatory")).toBe(0);
  expect(gradeNumber("RCM", "6")).toBe(5);
  expect(gradeNumber("Trinity Rock & Pop", "6")).toBe(6);
});

it("draws readable tab", () => {
  const part = partFromTex(":8 7.3{b (0 4)} 5.2{h} 8.2 x.1 :4 (0.6 2.5) r");
  expect(barLines(part, 0)).toMatchInlineSnapshot(`
    [
      "   E |----------x------|",
      "   B |-----5-h8--------|",
      "   G |-7b2-------------|",
      "   D |-----------------|",
      "   A |------------2----|",
      "   E |------------0----|",
      "      e   e e  e q qr   4/4, 2.0 s",
    ]
  `);
});

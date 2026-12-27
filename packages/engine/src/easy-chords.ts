import { model } from "@coderline/alphatab";
import {
  hasEasyFingering,
  isBarreShape,
  isChordShape,
  isShapeOnStrings,
} from "./passage";
import { findBeatsInsideLinks, readAttacks, type Position } from "./voicing";

/** A fret for each string from low to high, or null where the string is skipped. */
type Frets = (number | null)[];
type Harmony = {
  root: number;
  minor: boolean | undefined;
  /** Whether it is a dominant seventh, as in A7. */
  seventh?: boolean;
};
type Target = { frets: Frets; name: string | undefined };

const openPitches = [40, 45, 50, 55, 59, 64];
const noteNames = "C C# D Eb E F F# G Ab A Bb B".split(" ");

// F and Bm need a barre, so Beginner uses Fmaj7 and a Bm without its low strings.
const basicShapes: {
  root: number;
  minor?: true;
  seventh?: true;
  frets: string;
  suffix?: string;
  level?: 1 | 2;
}[] = [
  { root: 0, frets: "x32010" },
  { root: 2, frets: "xx0232" },
  { root: 2, minor: true, frets: "xx0231" },
  { root: 4, frets: "022100" },
  { root: 4, minor: true, frets: "022000" },
  { root: 5, frets: "xx3210", suffix: "maj7", level: 1 },
  { root: 5, frets: "133211", level: 2 },
  { root: 7, frets: "320003" },
  { root: 9, frets: "x02220" },
  { root: 9, minor: true, frets: "x02210" },
  { root: 11, frets: "x24442", level: 2 },
  // The empty suffix marks a stand-in, so a capo that allows a full shape still wins.
  { root: 11, minor: true, frets: "xx0432", suffix: "", level: 1 },
  { root: 11, minor: true, frets: "x24432", level: 2 },
  { root: 4, seventh: true, frets: "020100" },
  { root: 9, seventh: true, frets: "x02020" },
  { root: 2, seventh: true, frets: "xx0212" },
  { root: 7, seventh: true, frets: "320001" },
  // Leaving out the bass saves Beginner a fourth finger.
  { root: 0, seventh: true, frets: "xx2310", level: 1 },
  { root: 0, seventh: true, frets: "x32310", level: 2 },
  { root: 11, seventh: true, frets: "xx1202", level: 1 },
  { root: 11, seventh: true, frets: "x21202", level: 2 },
];

const harmonyKey = ({ root, minor, seventh = false }: Harmony) =>
  `${root}:${minor}:${seventh}`;

const tuningOffset = (staff: model.Staff) => staff.tuning[0] - openPitches[5];

/** The basic shapes this tuning can play, by the chord they sound with the capo. */
function findShapes(staff: model.Staff, capo: number, level: 1 | 2) {
  const shapes = new Map<string, Target & { substitute: boolean }>();
  // Seven-string tabs strum the same six upper strings.
  const spare = staff.tuning.length - openPitches.length;
  if (spare < 0) return shapes;
  const tuning = [...staff.tuning].reverse().slice(spare);
  const offset = tuningOffset(staff);
  // The lowest strings that a drop tuning moved are left out.
  const standardFrom =
    tuning
      .map((pitch, i) => pitch - openPitches[i] === offset)
      .lastIndexOf(false) + 1;
  for (const {
    root,
    minor = false,
    seventh = false,
    frets,
    suffix,
    level: only,
  } of basicShapes) {
    if (only && only !== level) continue;
    const positions = [...frets].map((fret, i) =>
      fret === "x" || i < standardFrom ? null : Number(fret),
    );
    const classes = positions.flatMap((fret, i) =>
      fret === null ? [] : [(openPitches[i] + fret - root) % 12],
    );
    if (![0, minor ? 3 : 4].every((step) => classes.includes(step))) continue;
    const sounding = (((root + offset + capo) % 12) + 12) % 12;
    shapes.set(harmonyKey({ root: sounding, minor, seventh }), {
      frets: [...Array<null>(spare).fill(null), ...positions],
      // Tabs tuned down a half step still call this shape by its usual name.
      name: `${noteNames[(root + capo) % 12]}${minor ? "m" : ""}${seventh ? "7" : (suffix ?? "")}`,
      substitute: suffix !== undefined,
    });
  }
  return shapes;
}

/** The lowest three-string grip of a chord that has no basic shape. */
function findSmallShape(
  staff: model.Staff,
  capo: number,
  { root, minor }: Harmony,
): Target | undefined {
  if (minor === undefined) return;
  const third = root + (minor ? 3 : 4);
  const fifth = root + 7;
  let best: { frets: Frets; cost: number } | undefined;
  for (const lowest of [3, 4]) {
    for (const pitches of [
      [root, third, fifth],
      [third, fifth, root],
      [fifth, root, third],
    ]) {
      const grip = pitches.map(
        (pitch, i) =>
          (pitch - (staff.tuning[lowest - 1 - i] ?? 0) - capo + 120) % 12,
      );
      const fretted = grip.filter((fret) => fret);
      if (Math.max(...fretted) - Math.min(...fretted) > 2) continue;
      // Three strings at one fret would need a barre.
      const cost = Math.max(...grip) + (new Set(grip).size === 1 ? 3 : 0);
      if (best && best.cost <= cost) continue;
      const frets = staff.tuning.map((): number | null => null);
      frets.splice(staff.tuning.length - lowest, 3, ...grip);
      best = { frets, cost };
    }
  }
  return (
    best && {
      frets: best.frets,
      name: `${noteNames[(root - tuningOffset(staff) + 120) % 12]}${minor ? "m" : ""}`,
    }
  );
}

/** Names a chord from its notes, because a written name can sit on the wrong strum. */
function findHarmony(notes: model.Note[]): Harmony | undefined {
  const staff = notes[0].beat.voice.bar.staff;
  const pitches = notes.map(
    ({ string, fret }) =>
      staff.tuning[staff.tuning.length - string] + staff.capo + fret,
  );
  const bass = Math.min(...pitches) % 12;
  const classes = new Set(pitches.map((pitch) => pitch % 12));
  let best: (Harmony & { cost: number }) | undefined;
  for (const root of classes) {
    const steps = new Set([...classes].map((step) => (step - root + 12) % 12));
    const minor = steps.has(3);
    if (minor === steps.has(4) || [1, 6, 8].some((step) => steps.has(step)))
      continue;
    if (!steps.has(7) && root !== bass) continue;
    const extras = [2, 5, 9, 10, 11].filter((step) => steps.has(step)).length;
    // A sixth is the likelier misreading, as in C6 for Am7.
    const cost = extras + (steps.has(9) ? 0.5 : 0) + (root === bass ? 0 : 0.75);
    if (!best || cost < best.cost)
      best = { root, minor, seventh: !minor && steps.has(10), cost };
  }
  if (best)
    return { root: best.root, minor: best.minor, seventh: best.seventh };
  // Two notes a fourth apart are a power chord with the fifth below.
  const [low, high] = classes;
  if (classes.size === 2 && (high - low + 12) % 12 === 5 && low === bass)
    return { root: high, minor: undefined };
  if (classes.size === 2 && (low - high + 12) % 12 === 5 && high === bass)
    return { root: low, minor: undefined };
  // Power and sus chords have no third to tell major from minor.
  const steps = [...classes].map((step) => (step - bass + 12) % 12);
  if (
    steps.includes(7) &&
    steps.every((step) => [0, 2, 5, 7, 10].includes(step))
  )
    return { root: bass, minor: undefined };
}

/**
 * A power chord, or three notes that are low or double each other, which are a riff more often than a chord.
 * Open strings that ring up to the top one make a full chord with its third left out, as in G `3x0033`.
 */
function isRiffChord(beat: model.Beat) {
  const notes = beat.notes.filter(isPitched);
  const strings = beat.voice.bar.staff.tuning.length;
  const [low, high, ...others] = new Set(
    notes.map(({ realValue }) => realValue % 12),
  );
  const isPower = !others.length && [5, 7].includes((high - low + 12) % 12);
  const ringsOpen =
    notes.length > 3 &&
    notes.every(({ fret }) => fret <= 4) &&
    notes.some(({ fret }) => !fret) &&
    notes.some(({ string }) => string === strings);
  return (
    (isPower && !ringsOpen) ||
    (notes.length === 3 &&
      (!others.length || notes.every(({ string }) => string <= strings - 2)))
  );
}

const isPitched = (note: model.Note) => !note.isDead;
const isMutedHit = (beat: model.Beat) =>
  beat.notes.length > 0 && !beat.notes.some(isPitched);

/** Slides, bends and similar links need the written notes. */
function isPlainNote(note: model.Note) {
  return (
    note.isStringed &&
    !note.isHarmonic &&
    !note.hasBend &&
    !note.isTrill &&
    !note.isLeftHandTapped &&
    !note.isHammerPullOrigin &&
    !note.hammerPullOrigin &&
    !note.slideOrigin &&
    note.slideInType === model.SlideInType.None &&
    note.slideOutType === model.SlideOutType.None &&
    !note.slurOrigin &&
    !note.slurDestination
  );
}

/** A tune note over a held chord. Giving it a shape of its own would strike the held notes again. */
function isPartlyHeld(beat: model.Beat) {
  const notes = beat.notes.filter(isPitched);
  const held = notes.filter(({ tieOrigin }) => tieOrigin);
  return held.length > 0 && held.length < notes.length;
}

/** Strums in bars where one voice plays, so a new shape can't collide with another part. */
function findStrums(beats: model.Beat[]) {
  const insideLink = findBeatsInsideLinks(beats.flatMap(({ notes }) => notes));
  const strums = new Set(
    beats.filter(
      (beat) =>
        !insideLink.has(beat) &&
        isChordShape(beat) &&
        // A few notes among muted strings are a rhythmic hit, not a chord to swap.
        isShapeOnStrings(
          beat.notes.filter(isPitched).map(({ string }) => string),
        ) &&
        !beat.hasWhammyBar &&
        beat.notes.every(isPlainNote) &&
        !isPartlyHeld(beat) &&
        beat.voice.bar.voices.filter((voice) =>
          voice.beats.some(({ notes }) => notes.length),
        ).length === 1,
    ),
  );
  // A tie has to keep the same notes on both ends.
  for (let size = -1; size !== strums.size;) {
    size = strums.size;
    for (const beat of strums) {
      if (
        beat.notes.some(({ tieOrigin, tieDestination }) =>
          [tieOrigin, tieDestination].some(
            (other) => other && !strums.has(other.beat),
          ),
        )
      )
        strums.delete(beat);
    }
  }
  return strums;
}

/** The latest beat a fully tied chord continues. */
function heldFrom(beat: model.Beat) {
  const origins = beat.notes.filter(isPitched).map((note) => note.tieOrigin);
  if (origins.includes(null)) return;
  return origins
    .map((origin) => origin!.beat)
    .reduce((a, b) =>
      b.absolutePlaybackStart > a.absolutePlaybackStart ? b : a,
    );
}

/** The bass note picked just before a strum, which can hold the chord's root. */
function bassOf(beat: model.Beat) {
  const { beats } = beat.voice;
  const before = beats.slice(0, beats.indexOf(beat)).reverse();
  const bass = before.find(({ notes }) => notes.length === 1)?.notes[0];
  return bass?.isStringed &&
    !bass.isDead &&
    beat.notes.every((note) => note.isDead || note.realValue > bass.realValue)
    ? [bass]
    : [];
}

function nameHarmonies(strums: Set<model.Beat>) {
  const harmonies = new Map<model.Beat, Harmony | undefined>();
  const minorVotes = new Map<number, number>();
  const seventhVotes = new Map<number, number>();
  for (const beat of strums) {
    const notes = beat.notes.filter(isPitched);
    const harmony =
      findHarmony(notes) ?? findHarmony([...notes, ...bassOf(beat)]);
    harmonies.set(beat, harmony);
    if (harmony?.minor === undefined) continue;
    const votes = minorVotes.get(harmony.root) ?? 0;
    minorVotes.set(harmony.root, votes + (harmony.minor ? 1 : -1));
    if (harmony.minor) continue;
    const sevenths = seventhVotes.get(harmony.root) ?? 0;
    seventhVotes.set(harmony.root, sevenths + (harmony.seventh ? 1 : -1));
  }
  for (const [beat, harmony] of harmonies) {
    if (harmony && isRiffChord(beat)) {
      // It only becomes a full chord next to the one it is part of.
      harmony.minor = beat.voice.beats
        .filter((other) => harmonies.has(other) && !isRiffChord(other))
        .map((other) => harmonies.get(other))
        .find((other) => other?.root === harmony.root)?.minor;
      continue;
    }
    const votes = harmony && minorVotes.get(harmony.root);
    // Take the third from the rest of the song, or leave the chord as written.
    if (harmony?.minor === undefined && votes) harmony!.minor = votes > 0;
  }
  // A seventh stays where the song uses it for most chords on that root, on every strum in the bar.
  const inBar = new Map(
    [...harmonies].map(([beat, harmony]) => [
      harmony,
      harmony?.minor === false &&
        (seventhVotes.get(harmony.root) ?? 0) >= 0 &&
        beat.voice.beats.some((other) => {
          const name = harmonies.get(other);
          return name?.root === harmony.root && name.seventh;
        }),
    ]),
  );
  for (const [harmony, seventh] of inBar)
    if (harmony) harmony.seventh = seventh;
  return harmonies;
}

/** Seconds a player needs before the next chord. */
const fastestChange = { 1: 0.9, 2: 0.45 };

function ticksPerSecond(bar: model.MasterBar) {
  let from: model.MasterBar | null = bar;
  while (from && !from.tempoAutomations.length) from = from.previousMasterBar;
  return ((from?.tempoAutomations.at(-1)?.value ?? bar.score.tempo) * 960) / 60;
}

const startOf = (beat: model.Beat) =>
  beat.voice.bar.masterBar.start + beat.displayStart;

const topOf = (beat: model.Beat) =>
  Math.max(...beat.notes.filter(isPitched).map((note) => note.realValue));

/**
 * Finds the lines of strums whose top notes make a tune: at least two steps in a row, and the small leaps joined to them.
 * Other strums of the same chord in the bar belong to the line, so that one chord keeps one grip.
 */
function findTuneLines(
  voices: model.Voice[],
  strums: Set<model.Beat>,
  harmonies: Map<model.Beat, Harmony | undefined>,
) {
  const lines: model.Beat[][] = [];
  const byVoice = new Map<number, model.Beat[]>();
  for (const voice of voices)
    for (const beat of voice.beats) {
      if (
        beat.graceType !== model.GraceType.None ||
        !beat.notes.some((note) => isPitched(note) && !note.isTieDestination)
      )
        continue;
      const attacks = byVoice.get(voice.index) ?? [];
      attacks.push(beat);
      byVoice.set(voice.index, attacks);
    }
  const nameOf = (beat: model.Beat) => {
    const harmony = harmonies.get(beat);
    return harmony && harmonyKey(harmony);
  };
  for (const attacks of byVoice.values()) {
    // Attacks a half note or a second apart are a chord progression, not a tune.
    const moves = attacks.slice(1).map((beat, i) => {
      const gap = startOf(beat) - startOf(attacks[i]);
      return gap < Math.min(1920, ticksPerSecond(beat.voice.bar.masterBar))
        ? Math.abs(topOf(beat) - topOf(attacks[i]))
        : 0;
    });
    const isStep = (i: number) => moves[i] === 1 || moves[i] === 2;
    for (let from = 0; from < moves.length; from++) {
      let to = from;
      while (moves[to] && moves[to] <= 4) to++;
      if (to === from) continue;
      const line = attacks.slice(from, to + 1);
      const steps = line.some(
        (_, i) => i + 1 < to - from && isStep(from + i) && isStep(from + i + 1),
      );
      if (steps) {
        const members = line.filter((beat) => strums.has(beat));
        lines.push([
          ...new Set(
            members.flatMap((beat) => [
              beat,
              ...beat.voice.beats.filter(
                (other) =>
                  strums.has(other) &&
                  nameOf(other) &&
                  nameOf(other) === nameOf(beat),
              ),
            ]),
          ),
        ]);
      }
      from = to;
    }
  }
  return lines;
}

/** Finds short chords off the strong beats that a player can skip, because the chord before them returns. */
function findPassingChords(
  strums: Set<model.Beat>,
  harmonies: Map<model.Beat, Harmony | undefined>,
  tune: Set<model.Beat>,
  level: 1 | 2,
) {
  const nameOf = (beat: model.Beat) => {
    const harmony = harmonies.get(beat);
    return harmony
      ? harmonyKey(harmony)
      : beat.notes.map(({ string, fret }) => `${string}.${fret}`).join();
  };
  const runs: model.Beat[][] = [];
  for (const beat of [...strums].sort(
    (a, b) => a.voice.index - b.voice.index || startOf(a) - startOf(b),
  )) {
    const run = runs.at(-1);
    if (
      run?.[0].voice.index === beat.voice.index &&
      nameOf(run[0]) === nameOf(beat)
    )
      run.push(beat);
    else runs.push([beat]);
  }
  const passing = new Map<model.Beat, model.Beat>();
  let kept = runs[0];
  for (const [i, run] of runs.entries()) {
    const [first] = run;
    const next = runs[i + 1]?.[0];
    const { bar, beats } = first.voice;
    const { masterBar } = bar;
    const from = beats.indexOf(first);
    const before = beats[from - 1];
    const length = (next ? startOf(next) : Infinity) - startOf(first);
    const sounding = run.reduce((sum, beat) => sum + beat.displayDuration, 0);
    if (
      kept !== run &&
      kept.includes(before) &&
      // A rest after it leaves time to change, and often makes it part of the riff.
      length === sounding &&
      length < fastestChange[level] * ticksPerSecond(masterBar) &&
      next &&
      nameOf(next) === nameOf(kept[0]) &&
      length <=
        Math.max(
          startOf(first) - startOf(kept[0]),
          (runs[i + 2] ? startOf(runs[i + 2][0]) : Infinity) - startOf(next),
        ) &&
      run.every(
        (beat, j) =>
          beat === beats[from + j] &&
          beat.displayStart % (masterBar.calculateDuration() / 2),
      ) &&
      !run.some((beat) => tune.has(beat)) &&
      ![kept[0], first].some(isRiffChord)
    ) {
      for (const [j, beat] of run.entries())
        passing.set(beat, run[j - 1] ?? before);
      kept.push(...run);
    } else kept = run;
  }
  return passing;
}

/** Every note the hand holds for a chord in this bar, since a strum can hit only some of the strings. */
function gripOf(
  strum: model.Beat,
  harmonies: Map<model.Beat, Harmony | undefined>,
) {
  const name = harmonies.get(strum);
  if (!name) return strum.notes.filter(isPitched);
  return strum.voice.beats
    .filter((beat) => {
      const other = harmonies.get(beat);
      return other && harmonyKey(other) === harmonyKey(name);
    })
    .flatMap(({ notes }) => notes.filter(isPitched));
}

/** The part of a new shape for a strum that hits only the low or high strings of a fuller one in its bar. */
function findPartialShape(
  strum: model.Beat,
  frets: Frets,
  harmonies: Map<model.Beat, Harmony | undefined>,
): Frets {
  const name = harmonies.get(strum);
  if (!name) return frets;
  const stringsOf = (beat: model.Beat) =>
    beat.notes
      .filter(isPitched)
      .map(({ string }) => string)
      .sort((a, b) => a - b);
  const own = stringsOf(strum);
  const [full] = strum.voice.beats
    .filter((beat) => {
      const other = harmonies.get(beat);
      return other && harmonyKey(other) === harmonyKey(name);
    })
    .map(stringsOf)
    .sort((a, b) => b.length - a.length);
  const used = frets.flatMap((fret, i) => (fret === null ? [] : [i]));
  const size = Math.min(own.length, used.length - 1);
  if (own.length >= full.length || size < 3) return frets;
  let kept: number[];
  if (own.join() === full.slice(0, own.length).join())
    kept = used.slice(0, size);
  else if (own.join() === full.slice(-own.length).join())
    kept = used.slice(-size);
  else return frets;
  return frets.map((fret, i) => (kept.includes(i) ? fret : null));
}

/** How many semitones a note is above the chord's root. */
function chordStep(note: model.Note, { root }: Harmony) {
  const { capo, tuning } = note.beat.voice.bar.staff;
  const pitch = tuning[tuning.length - note.string] + capo + note.fret;
  return (pitch - root + 12) % 12;
}

/** Picked notes that belong to the grip strummed around them, with that strum. */
function findGripNotes(
  strums: Set<model.Beat>,
  harmonies: Map<model.Beat, Harmony | undefined>,
) {
  const owners = new Map<model.Beat, model.Beat>();
  const strummed = new Set([...strums].map(({ voice }) => voice));
  for (const { beats } of strummed) {
    const insideLink = findBeatsInsideLinks(
      beats.flatMap(({ notes }) => notes),
    );
    for (const [i, beat] of beats.entries()) {
      if (
        strums.has(beat) ||
        !beat.notes.length ||
        beat.graceType !== model.GraceType.None ||
        beat.hasWhammyBar ||
        insideLink.has(beat) ||
        !beat.notes.every(
          (note) =>
            isPitched(note) &&
            isPlainNote(note) &&
            !note.tieOrigin &&
            !note.tieDestination,
        )
      )
        continue;
      const isStrum = (other: model.Beat) => strums.has(other);
      const owner = [
        beats.slice(0, i).reverse().find(isStrum),
        beats.slice(i + 1).find(isStrum),
      ].find((strum) => {
        const harmony = strum && harmonies.get(strum);
        if (!harmony) return false;
        const grip = gripOf(strum, harmonies);
        const lowest = Math.min(...grip.map(({ realValue }) => realValue));
        return beat.notes.every(
          (note) =>
            grip.some(
              ({ string, fret }) =>
                string === note.string && fret === note.fret,
            ) ||
            // An alternating bass plays the root and fifth under the strum.
            (note.realValue < lowest &&
              [0, 7].includes(chordStep(note, harmony))),
        );
      });
      if (owner) owners.set(beat, owner);
    }
  }
  return owners;
}

/** Whether the picked notes nearest to this beat go somewhere else, as in a bass line. */
function isMovingLine(beat: model.Beat, strums: Set<model.Beat>) {
  const lowest = ({ notes }: model.Beat) =>
    Math.min(...notes.map(({ realValue }) => realValue));
  return (["previousBeat", "nextBeat"] as const).some((direction) => {
    let other = beat[direction];
    while (other && (strums.has(other) || !other.notes.some(isPitched)))
      other = other[direction];
    return (
      other &&
      Math.abs(other.voice.bar.index - beat.voice.bar.index) <= 1 &&
      lowest(other) !== lowest(beat)
    );
  });
}

/** Finds a grip's picked notes in its new shape. Only part of a strum, or a bass note outside a line, may change octave. */
function placeInShape(
  beat: model.Beat,
  owner: model.Beat,
  { frets }: Target,
  capo: number,
  strums: Set<model.Beat>,
) {
  const { staff } = beat.voice.bar;
  const placed = new Map<model.Note, Position>();
  const used = new Set<number>();
  const gripPitches = owner.notes
    .filter(isPitched)
    .map(({ realValue }) => realValue)
    .sort((a, b) => a - b);
  const moving = isMovingLine(beat, strums);
  for (const note of beat.notes) {
    const mayMove =
      beat.notes.length > 1 || (!moving && note.realValue <= gripPitches[1]);
    const [best] = frets
      .flatMap((fret, i) => {
        if (fret === null || used.has(i)) return [];
        const pitch = staff.tuning[staff.tuning.length - 1 - i] + capo + fret;
        const distance = Math.abs(
          pitch -
            staff.tuning[staff.tuning.length - note.string] -
            staff.capo -
            note.fret,
        );
        return distance % 12 || (distance && !mayMove)
          ? []
          : [{ i, fret, distance }];
      })
      .sort((a, b) => a.distance - b.distance);
    if (!best) return;
    used.add(best.i);
    placed.set(note, {
      string: best.i + 1,
      fret: best.fret,
      key: `${staff.index}:${best.i + 1}`,
    });
  }
  return placed;
}

/** Moves the picked notes for a new capo, or returns false if one has nowhere to go. */
function movePicked(
  staff: model.Staff,
  skipped: { has(beat: model.Beat): boolean },
  capo: number,
): Map<model.Note, Position> | undefined {
  const moved = new Map<model.Note, Position>();
  const delta = capo - staff.capo;
  if (!delta) return moved;
  const notes = staff.bars
    .flatMap((bar) => bar.voices)
    .flatMap((voice) => voice.beats)
    .flatMap((beat) => beat.notes);
  const taken = new Set<string>();
  const slot = (note: model.Note, string: number) =>
    `${note.beat.absolutePlaybackStart}:${string}`;
  const attacks = readAttacks(notes, new Set()).filter(
    (attack) => !skipped.has(attack.notes[0].beat),
  );
  // Notes that can stay on their string claim it first.
  attacks.sort(
    (a, b) => Number(a.original.fret < delta) - Number(b.original.fret < delta),
  );
  for (const attack of attacks) {
    const { string, fret } = attack.original;
    if (attack.notes[0].isDead) {
      for (const note of attack.notes) taken.add(slot(note, string));
      continue;
    }
    if (attack.notes.some((note) => note.isHarmonic)) return;
    const pitch = staff.tuning[staff.tuning.length - string] + fret;
    let next: Position | undefined;
    for (let to = 1; to <= staff.tuning.length; to++) {
      if ((attack.fixed || attack.chord) && to !== string) continue;
      const toFret = pitch - staff.tuning[staff.tuning.length - to] - delta;
      if (
        toFret < 0 ||
        toFret + capo > 24 ||
        attack.notes.some((note) => taken.has(slot(note, to)))
      )
        continue;
      if (
        to === string ||
        !next ||
        (next.string !== string && toFret < next.fret)
      )
        next = { string: to, fret: toFret, key: `${staff.index}:${to}` };
      if (to === string) break;
    }
    if (!next) return;
    for (const note of attack.notes) {
      taken.add(slot(note, next.string));
      moved.set(note, next);
    }
  }
  return moved;
}

const toFingering = (frets: Frets) =>
  frets.flatMap((fret, i) =>
    fret === null ? [] : [{ string: i + 1, fret, isDead: false }],
  );

/** How many frets apart the hand has to reach, ignoring open strings. */
function handSpan(frets: Frets) {
  const fretted = frets.filter((fret) => fret).map(Number);
  return fretted.length ? Math.max(...fretted) - Math.min(...fretted) : 0;
}

function planStaff(
  staff: model.Staff,
  strums: Set<model.Beat>,
  capo: number,
  level: 1 | 2,
  harmonies: Map<model.Beat, Harmony | undefined>,
  heldBeats: Map<model.Beat, model.Beat | undefined>,
  gripNotes: Map<model.Beat, model.Beat>,
  tuneLines: model.Beat[][],
) {
  const shapes = findShapes(staff, capo, level);
  const tune = new Set<model.Beat>();
  const shapeOf = (beat: model.Beat) => {
    const harmony = harmonies.get(beat);
    if (!harmony || tune.has(beat)) return;
    const plain = shapes.get(harmonyKey({ ...harmony, seventh: false }));
    return (
      shapes.get(harmonyKey(harmony)) ??
      (plain && { ...plain, substitute: true })
    );
  };
  // A line only moves to new shapes when each of them has its tune note on top.
  for (const line of tuneLines) {
    const keepsTop = line.every((beat) => {
      const top = toFingering(shapeOf(beat)?.frets ?? []).at(-1);
      return (
        top &&
        staff.tuning[staff.tuning.length - top.string] + capo + top.fret ===
          topOf(beat)
      );
    });
    if (!keepsTop) for (const beat of line) tune.add(beat);
  }
  const staysWritten = (beat: model.Beat) =>
    tune.has(beat) || harmonies.get(beat)?.minor === undefined;
  const placed = new Map<model.Beat, Map<model.Note, Position>>();
  for (const [beat, owner] of gripNotes) {
    const shape = shapeOf(owner);
    const positions = shape && placeInShape(beat, owner, shape, capo, strums);
    if (positions) placed.set(beat, positions);
  }
  const picked = movePicked(
    staff,
    { has: (beat) => strums.has(beat) || placed.has(beat) },
    capo,
  );
  if (!picked) return;
  const targets = new Map<model.Beat, Target>();
  let cost = 0;
  let strummed = 0;
  for (const beat of strums) {
    const held = heldBeats.get(beat);
    if (held) {
      targets.set(beat, targets.get(held)!);
      continue;
    }
    strummed++;
    const shape = shapeOf(beat);
    const own = staff.tuning.map((): number | null => null);
    for (const note of beat.notes.filter(isPitched))
      own[note.string - 1] = note.fret + staff.capo - capo;
    const notes = toFingering(own);
    const grip = new Map(
      gripOf(beat, harmonies).map(({ string, fret }) => [
        string,
        { string, fret: fret + staff.capo - capo, isDead: false },
      ]),
    );
    for (const note of notes) grip.set(note.string, note);
    const reachable = own.every((fret) => fret === null || fret >= 0);
    // Swapping one chord away from what the hand plays around it would add a jump.
    const nearby = (followsShape: boolean) =>
      beat.voice.beats
        .filter((other) => !strums.has(other) || staysWritten(other))
        .flatMap((other) =>
          other.notes
            .filter(isPitched)
            .map(
              (note) =>
                (followsShape && placed.get(other)?.get(note)?.fret) ||
                (picked.get(note)?.fret ?? note.fret + staff.capo - capo),
            ),
        );
    // An open bass string can ring under a barre.
    const barred = notes.filter(({ fret }, i) => i || fret);
    const easy =
      reachable &&
      (hasEasyFingering(staff, [...grip.values()], level) ||
        isBarreShape(staff, barred, level));
    const chordsNearby = beat.voice.beats
      .filter((other) => strums.has(other) && staysWritten(other))
      .flatMap(({ notes }) => notes.filter(isPitched))
      .map(({ fret }) => fret + staff.capo - capo);
    const jumps = (frets: Frets, around: Frets) =>
      handSpan([...frets, ...around]) >
      Math.max(3, handSpan([...own, ...around]));
    // Intermediate can hold an easy grip as written, so its picked notes don't pull it into a shape.
    if (
      shape &&
      !(easy
        ? handSpan([...shape.frets, ...nearby(level === 1)]) >
          Math.max(3, handSpan([...own, ...nearby(false)]))
        : jumps(shape.frets, chordsNearby))
    ) {
      targets.set(beat, shape);
      cost += shape.substitute ? 0.5 : 0;
      continue;
    }
    const harmony = harmonies.get(beat);
    const small =
      harmony &&
      !shape &&
      !easy &&
      !tune.has(beat) &&
      // An open bass string rings under the grip without a finger, and three high strings would lose it.
      !(level === 2 && notes[0]?.fret === 0) &&
      findSmallShape(staff, capo, harmony);
    if (small && !jumps(small.frets, nearby(false))) {
      targets.set(beat, small);
      cost += 1.5;
      continue;
    }
    if (!reachable) return;
    targets.set(beat, { frets: own, name: undefined });
    if (isBarreShape(staff, notes, level)) continue;
    cost += easy ? 1 : 4;
  }
  const changes = [...targets.values()].filter(
    ({ frets }, i, all) => frets.join() !== all[i - 1]?.frets.join(),
  );
  const barres = changes.filter(({ frets }) =>
    isBarreShape(staff, toFingering(frets), level),
  );
  // Intermediate can hold barres, but not through most of a song.
  const tiring = changes.length >= 4 && barres.length > changes.length * 0.6;
  for (const [beat, positions] of placed) {
    const owner = gripNotes.get(beat)!;
    if (targets.get(owner)!.name === undefined) {
      // The strum stayed as written, so its picked notes do too.
      for (const [note, position] of positions) {
        const fret = note.fret + staff.capo - capo;
        if (fret < 0) return;
        Object.assign(position, { string: note.string, fret });
      }
    }
    for (const [note, position] of positions) picked.set(note, position);
  }
  // Moving the capo has to earn its place, and a low one is easier to live with.
  const capoCost = capo === staff.capo ? 0 : 0.2 + capo * 0.02;
  return {
    capo,
    targets,
    picked,
    cost: cost / strummed + capoCost + (tiring ? 0.5 : 0),
  };
}

const noteValues: [ticks: number, duration: model.Duration, dots: number][] = [
  [3840, model.Duration.Whole, 0],
  [2880, model.Duration.Half, 1],
  [1920, model.Duration.Half, 0],
  [1440, model.Duration.Quarter, 1],
  [960, model.Duration.Quarter, 0],
  [720, model.Duration.Eighth, 1],
  [480, model.Duration.Eighth, 0],
  [240, model.Duration.Sixteenth, 0],
];

/** Splits a length into note values, or returns undefined if none fit. */
function splitLength(ticks: number) {
  const pieces: typeof noteValues = [];
  for (const value of noteValues) {
    while (ticks >= value[0]) {
      pieces.push(value);
      ticks -= value[0];
    }
  }
  return ticks ? undefined : pieces;
}

function setShape(beat: model.Beat, { frets }: Target, tiedTo?: model.Beat) {
  const old = beat.notes[0] ?? tiedTo!.notes[0];
  const { dynamics } = old;
  const accentuated = tiedTo ? model.AccentuationType.None : old.accentuated;
  for (const note of [...beat.notes]) beat.removeNote(note);
  for (const [i, fret] of frets.entries()) {
    if (fret === null) continue;
    const note = new model.Note();
    note.string = i + 1;
    note.fret = fret;
    note.dynamics = dynamics;
    note.accentuated = accentuated;
    beat.addNote(note);
    if (!tiedTo) continue;
    const origin = tiedTo.notes.find(({ string }) => string === i + 1)!;
    note.isTieDestination = true;
    note.tieOrigin = origin;
    origin.tieDestination = note;
  }
  beat.barreShape = model.BarreShape.None;
  beat.barreFret = -1;
}

function labelChord(beat: model.Beat, name: string) {
  const label = new model.Chord();
  label.name = name;
  label.showDiagram = false;
  label.showFingering = false;
  beat.chordId = label.uniqueId;
  beat.voice.bar.staff.addChord(beat.chordId, label);
}

/** A muted hit that nothing is tied to, so a held chord can cover it. */
const isLooseHit = (beat: model.Beat) =>
  isMutedHit(beat) && beat.notes.every((note) => !note.tieDestination);

/** Finds the last beat that one held strum can cover. */
function findRunEnd(
  beats: model.Beat[],
  start: number,
  targets: Map<model.Beat, Target>,
) {
  const key = targets.get(beats[start])!.frets.join();
  let end = start;
  for (let i = start + 1; i < beats.length; i++) {
    const beat = beats[i];
    if (beat.automations.length || beat.fermata) break;
    if (targets.get(beat)?.frets.join() === key || isLooseHit(beat)) end = i;
    // A rest is only covered when the same chord returns after it.
    else if (!beat.isRest) break;
  }
  return end;
}

export const onsetKey = ({ voice, displayStart }: model.Beat) =>
  [voice.bar.staff.index, voice.index, voice.bar.index, displayStart].join(":");

/** Swaps strummed chords for basic shapes. With `oneStrum`, holds one strum until the chord or bar changes. */
export function easeChords(
  track: model.Track,
  level: 1 | 2,
  oneStrum: boolean,
) {
  let chordsSwapped = 0;
  let strumsJoined = 0;
  const chordOnsets = new Set<string>();
  const gripOnsets = new Set<string>();
  for (const staff of track.staves) {
    if (!staff.isStringed || staff.isPercussion) continue;
    const voices = staff.bars.flatMap((bar) => bar.voices);
    const strums = findStrums(voices.flatMap((voice) => voice.beats));
    if (![...strums].some((beat) => !heldFrom(beat))) continue;
    const harmonies = nameHarmonies(strums);
    const tuneLines = findTuneLines(voices, strums, harmonies);
    const passing = findPassingChords(
      strums,
      harmonies,
      new Set(tuneLines.flat()),
      level,
    );
    const heldBeats = new Map(
      [...strums].map((beat) => [beat, passing.get(beat) ?? heldFrom(beat)]),
    );
    const gripNotes = findGripNotes(strums, harmonies);
    const plan = [...new Set([staff.capo, 0, 1, 2, 3, 4, 5])]
      .flatMap(
        (capo) =>
          planStaff(
            staff,
            strums,
            capo,
            level,
            harmonies,
            heldBeats,
            gripNotes,
            tuneLines,
          ) ?? [],
      )
      .reduce((a, b) => (b.cost < a.cost ? b : a));
    const { targets } = plan;
    if (!oneStrum)
      for (const [beat, target] of targets) {
        const held = heldBeats.get(beat);
        if (held) targets.set(beat, targets.get(held)!);
        else if (target.name !== undefined)
          targets.set(beat, {
            ...target,
            frets: findPartialShape(beat, target.frets, harmonies),
          });
      }

    const capoChanged = plan.capo !== staff.capo;
    const swapped = new Set(
      [...strums].filter((beat) => {
        const pitched = beat.notes.filter(isPitched);
        const { frets } = targets.get(beat)!;
        return (
          capoChanged ||
          pitched.length !== frets.filter((fret) => fret !== null).length ||
          pitched.some(({ string, fret }) => frets[string - 1] !== fret)
        );
      }),
    );
    for (const [note, { string, fret }] of plan.picked) {
      note.string = string;
      note.fret = fret;
      note.leftHandFinger = model.Fingers.Unknown;
      note.rightHandFinger = model.Fingers.Unknown;
    }
    staff.capo = plan.capo;

    for (const beat of strums) chordOnsets.add(onsetKey(beat));
    for (const beat of gripNotes.keys()) gripOnsets.add(onsetKey(beat));
    const lastPiece = new Map<model.Beat, model.Beat>();
    let lastName: string | undefined;
    for (const { beats, bar } of voices) {
      const joinable =
        oneStrum &&
        beats.every(
          (beat) =>
            beat.graceType === model.GraceType.None &&
            beat.overrideDisplayDuration === undefined,
        );
      const swing =
        bar.masterBar.tripletFeel !== model.TripletFeel.NoTripletFeel;
      for (let i = 0; i < beats.length; i++) {
        const beat = beats[i];
        const target = targets.get(beat);
        if (!target) {
          if (capoChanged && beat.chord) labelChord(beat, beat.chord.name);
          continue;
        }
        let run = beats.slice(
          i,
          (joinable ? findRunEnd(beats, i, targets) : i) + 1,
        );
        let pieces: typeof noteValues | undefined;
        // Triplets and swing may only line up with the beat again earlier in the run.
        for (; run.length > 1; run = run.slice(0, -1)) {
          const length = run.reduce(
            (sum, part) => sum + part.displayDuration,
            0,
          );
          if (swing && (beat.displayStart % 960 || length % 960)) continue;
          pieces = splitLength(length);
          if (pieces) break;
        }

        const held = heldBeats.get(beat);
        const { name } = target;
        if (!held) {
          if (swapped.has(beat)) chordsSwapped++;
          if (name && (name !== lastName || beat.chord)) labelChord(beat, name);
          else if (capoChanged && beat.chord) labelChord(beat, beat.chord.name);
          lastName = name;
        } else {
          if (passing.has(beat)) chordsSwapped++;
          beat.chordId = null;
        }
        setShape(beat, target, held && lastPiece.get(held));
        if (level === 1) {
          beat.brushType = model.BrushType.None;
          beat.pickStroke = model.PickStroke.None;
        }
        lastPiece.set(beat, beat);
        if (!pieces) continue;

        const rest = run.slice(1);
        for (const part of rest) {
          if (part.notes.some((note) => !note.isTieDestination)) strumsJoined++;
          beat.text ??= part.text;
          part.lyrics?.forEach((words, line) => {
            beat.lyrics ??= [];
            beat.lyrics[line] = [beat.lyrics[line], words]
              .filter(Boolean)
              .join(" ");
          });
        }
        const parts = pieces.map(([, duration, dots], index) => {
          const part = index ? new model.Beat() : beat;
          part.duration = duration;
          part.dots = dots;
          part.tupletNumerator = -1;
          part.tupletDenominator = -1;
          part.voice = beat.voice;
          return part;
        });
        for (let part = 1; part < parts.length; part++)
          setShape(parts[part], target, parts[part - 1]);
        beats.splice(i, run.length, ...parts);
        for (const part of run) lastPiece.set(part, parts.at(-1)!);
        i += parts.length - 1;
      }
    }
    const used = new Set(
      voices.flatMap((voice) => voice.beats.map((beat) => beat.chordId)),
    );
    for (const id of [...(staff.chords?.keys() ?? [])])
      if (!used.has(id)) staff.chords!.delete(id);
  }
  return { chordsSwapped, strumsJoined, chordOnsets, gripOnsets };
}

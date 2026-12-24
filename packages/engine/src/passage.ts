import { model } from "@coderline/alphatab";

const quarterTicks = 960;

// Shapes are written from the low E string to the high E string.
export const difficultyProfiles = {
  1: {
    fretSpan: 3,
    notesPerSecond: 5,
    chordSize: 3,
    chordFingers: 3,
    positionShifts: 1,
    barreWidth: 0,
    barreShapes: false,
    shortestAttackTicks: quarterTicks / 2,
  },
  2: {
    fretSpan: 4,
    notesPerSecond: 9,
    chordSize: 4,
    chordFingers: 4,
    positionShifts: 3,
    barreWidth: 3,
    barreShapes: true,
    shortestAttackTicks: quarterTicks / 4,
  },
} as const;

/**
 * The busiest passage each technique still fits, in movements per second for Beginner and Intermediate.
 * Strum arrows, let ring and staccato aren't listed because they don't make a passage harder.
 */
const techniqueLimits: Record<string, readonly [number, number]> = {
  "hammer-on": [3, 8],
  "pull-off": [3, 8],
  slide: [3, 8],
  vibrato: [3, 8],
  grace: [2, 6],
  bend: [2, 5],
  harmonic: [2, 5],
  "dead note": [3, 9],
  "ghost note": [3, 9],
  "palm mute": [3, 9],
  golpe: [2, 5],
  "wah pedal": [2, 5],
  "volume swell": [2, 5],
  ornament: [1, 4],
  trill: [1, 4],
  tremolo: [1, 4],
  rasgueado: [1, 4],
  tap: [1, 4],
  slap: [1, 4],
  pop: [1, 4],
  "unassigned note": [0, 0],
};
// These change how a note is played, or replace a pick stroke, so they don't add a movement of their own.
const noExtraMovement = new Set([
  "hammer-on",
  "pull-off",
  "slide",
  "dead note",
  "ghost note",
  "palm mute",
]);

/** The share of played bars that can be above a level before the whole track is. */
const hardBarShare = 0.05;

export function beatTechniques(beat: model.Beat) {
  return {
    grace: beat.graceType !== model.GraceType.None,
    vibrato: beat.vibrato !== model.VibratoType.None,
    bend: beat.hasWhammyBar,
    "let ring": beat.isLetRing,
    "palm mute": beat.isPalmMute,
    brush: beat.brushType !== model.BrushType.None,
    tremolo: beat.isTremolo,
    rasgueado: beat.hasRasgueado,
    tap: beat.tap,
    slap: beat.slap || beat.deadSlapped,
    pop: beat.pop,
    golpe: beat.golpe !== model.GolpeType.None,
    "wah pedal": beat.wahPedal !== model.WahPedal.None,
    "volume swell": beat.fade !== model.FadeType.None,
  };
}

export function noteTechniques(note: model.Note) {
  return {
    "hammer-on":
      note.hammerPullDestination !== null &&
      note.hammerPullDestination.fret > note.fret,
    "pull-off":
      note.hammerPullDestination !== null &&
      note.hammerPullDestination.fret <= note.fret,
    slide:
      note.slideInType !== model.SlideInType.None ||
      note.slideOutType !== model.SlideOutType.None,
    vibrato: note.vibrato !== model.VibratoType.None,
    bend: note.hasBend,
    harmonic: note.isHarmonic,
    trill: note.isTrill,
    ornament: note.ornament !== model.NoteOrnament.None,
    "ghost note": note.isGhost,
    "dead note": note.isDead,
    "let ring": note.isLetRing,
    "palm mute": note.isPalmMute,
    staccato: note.isStaccato,
    tap: note.isLeftHandTapped,
    "unassigned note": !note.isStringed,
  };
}

export function barreWidth(beat: model.Beat) {
  const stringCount = beat.voice.bar.staff.tuning.length;
  let width = 0;
  if (beat.barreShape === model.BarreShape.Full) width = stringCount;
  if (beat.barreShape === model.BarreShape.Half) {
    width = Math.ceil(stringCount / 2);
  }
  const chord = beat.chord;
  if (chord) {
    for (const fret of chord.barreFrets) {
      const first = chord.strings.indexOf(fret);
      const last = chord.strings.lastIndexOf(fret);
      if (first < last) width = Math.max(width, last - first + 1);
    }
  }
  return width;
}

/** Tells a chord held as one shape from picked notes: four notes at once, or three on neighboring strings. */
export function isChordShape(beat: model.Beat) {
  if (beat.graceType !== model.GraceType.None) return false;
  return isShapeOnStrings(
    beat.notes.filter((note) => note.isStringed).map((note) => note.string),
  );
}

export function isShapeOnStrings(strings: number[]) {
  return (
    strings.length >= 4 ||
    (strings.length === 3 && Math.max(...strings) - Math.min(...strings) === 2)
  );
}

// E, Em, E7, Em7, A, Am, A7 and Am7, as frets above the barre from the low string to the high one.
const barreShapes = [
  "022100",
  "022000",
  "020100",
  "020000",
  "002220",
  "002210",
  "002020",
  "002010",
];

type Fingering = readonly { string: number; fret: number; isDead: boolean }[];

/** Whether the level allows barres and these notes fit an E or A shape held behind one. */
export function isBarreShape(
  staff: model.Staff,
  notes: Fingering,
  level: 1 | 2,
) {
  const standard = [64, 59, 55, 50, 45, 40];
  const pitched = notes.filter(({ isDead }) => !isDead);
  return (
    difficultyProfiles[level].barreShapes &&
    staff.tuning.length === standard.length &&
    staff.tuning.every(
      (pitch, i) => pitch - standard[i] === staff.tuning[0] - standard[0],
    ) &&
    isShapeOnStrings(pitched.map(({ string }) => string)) &&
    barreShapes.some((shape) => {
      const barres = pitched.map(
        ({ string, fret }) => fret - Number(shape[string - 1]),
      );
      return barres[0] > 0 && barres.every((fret) => fret === barres[0]);
    })
  );
}

/** Whether a marked barre is wider than the level allows and isn't part of an allowed shape. */
export function isHardBarre(beat: model.Beat, level: 1 | 2) {
  const { staff } = beat.voice.bar;
  const width = barreWidth(beat);
  return (
    (width === staff.tuning.length ||
      width > difficultyProfiles[level].barreWidth) &&
    !isBarreShape(staff, beat.notes, level)
  );
}

/** Open and muted strings take no finger, so a full strum can be easier than part of it. */
export function hasEasyFingering(
  staff: model.Staff,
  notes: Fingering,
  level: 1 | 2,
) {
  const fretted = notes.filter(({ fret, isDead }) => !isDead && fret > 0);
  if (
    fretted.length <= difficultyProfiles[level].chordFingers ||
    isBarreShape(staff, notes, level)
  )
    return true;
  // G with both treble strings fretted needs four fingers but is taught as a first chord.
  return (
    staff.tuning.join(",") === "64,59,55,50,45,40" &&
    notes.length === 6 &&
    [...notes]
      .sort((a, b) => a.string - b.string)
      .map(({ fret }) => fret)
      .join("") === "320033"
  );
}

export function isEasyChord(beat: model.Beat, level: 1 | 2) {
  return (
    isChordShape(beat) &&
    (barreWidth(beat) === 0 ||
      isBarreShape(beat.voice.bar.staff, beat.notes, level)) &&
    beat.notes.every((note) => note.isStringed && !note.isTieDestination) &&
    hasEasyFingering(beat.voice.bar.staff, beat.notes, level)
  );
}

export function isLightFourNoteVoicing(
  notes: readonly { staff: model.Staff; string: number; fret: number }[],
) {
  return (
    notes.length === 4 &&
    notes.every(
      ({ staff, string, fret }) =>
        staff === notes[0].staff &&
        string > 0 &&
        string <= staff.tuning.length &&
        fret >= 0,
    ) &&
    new Set(notes.map(({ string }) => string)).size === 4 &&
    notes.filter(({ fret }) => fret > 0).length <= 2
  );
}

function attackTicks(beat: model.Beat) {
  if (beat.graceType !== model.GraceType.None) return beat.playbackDuration;
  // Strip dots to measure the subdivision while retaining any tuplet ratio.
  return beat.displayDuration / (2 - 0.5 ** beat.dots);
}

export function noteEnd(note: model.Note) {
  const beat = note.beat;
  const start = beat.absolutePlaybackStart;
  const end = start + beat.playbackDuration;
  if (note.isStaccato) return start + beat.playbackDuration / 2;
  if (!note.isLetRing || !note.isStringed || note.isDead || note.isPalmMute) {
    return end;
  }
  const limit = start + beat.voice.bar.masterBar.calculateDuration();
  let sustainedUntil = end;
  for (
    let next = beat.nextBeat;
    next && sustainedUntil < limit;
    next = next.nextBeat
  ) {
    if (next.isRest || next.hasNoteOnString(note.string)) break;
    sustainedUntil = Math.min(
      limit,
      next.absolutePlaybackStart + next.playbackDuration,
    );
  }
  return sustainedUntil;
}

/** The end of a note including its later ties, which keep sounding under other beats. */
function tiedEnd(note: model.Note) {
  let end = noteEnd(note);
  for (let next = note.tieDestination; next; next = next.tieDestination)
    end = Math.max(end, noteEnd(next));
  return end;
}

/** The lowest frets where the index finger can sit while a four-fret hand reaches every note. */
export type HandRange = { low: number; high: number };

/** Narrows the hand range to the sounding frets, or starts a new one when the hand has to move. */
export function placeHand(
  previous: HandRange | undefined,
  lowest: number,
  highest: number,
) {
  // A wider stretch is anchored at its lowest fret and checked against the span limit.
  const low = Math.max(1, Math.min(lowest, highest - 3));
  if (!previous) return { hand: { low, high: lowest }, movement: 0 };
  const movement = Math.max(low - previous.high, previous.low - lowest, 0);
  return {
    hand: movement
      ? { low, high: lowest }
      : {
          low: Math.max(low, previous.low),
          high: Math.min(lowest, previous.high),
        },
    movement,
  };
}

function barMetrics() {
  return {
    fretSpan: 0,
    attacksPerQuarter: 0,
    chordSize: 0,
    chordSizeOutsideEasyShape: 0,
    positionShifts: 0,
    barreWidth: 0,
    fullBarre: false,
    hardBarreWidth: 0,
    onsets: 0,
    onsetsPerQuarter: 0,
    techniqueUses: 0,
    shortestAttackTicks: Infinity,
    shortestMelodyAttackTicks: Infinity,
    melodyCovered: false,
  };
}

/** Techniques on a beat that need a movement beyond playing its notes. */
function countMovements(beat: model.Beat) {
  const used = new Set(
    [beatTechniques(beat), ...beat.notes.map(noteTechniques)].flatMap((flags) =>
      Object.entries(flags).flatMap(([name, on]) => (on ? [name] : [])),
    ),
  );
  return [...used].filter(
    (name) => name in techniqueLimits && !noExtraMovement.has(name),
  ).length;
}

/** Each bar's speed: beats per second, its length, and how busy the hands are there and in the bars beside it. */
function measurePace(
  masterBars: model.MasterBar[],
  bars: ReturnType<typeof barMetrics>[],
) {
  // shortcut: a tempo change partway through a bar counts from the next bar, split the bar if songs need it.
  let tempo = masterBars[0]?.score.tempo ?? 120;
  const paces = masterBars.map((bar, index) => {
    const start = bar.tempoAutomations.find(
      ({ ratioPosition }) => ratioPosition === 0,
    );
    tempo = start?.value ?? tempo;
    const beatsPerSecond = tempo / 60;
    tempo = bar.tempoAutomations.at(-1)?.value ?? tempo;
    const { onsets, techniqueUses, positionShifts } = bars[index];
    return {
      beatsPerSecond,
      seconds: bar.calculateDuration() / quarterTicks / beatsPerSecond,
      movements: onsets + techniqueUses + positionShifts,
    };
  });
  return paces.map((pace, index) => {
    const nearby = paces.slice(Math.max(0, index - 1), index + 2);
    const total = (key: "movements" | "seconds") =>
      nearby.reduce((sum, other) => sum + other[key], 0);
    return {
      beatsPerSecond: pace.beatsPerSecond,
      movementsPerSecond: Math.max(
        pace.movements / pace.seconds,
        total("movements") / total("seconds"),
      ),
    };
  });
}

function measureTrack(
  track: model.Track,
  beginner = false,
  melody?: ReadonlySet<model.Note>,
) {
  const masterBars = track.score.masterBars;
  const bars = masterBars.map(barMetrics);
  const starts = new Map<number, model.Beat[]>();
  for (const bar of masterBars) starts.set(bar.start, []);
  for (const staff of track.staves) {
    if (!staff.isStringed || staff.isPercussion) continue;
    for (const bar of staff.bars) {
      for (const voice of bar.voices) {
        for (const beat of voice.beats) {
          if (beat.notes.length === 0 && !beat.deadSlapped) continue;
          const tick = beat.absolutePlaybackStart;
          const beats = starts.get(tick) ?? [];
          beats.push(beat);
          starts.set(tick, beats);
        }
      }
    }
  }

  const techniques = new Map<string, Set<number>>();
  function recordTechniques(flags: Record<string, boolean>, barNumber: number) {
    for (const [name, used] of Object.entries(flags)) {
      if (!used) continue;
      const locations = techniques.get(name) ?? new Set<number>();
      locations.add(barNumber);
      techniques.set(name, locations);
    }
  }

  const sounding = new Map<model.Note, number>();
  const easyChordOrigins = new WeakMap<model.Note, model.Beat>();
  let barIndex = 0;
  let hand: HandRange | undefined;
  let lastQuarter = -1;
  let quarterAttacks = 0;
  let quarterOnsets = 0;
  for (const [tick, beats] of [...starts].sort(([a], [b]) => a - b)) {
    while (masterBars[barIndex + 1]?.start <= tick) {
      barIndex++;
      hand = undefined;
      lastQuarter = -1;
    }
    const bar = bars[barIndex];
    const quarter = Math.max(
      0,
      Math.floor((tick - masterBars[barIndex].start) / quarterTicks),
    );
    if (quarter !== lastQuarter) {
      lastQuarter = quarter;
      quarterAttacks = 0;
      quarterOnsets = 0;
    }

    for (const [note, end] of sounding) {
      if (end <= tick) sounding.delete(note);
    }
    let frettedAttack = false;
    let hasAttack = false;
    for (const beat of beats) {
      const easyChord = isEasyChord(beat, beginner ? 1 : 2);
      const chordShape = isChordShape(beat);
      let chordCounted = false;
      recordTechniques(beatTechniques(beat), barIndex + 1);
      bar.techniqueUses += countMovements(beat);
      const width = barreWidth(beat);
      bar.barreWidth = Math.max(bar.barreWidth, width);
      bar.fullBarre ||=
        width > 0 && width === beat.voice.bar.staff.tuning.length;
      if (isHardBarre(beat, beginner ? 1 : 2))
        bar.hardBarreWidth = Math.max(bar.hardBarreWidth, width);
      for (const note of beat.notes) {
        const origin = easyChord
          ? beat
          : note.tieOrigin && easyChordOrigins.get(note.tieOrigin);
        if (origin) easyChordOrigins.set(note, origin);
        recordTechniques(noteTechniques(note), barIndex + 1);
        if (note.tieOrigin) sounding.delete(note.tieOrigin);
        const end = tiedEnd(note);
        if (end > tick) sounding.set(note, end);
        if (note.isTieDestination) continue;
        hasAttack = true;
        // One strum is one motion, however many strings it covers.
        if (!beginner && !chordCounted) quarterAttacks++;
        chordCounted = chordShape;
        const ticks = attackTicks(beat);
        bar.shortestAttackTicks = Math.min(bar.shortestAttackTicks, ticks);
        if (melody?.has(note) && !chordShape) {
          bar.shortestMelodyAttackTicks = Math.min(
            bar.shortestMelodyAttackTicks,
            ticks,
          );
        }
        frettedAttack ||= note.isStringed && !note.isDead && note.fret > 0;
      }
    }
    if (beginner && hasAttack) quarterAttacks++;
    if (hasAttack) {
      bar.onsets++;
      quarterOnsets++;
      bar.onsetsPerQuarter = Math.max(bar.onsetsPerQuarter, quarterOnsets);
    }
    bar.attacksPerQuarter = Math.max(bar.attacksPerQuarter, quarterAttacks);
    bar.chordSize = Math.max(bar.chordSize, sounding.size);
    if (sounding.size > bar.chordSizeOutsideEasyShape) {
      const notes = [...sounding.keys()];
      const chord = easyChordOrigins.get(notes[0]);
      const lightFour =
        beginner &&
        notes.length === 4 &&
        isLightFourNoteVoicing(
          notes.map((note) => ({
            staff: note.beat.voice.bar.staff,
            string: note.string,
            fret: note.fret,
          })),
        );
      if (
        !lightFour &&
        (!chord || notes.some((note) => easyChordOrigins.get(note) !== chord))
      ) {
        bar.chordSizeOutsideEasyShape = sounding.size;
      }
    }

    let lowest = Infinity;
    let highest = 0;
    let melodyPitch = -Infinity;
    let accompanimentPitch = -Infinity;
    for (const note of sounding.keys()) {
      if (melody && note.isStringed && !note.isDead) {
        if (melody.has(note))
          melodyPitch = Math.max(melodyPitch, note.realValue);
        else accompanimentPitch = Math.max(accompanimentPitch, note.realValue);
      }
      // A muted note can be touched anywhere, so its fret says nothing about the hand.
      if (!note.isStringed || note.isDead || note.fret <= 0) continue;
      lowest = Math.min(lowest, note.fret);
      highest = Math.max(highest, note.fret);
    }
    bar.melodyCovered ||=
      melodyPitch > -Infinity && accompanimentPitch > melodyPitch;
    if (lowest < Infinity) {
      bar.fretSpan = Math.max(bar.fretSpan, highest - lowest);
      if (frettedAttack) {
        const placed = placeHand(hand, lowest, highest);
        if (placed.movement) bar.positionShifts++;
        hand = placed.hand;
      }
    }
  }

  return { bars, techniques };
}

export function difficultyWarnings(
  track: model.Track,
  level: 1 | 2,
  melody?: ReadonlySet<model.Note>,
) {
  const limits = difficultyProfiles[level];
  const { bars, techniques } = measureTrack(track, level === 1, melody);
  const paces = measurePace(track.score.masterBars, bars);
  const techniquesByBar = new Map<number, string[]>();
  for (const [technique, locations] of techniques) {
    const limit = techniqueLimits[technique]?.[level - 1] ?? Infinity;
    for (const location of locations) {
      if (paces[location - 1].movementsPerSecond > limit) {
        const found = techniquesByBar.get(location) ?? [];
        found.push(technique);
        techniquesByBar.set(location, found);
      }
    }
  }
  const difficultChordBars: number[] = [];
  const warnings = bars.flatMap((bar, index) => {
    const number = index + 1;
    const reasons: string[] = [];
    if (bar.chordSizeOutsideEasyShape > limits.chordSize) {
      reasons.push(
        `${bar.chordSizeOutsideEasyShape} notes sounding together (limit ${limits.chordSize}, or an easy chord with ${limits.chordFingers} fretted strings${limits.barreShapes ? " or an E or A shape barre" : ""})`,
      );
    }
    if (bar.fretSpan > limits.fretSpan) {
      reasons.push(`${bar.fretSpan}-fret stretch (limit ${limits.fretSpan})`);
    }
    if (bar.positionShifts > limits.positionShifts) {
      reasons.push(
        `${bar.positionShifts} hand position shifts (limit ${limits.positionShifts} per bar)`,
      );
    }
    if (bar.hardBarreWidth && bar.fullBarre) {
      reasons.push("Full barre exceeds the level");
    } else if (bar.hardBarreWidth) {
      reasons.push(
        `Barre covers ${bar.hardBarreWidth} strings (limit ${limits.barreWidth})`,
      );
    }
    if (reasons.length) difficultChordBars.push(number);
    const { beatsPerSecond, movementsPerSecond } = paces[index];
    const speed = bar.onsetsPerQuarter * beatsPerSecond;
    if (speed > limits.notesPerSecond) {
      reasons.push(
        `${bar.shortestMelodyAttackTicks < limits.shortestAttackTicks ? "Fast melody kept at its original timing" : "Fast playing"} (${speed.toFixed(1)} notes or strums a second, limit ${limits.notesPerSecond})`,
      );
    }
    if (bar.melodyCovered)
      reasons.push("Accompaniment sounds above the melody");
    const unsupported = techniquesByBar.get(number);
    if (unsupported)
      reasons.push(
        `Not enough room for ${unsupported.join(", ")} (${movementsPerSecond.toFixed(1)} movements a second around here)`,
      );
    return reasons.length ? [{ bar: number, reasons }] : [];
  });
  return {
    difficultChordBars,
    difficultBars: warnings.map(({ bar }) => bar),
    difficultyWarnings: warnings,
  };
}

/**
 * Grades the whole track by how much of it is hard, so a few hard bars don't decide it.
 * The reasons are the bars above the level below, or for Beginner any hard bars that are left.
 */
export function gradeTrack(track: model.Track) {
  const playedBars = measureTrack(track).bars.filter(
    ({ onsets }) => onsets,
  ).length;
  const allowed = Math.floor(playedBars * hardBarShare);
  const beginner = difficultyWarnings(track, 1).difficultyWarnings;
  const intermediate = difficultyWarnings(track, 2).difficultyWarnings;
  const level =
    beginner.length <= allowed ? 1 : intermediate.length <= allowed ? 2 : 3;
  return {
    level,
    reasons: level === 3 ? intermediate : beginner,
    playedBars,
  } as const;
}

export function planArrangements(track: model.Track) {
  const grade = gradeTrack(track);
  const targets = ([1, 2] as const).filter(
    (target) =>
      target < grade.level ||
      (target === grade.level &&
        difficultyWarnings(track, target).difficultyWarnings.length > 0),
  );
  return { grade, targets };
}

/** Measures a finalized track in score order. Reported bar numbers are one-based. */
export function measurePassage(track: model.Track, level: 1 | 2 | 3 = 3) {
  const { bars, techniques } = measureTrack(track, level === 1);
  function locations(matches: (bar: (typeof bars)[number]) => boolean) {
    return bars.flatMap((bar, index) => (matches(bar) ? [index + 1] : []));
  }
  function maximum(
    metric:
      | "fretSpan"
      | "attacksPerQuarter"
      | "chordSize"
      | "positionShifts"
      | "barreWidth",
  ) {
    const value = Math.max(0, ...bars.map((bar) => bar[metric]));
    return {
      value,
      bars: locations((bar) => value > 0 && bar[metric] === value),
    };
  }
  const shortest = Math.min(...bars.map((bar) => bar.shortestAttackTicks));
  return {
    fretSpan: maximum("fretSpan"),
    attacksPerQuarter: maximum("attacksPerQuarter"),
    chordSize: maximum("chordSize"),
    positionShifts: maximum("positionShifts"),
    barreWidth: maximum("barreWidth"),
    fullBarreBars: locations((bar) => bar.fullBarre),
    shortestAttackTicks: {
      value: Number.isFinite(shortest) ? shortest : null,
      bars: locations(
        (bar) =>
          Number.isFinite(shortest) && bar.shortestAttackTicks === shortest,
      ),
    },
    techniques: Object.fromEntries(
      [...techniques].map(([name, found]) => [name, [...found]]),
    ),
  };
}

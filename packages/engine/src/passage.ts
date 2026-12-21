import { model } from "@coderline/alphatab";

const quarterTicks = 960;

export const difficultyProfiles = {
  1: {
    fretSpan: 3,
    attacksPerQuarter: 3,
    chordSize: 3,
    positionShifts: 1,
    barreWidth: 0,
    allowFullBarres: false,
    shortestAttackTicks: quarterTicks / 2,
    techniques: [],
  },
  2: {
    fretSpan: 4,
    attacksPerQuarter: 8,
    chordSize: 4,
    positionShifts: 3,
    barreWidth: 3,
    allowFullBarres: false,
    shortestAttackTicks: quarterTicks / 4,
    techniques: ["hammer-on", "pull-off", "slide", "vibrato"],
  },
} as const;

function beatTechniques(beat: model.Beat) {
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

function noteTechniques(note: model.Note) {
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

function barreWidth(beat: model.Beat) {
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

function barMetrics() {
  return {
    fretSpan: 0,
    attacksPerQuarter: 0,
    chordSize: 0,
    positionShifts: 0,
    barreWidth: 0,
    fullBarre: false,
    shortestAttackTicks: Infinity,
  };
}

function measureTrack(track: model.Track) {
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
  let barIndex = 0;
  let lastPosition: number | undefined;
  let lastQuarter = -1;
  let quarterAttacks = 0;
  for (const [tick, beats] of [...starts].sort(([a], [b]) => a - b)) {
    while (masterBars[barIndex + 1]?.start <= tick) {
      barIndex++;
      lastPosition = undefined;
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
    }

    for (const [note, end] of sounding) {
      if (end <= tick) sounding.delete(note);
    }
    let frettedAttack = false;
    for (const beat of beats) {
      recordTechniques(beatTechniques(beat), barIndex + 1);
      const width = barreWidth(beat);
      bar.barreWidth = Math.max(bar.barreWidth, width);
      bar.fullBarre ||=
        width > 0 && width === beat.voice.bar.staff.tuning.length;
      for (const note of beat.notes) {
        recordTechniques(noteTechniques(note), barIndex + 1);
        const end = noteEnd(note);
        if (end > tick) sounding.set(note, end);
        if (note.isTieDestination) continue;
        quarterAttacks++;
        bar.shortestAttackTicks = Math.min(
          bar.shortestAttackTicks,
          attackTicks(beat),
        );
        frettedAttack ||= note.isStringed && note.fret > 0;
      }
    }
    bar.attacksPerQuarter = Math.max(bar.attacksPerQuarter, quarterAttacks);
    bar.chordSize = Math.max(bar.chordSize, sounding.size);

    let lowest = Infinity;
    let highest = 0;
    for (const note of sounding.keys()) {
      if (!note.isStringed || note.fret <= 0) continue;
      lowest = Math.min(lowest, note.fret);
      highest = Math.max(highest, note.fret);
    }
    if (lowest < Infinity) {
      bar.fretSpan = Math.max(bar.fretSpan, highest - lowest);
      if (frettedAttack) {
        if (lastPosition !== undefined && lastPosition !== lowest)
          bar.positionShifts++;
        lastPosition = lowest;
      }
    }
  }

  return { bars, techniques };
}

export function difficultChordBars(
  track: model.Track,
  limits: { chordSize: number; fretSpan: number },
) {
  return measureTrack(track).bars.flatMap((bar, index) =>
    bar.chordSize > limits.chordSize || bar.fretSpan > limits.fretSpan
      ? [index + 1]
      : [],
  );
}

/** Measures a finalized track in score order. Reported bar numbers are one-based. */
export function measurePassage(track: model.Track) {
  const { bars, techniques } = measureTrack(track);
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

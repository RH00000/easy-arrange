/** A plain, cloneable picture of one guitar part, so scoring never touches alphaTab objects. */
import * as alphaTab from "@coderline/alphatab";

export const quarter = 960;

export type Note = {
  /** 1 is the lowest string. */
  string: number;
  fret: number;
  /** Sounding pitch, with tuning, capo and harmonics. */
  pitch: number;
  /** Pitch after the bend, when there is one. */
  bent?: number;
  /** Absolute ticks. Ties are merged into the first note. */
  start: number;
  end: number;
  /** Written ring-on. The end stays as notated. */
  ring?: true;
  dead?: true;
  /** Sounds without a pick stroke: hammer-on, pull-off, legato slide. */
  slur?: true;
  slide?: true;
  tap?: true;
  bend?: number;
  bendKind?: "up" | "release" | "prebend";
  harmonic?: "natural" | "artificial";
  vibrato?: true;
  tremolo?: true;
};
export type Beat = {
  start: number;
  ticks: number;
  value: number;
  dots: number;
  tuplet: number;
  rest: boolean;
  voice: number;
  brush?: true;
};
export type Bar = {
  start: number;
  ticks: number;
  numerator: number;
  denominator: number;
  /** Written length of each voice that has content. */
  filled: number[];
  notes: Note[];
  /** Notes tied over from before, kept only for display. */
  tied: Note[];
  beats: Beat[];
  graces: number;
};
export type Part = {
  title: string;
  /** Highest string first, without the capo. */
  tuning: number[];
  capo: number;
  tempos: { tick: number; seconds: number; bpm: number }[];
  bars: Bar[];
};

const { model, importer } = alphaTab;

export function loadBytes(bytes: Uint8Array) {
  return quietly(() => importer.ScoreLoader.loadScoreFromBytes(bytes));
}

export function partFromTex(tex: string) {
  return toPart(
    quietly(() => importer.ScoreLoader.loadAlphaTex(tex)),
    0,
  );
}

/** alphaTab prints a line for every unusual bend. */
function quietly<T>(load: () => T) {
  alphaTab.Logger.logLevel = alphaTab.LogLevel.None;
  return load();
}

const noteCount = (staff: alphaTab.model.Staff) =>
  staff.bars.reduce(
    (sum, bar) =>
      sum +
      bar.voices.reduce(
        (n, voice) =>
          n + voice.beats.reduce((k, beat) => k + beat.notes.length, 0),
        0,
      ),
    0,
  );

export function toPart(score: alphaTab.model.Score, track: number): Part {
  // MusicXML can carry the same music twice, once as notation without strings.
  const staff = (score.tracks[track]?.staves ?? [])
    .filter((s) => s.isStringed && !s.isPercussion)
    .sort((a, b) => noteCount(b) - noteCount(a))[0];
  if (!staff) throw new Error(`Track ${track} has no guitar staff.`);

  const tempos: Part["tempos"] = [];
  const addTempo = (tick: number, bpm: number) => {
    const last = tempos.at(-1);
    const seconds = last
      ? last.seconds + ((tick - last.tick) / quarter) * (60 / last.bpm)
      : 0;
    if (last?.tick === tick) last.bpm = bpm;
    else if (last?.bpm !== bpm) tempos.push({ tick, seconds, bpm });
  };
  addTempo(0, score.tempo || 120);

  const bars: Bar[] = [];
  const strikes = new Map<number, Note>();
  score.masterBars.forEach((master, index) => {
    const ticks = master.calculateDuration();
    for (const tempo of master.tempoAutomations)
      if (tempo.value > 0)
        addTempo(master.start + tempo.ratioPosition * ticks, tempo.value);
    const bar: Bar = {
      start: master.start,
      ticks,
      numerator: master.timeSignatureNumerator,
      denominator: master.timeSignatureDenominator,
      filled: [],
      notes: [],
      tied: [],
      beats: [],
      graces: 0,
    };
    bars.push(bar);
    for (const voice of staff.bars[index]?.voices ?? []) {
      if (voice.beats.every((beat) => beat.isEmpty)) continue;
      let filled = 0;
      for (const beat of voice.beats) {
        if (beat.graceType !== model.GraceType.None) {
          bar.graces++;
          continue;
        }
        filled += beat.displayDuration;
        const start = master.start + beat.displayStart;
        const end = start + beat.displayDuration;
        bar.beats.push({
          start,
          ticks: beat.displayDuration,
          value: beat.duration,
          dots: beat.dots,
          tuplet: beat.hasTuplet ? beat.tupletNumerator : 0,
          rest: beat.isRest,
          voice: voice.index,
          ...(beat.brushType !== model.BrushType.None && { brush: true }),
        });
        for (const source of beat.notes) {
          const note = readNote(source, start, end);
          strikes.set(source.id, note);
          const origin = source.tieOrigin && strikes.get(source.tieOrigin.id);
          if (source.isTieDestination && origin) {
            origin.end = Math.max(origin.end, end);
            strikes.set(source.id, origin);
            bar.tied.push(note);
            continue;
          }
          // Two voices meeting on one note are one stroke.
          const twin = bar.notes.find(
            (n) =>
              n.start === start &&
              n.string === note.string &&
              n.fret === note.fret,
          );
          if (twin) {
            twin.end = Math.max(twin.end, end);
            strikes.set(source.id, twin);
          } else bar.notes.push(note);
        }
      }
      bar.filled.push(filled);
    }
    bar.notes.sort((a, b) => a.start - b.start || a.string - b.string);
  });
  return {
    title: score.title,
    tuning: [...staff.tuning],
    capo: staff.capo,
    tempos,
    bars,
  };
}

function readNote(source: alphaTab.model.Note, start: number, end: number) {
  const { HarmonicType, SlideOutType, VibratoType } = model;
  const pitch = source.calculateRealValue(false, true);
  const note: Note = {
    string: source.string,
    fret: source.fret,
    pitch,
    start,
    end,
  };
  if (source.isDead) note.dead = true;
  if (source.isLetRing) note.ring = true;
  if (source.vibrato !== VibratoType.None) note.vibrato = true;
  if (source.beat.isTremolo) note.tremolo = true;
  if (source.isLeftHandTapped || source.beat.tap) note.tap = true;
  if (
    source.isHammerPullDestination ||
    source.slideOrigin?.slideOutType === SlideOutType.Legato
  )
    note.slur = true;
  if (source.slideOrigin) note.slide = true;
  if (source.harmonicType !== HarmonicType.None)
    note.harmonic =
      source.harmonicType === HarmonicType.Natural ? "natural" : "artificial";
  // Bend values count quarter tones.
  const bend = (source.maxBendPoint?.value ?? 0) / 2;
  if (source.hasBend && bend > 0) {
    note.bend = bend;
    note.bent = pitch + Math.round(bend);
    // The declared bend type can change on export, the curve itself doesn't.
    const curve = source.bendPoints!.map((point) => point.value / 2);
    note.bendKind =
      curve[0] >= bend
        ? "prebend"
        : curve[curve.length - 1] < bend
          ? "release"
          : "up";
  }
  return note;
}

export function secondsAt(part: Part, tick: number) {
  let tempo = part.tempos[0];
  for (const next of part.tempos) {
    if (next.tick > tick) break;
    tempo = next;
  }
  return tempo.seconds + ((tick - tempo.tick) / quarter) * (60 / tempo.bpm);
}

/** One player movement: everything struck within 30 ms. */
export type Onset = {
  bar: number;
  tick: number;
  time: number;
  notes: Note[];
};

export function onsetsOf(part: Part): Onset[] {
  const onsets: Onset[] = [];
  part.bars.forEach((bar, index) => {
    for (const note of bar.notes) {
      const time = secondsAt(part, note.start);
      const last = onsets.at(-1);
      if (last?.bar === index && time - last.time < 0.03) last.notes.push(note);
      else onsets.push({ bar: index, tick: note.start, time, notes: [note] });
    }
  });
  return onsets;
}

export const pitchClass = (pitch: number) => ((pitch % 12) + 12) % 12;

const names = "C C# D Eb E F F# G Ab A Bb B".split(" ");
export const pitchName = (pitch: number) =>
  `${names[pitchClass(pitch)]}${Math.floor(pitch / 12) - 1}`;

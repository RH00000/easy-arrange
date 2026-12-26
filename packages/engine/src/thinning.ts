import { model } from "@coderline/alphatab";
import { isRetainedAttack, unlinkNote } from "./notes";

const quarter = 960;

/**
 * Attacks a second that fit each level: over a whole bar, over four gaps in a row, and over two.
 * The first two are the top of each band in docs/LEVELS.md, sections 6 to 9.
 */
const speeds = {
  1: {
    move: [3, 4, 5.4],
    pattern: [4, 4.6, 6.4],
    repeat: [5.3, 5.3, 6.4],
  },
  2: {
    move: [4, 5.1, 8],
    pattern: [5.1, 5.9, 10],
    repeat: [7, 7, 10],
  },
} as const;

type Onset = {
  tick: number;
  seconds: number;
  /** How strong its place in the bar is. */
  pulse: number;
  /** Quarter notes until the last of its notes ends. */
  length: number;
  /** Quarter notes until its strings are used for something else. */
  ring: number;
  notes: model.Note[];
  frets: Map<number, number>;
  top: number;
  low: number;
  muted: boolean;
  /** Follows a rest or a muted hit. */
  starts: boolean;
  /** Is followed by a rest. */
  ends: boolean;
  /** A note held into the next bar needs its attack. */
  fixed: boolean;
};

/** Compound meters such as 6/8 have dotted beats. */
function beatTicks(bar: model.MasterBar) {
  return bar.timeSignatureDenominator === 8 &&
    bar.timeSignatureNumerator % 3 === 0
    ? quarter * 1.5
    : quarter;
}

function pulseAt(bar: model.MasterBar, tick: number, level: 1 | 2) {
  const beat = beatTicks(bar);
  // A pickup starts partway through its bar.
  if (bar.isAnacrusis)
    tick += Math.max(0, bar.calculateDuration(false) - bar.calculateDuration());
  if (tick === 0) return 3;
  if (tick % (beat * 2) === 0) return 2.7;
  if (tick % beat === 0) return 2.5;
  if (tick % (quarter / 2) === 0) return 1.5;
  return tick % (quarter / 4) === 0 && level === 2 ? 0.7 : 0.3;
}

function lastTied(note: model.Note) {
  while (note.tieDestination) note = note.tieDestination;
  return note;
}

function readOnsets(
  bar: model.Bar,
  secondsAt: (tick: number) => number,
  level: 1 | 2,
) {
  const found = new Map<number, model.Note[]>();
  for (const beat of bar.voices.flatMap(({ beats }) => beats)) {
    const attacks = beat.notes.filter(isRetainedAttack);
    // Uneven tuplets don't add up to whole ticks.
    const tick = Math.round(beat.displayStart);
    if (attacks.length)
      found.set(tick, [...(found.get(tick) ?? []), ...attacks]);
  }
  const onsets: Onset[] = [];
  let silentFrom = -Infinity;
  for (const [tick, notes] of [...found].sort(([a], [b]) => a - b)) {
    const pitched = notes.filter((note) => !note.isDead);
    const pitches = pitched.map((note) => note.realValue);
    const ends = notes.map((note) => {
      const { beat } = lastTied(note);
      return beat.voice.bar === bar
        ? Math.round(beat.displayStart + beat.displayDuration)
        : bar.masterBar.calculateDuration();
    });
    const previous = onsets.at(-1);
    if (previous) previous.ends = silentFrom < tick;
    onsets.push({
      tick,
      seconds: secondsAt(notes[0].beat.playbackStart),
      pulse: pulseAt(bar.masterBar, tick, level),
      length: (Math.max(...ends) - tick) / quarter,
      ring: 0,
      notes,
      frets: new Map(notes.map((note) => [note.string, note.fret])),
      top: Math.max(...pitches),
      low: Math.min(...pitches),
      muted: !pitched.length,
      starts: silentFrom < tick || previous?.muted === true,
      ends: false,
      fixed: notes.some((note) => lastTied(note).beat.voice.bar !== bar),
    });
    silentFrom = Math.max(silentFrom, ...ends);
  }
  for (const [i, onset] of onsets.entries()) {
    const cut = onsets
      .slice(i + 1)
      .find(({ frets }) =>
        [...frets].some(
          ([string, fret]) => (onset.frets.get(string) ?? fret) !== fret,
        ),
      );
    const end = cut?.tick ?? bar.masterBar.calculateDuration();
    onset.ring = (end - onset.tick) / quarter;
  }
  return onsets;
}

function isRepeat(
  onset: Onset,
  previous: Onset | undefined,
): previous is Onset {
  return (
    previous?.frets.size === onset.frets.size &&
    previous.muted === onset.muted &&
    [...onset.frets].every(
      ([string, fret]) => previous.frets.get(string) === fret,
    )
  );
}

/** Tells new frets from a picked pattern on a held shape and from plain repeats. */
function findKinds(kept: Onset[]) {
  return kept.map((onset, i) => {
    if (isRepeat(onset, kept[i - 1])) return "repeat";
    const nearby = kept.slice(Math.max(0, i - 2), i + 3);
    const held =
      i > 0 &&
      [...onset.frets].every(
        ([string, fret]) =>
          !kept[i - 1].frets.has(string) &&
          nearby.every(({ frets }) => (frets.get(string) ?? fret) === fret),
      );
    return held ? "pattern" : "move";
  });
}

/** The attacks to choose from when the bar is too fast, or none if it fits. */
function findCrowded(
  kept: Onset[],
  barEnd: number,
  level: 1 | 2,
  slack = 1.001,
) {
  if (!kept.length) return new Set<Onset>();
  const kinds = findKinds(kept);
  // Count the next downbeat, so a run into it isn't missed.
  kinds.push(kinds[0]);
  const times = [...kept.map(({ seconds }) => seconds), barEnd];
  const needed = (from: number, to: number, column: 0 | 1 | 2) =>
    kinds
      .slice(from, to)
      .reduce((sum, kind) => sum + 1 / speeds[level][kind][column], 0);
  const crowded = new Set<Onset>();
  for (const [gaps, column] of [
    [2, 2],
    [4, 1],
  ] as const) {
    for (let i = 0; i + gaps < times.length; i++)
      if (
        needed(i + 1, i + gaps + 1, column) >
        (times[i + gaps] - times[i]) * slack
      )
        for (const onset of kept.slice(i, i + gaps + 1)) crowded.add(onset);
    if (crowded.size) return crowded;
  }
  return needed(0, kept.length, 0) > barEnd * slack ? new Set(kept) : crowded;
}

/** How much the tune would miss an attack, given the ones still there. */
function weigh(
  onset: Onset,
  kept: Onset[],
  onsets: Onset[],
  bar: model.Bar,
  level: 1 | 2,
) {
  const beat = beatTicks(bar.masterBar);
  let worth = onset.pulse;
  // A muted hit keeps time but carries no tune, so pitched notes win.
  if (onset.muted) return worth - 5;

  worth += Math.min(onset.length, 1.5);
  if (onset.starts) worth += 0.7;
  if (onset.ends) worth += 0.5;
  const i = kept.indexOf(onset);
  const previous = kept[i - 1];
  const next = kept[i + 1];
  // Of two that sound the same, the one on the weaker pulse is filler.
  if (
    (isRepeat(onset, previous) && previous.pulse >= onset.pulse) ||
    (isRepeat(onset, next) && next.pulse > onset.pulse)
  )
    return worth - 1.2;

  const { top, low } = onset;
  const tops = onsets.map((other) => other.top);
  const sameBeat = (other: Onset) =>
    Math.floor(other.tick / beat) === Math.floor(onset.tick / beat);
  const around = onsets.filter(sameBeat);
  const left = kept.filter((other) => sameBeat(other) && other !== onset);
  let tune = 0;
  if (top > (previous?.top ?? 0) && top >= (next?.top ?? 0)) tune += 0.5;
  if (top === Math.max(...tops) && onsets[tops.indexOf(top)] === onset)
    tune += 0.7;
  // The last sign of the tune or the bass within its beat, as in a tremolo.
  if (
    around.every((other) => other.top <= top) &&
    left.every((other) => other.top < top)
  )
    tune += 1;
  if (
    around.every((other) => other.low >= low) &&
    left.every((other) => other.low > low)
  )
    tune += 0.9;
  // A note that is gone at once is passing by.
  tune *= Math.min(onset.ring, 1);
  // Beginners count in eighths.
  if (level === 1 && onset.tick % (quarter / 2)) tune *= 0.5;
  worth += tune;
  if (around.every((other) => other.top <= top)) return worth;
  // A lower note that keeps coming back between others is filler.
  const returns = kept.slice(0, i).filter((other) => isRepeat(onset, other));
  return worth - Math.min(returns.length, 3) * 0.5;
}

/** Drops the least important attacks until the level can play the bar. */
function chooseDropped(
  onsets: Onset[],
  bar: model.Bar,
  barEnd: number,
  level: 1 | 2,
) {
  const { masterBar } = bar;
  const duration = masterBar.calculateDuration();
  // Both halves of an even bar thin alike, so a figure keeps one rhythm.
  const period =
    masterBar.timeSignatureNumerator % 4 === 0 ? duration / 2 : duration;
  const place = ({ tick }: Onset) => {
    const inBeat = tick % quarter;
    // Part of a triplet is harder to count than all or none of it.
    if (inBeat % (quarter / 8))
      return `${(tick - inBeat) % period}:${inBeat % (quarter / 3) === 0}`;
    return String(tick % period);
  };
  const worth = (group: Onset[], kept: Onset[]) =>
    group.reduce(
      (sum, onset) => sum + weigh(onset, kept, onsets, bar, level),
      0,
    ) / group.length;

  if (!findCrowded(onsets, barEnd, level, 1.05).size) return [];
  let kept = onsets;
  const dropped: Onset[][] = [];
  for (;;) {
    const groups = new Map<string, Onset[]>();
    for (const onset of findCrowded(kept, barEnd, level)) {
      if (onset.fixed) continue;
      groups.set(place(onset), [...(groups.get(place(onset)) ?? []), onset]);
    }
    const [least] = [...groups.values()]
      .map((group) => ({ group, worth: worth(group, kept) }))
      .sort((a, b) => a.worth - b.worth || b.group[0].tick - a.group[0].tick);
    if (!least || least.group.length === kept.length) break;
    kept = kept.filter((onset) => !least.group.includes(onset));
    dropped.push(least.group);
  }
  // Dropping a neighbor can make room for something that went before it.
  for (;;) {
    const [best] = dropped
      .map((group) => {
        const more = onsets.filter(
          (onset) => kept.includes(onset) || group.includes(onset),
        );
        return { group, more, worth: worth(group, more) };
      })
      .filter(({ more }) => !findCrowded(more, barEnd, level).size)
      .sort((a, b) => b.worth - a.worth);
    if (!best) return dropped.flat();
    kept = best.more;
    dropped.splice(dropped.indexOf(best.group), 1);
  }
}

/** Marks that belong to a place in the bar, not to the notes there. */
function hasMarks(beat: model.Beat) {
  return (
    beat.automations.length > 0 ||
    beat.text !== null ||
    beat.chordId !== null ||
    beat.lyrics !== null ||
    beat.fermata !== null
  );
}

/** Finds one readable note value for a run of beats. */
function joinLength(run: model.Beat[], swing: boolean) {
  const [first] = run;
  const length = run.reduce((sum, beat) => sum + beat.displayDuration, 0);
  const start = Math.round(first.displayStart);
  if (run.some((beat, i) => i > 0 && hasMarks(beat))) return;
  // Swing moves offbeats by their written length, so only whole beats can change.
  if (swing && (start % quarter || Math.round(length) % quarter)) return;
  const crossesBeat =
    start % quarter > 0 && Math.round((start % quarter) + length) > quarter;
  if (crossesBeat && start % (quarter / 2)) return;
  const tuplets = run.some((beat) => beat.hasTuplet);
  const { tupletNumerator, tupletDenominator } = first;
  const ratios = [];
  if (!tuplets || start % Math.min(quarter, Math.round(length)) === 0)
    ratios.push([-1, -1]);
  if (
    first.hasTuplet &&
    !crossesBeat &&
    run.every(
      (beat) =>
        beat.tupletNumerator === tupletNumerator &&
        beat.tupletDenominator === tupletDenominator,
    )
  )
    ratios.push([tupletNumerator, tupletDenominator]);
  for (const [numerator, denominator] of ratios) {
    for (const dots of [0, 1]) {
      const written = (length * numerator) / denominator / (dots ? 1.5 : 1);
      const duration = Math.round((quarter * 4) / written);
      if (
        duration in model.Duration &&
        Math.abs(duration * written - quarter * 4) < 1
      )
        return { duration, dots, numerator, denominator, length };
    }
  }
}

/** Another voice may need the string before the held note would end. */
function canHold(held: model.Beat, over: model.Beat) {
  const { voice } = held;
  return held.notes.every(
    (note) =>
      !voice.bar.voices.some(
        (other) =>
          other !== voice &&
          other.beats.some(
            (beat) =>
              beat.displayStart < over.displayStart + over.displayDuration &&
              beat.displayStart + beat.displayDuration >
                over.displayStart + 1 &&
              beat.notes.some(({ string }) => string === note.string),
          ),
      ),
  );
}

function tieBeat(origin: model.Beat, over: model.Beat) {
  const beat = new model.Beat();
  beat.voice = over.voice;
  beat.duration = over.duration;
  beat.dots = over.dots;
  beat.tupletNumerator = over.tupletNumerator;
  beat.tupletDenominator = over.tupletDenominator;
  beat.overrideDisplayDuration = over.overrideDisplayDuration;
  beat.automations = over.automations;
  beat.text = over.text;
  beat.chordId = over.chordId;
  beat.lyrics = over.lyrics;
  for (const from of origin.notes) {
    if (from.isDead) continue;
    const note = new model.Note();
    note.string = from.string;
    note.fret = from.fret;
    note.dynamics = from.dynamics;
    note.isLetRing = from.isLetRing;
    note.isTieDestination = true;
    note.tieOrigin = from;
    from.tieDestination = note;
    beat.addNote(note);
  }
  return beat;
}

/** Holds each note over the silenced beats behind it, with ties where one note value isn't enough. */
function holdNotes(voice: model.Voice, silenced: Set<model.Beat>) {
  const { beats } = voice;
  const swing =
    voice.bar.masterBar.tripletFeel !== model.TripletFeel.NoTripletFeel;
  const isSilent = (beat: model.Beat) =>
    silenced.has(beat) || (beat.graceType && !beat.notes.length);
  for (let i = 0; i < beats.length; i++) {
    const held = beats[i];
    if (held.graceType || held.isEmpty) continue;
    let end = i + 1;
    while (
      beats[end] &&
      (isSilent(beats[end]) || (held.isRest && beats[end].isRest)) &&
      canHold(held, beats[end])
    )
      end++;
    let run = beats.slice(i, end);
    // Written rests only change next to dropped notes.
    if (!run.some((beat) => silenced.has(beat))) continue;
    const parts: model.Beat[] = [];
    let last = held;
    while (run.length) {
      const [first] = run;
      let count = first.graceType ? 1 : run.length;
      let joined: ReturnType<typeof joinLength>;
      for (; count > 1; count--) {
        const part = run.slice(0, count);
        joined = part.some((beat) => beat.graceType)
          ? undefined
          : joinLength(part, swing);
        if (joined) break;
      }
      if (!first.graceType && first !== held) last = tieBeat(last, first);
      if (joined) {
        last.duration = joined.duration;
        last.dots = joined.dots;
        last.tupletNumerator = joined.numerator;
        last.tupletDenominator = joined.denominator;
        // MusicXML beats carry their own length, which wins over the note value.
        if (last.overrideDisplayDuration !== undefined)
          last.overrideDisplayDuration = joined.length;
      }
      parts.push(first.graceType ? first : last);
      run = run.slice(count);
    }
    beats.splice(i, end - i, ...parts);
    i += parts.length - 1;
  }
}

function dropOnsets(dropped: Onset[], bar: model.Bar) {
  const silenced = new Set<model.Beat>();
  for (const attack of dropped.flatMap(({ notes }) => notes)) {
    const { beats } = attack.beat.voice;
    for (
      let i = beats.indexOf(attack.beat) - 1;
      i >= 0 && beats[i].graceType;
      i--
    ) {
      for (const grace of [...beats[i].notes]) {
        unlinkNote(grace);
        beats[i].removeNote(grace);
      }
      // The empty slot keeps the time the grace note borrowed.
      beats[i].isEmpty = true;
    }
    let note: model.Note | null = attack;
    while (note) {
      const next: model.Note | null = note.tieDestination;
      const { beat } = note;
      unlinkNote(note);
      beat.removeNote(note);
      if (!beat.notes.length) silenced.add(beat);
      note = next;
    }
  }
  for (const voice of bar.voices) holdNotes(voice, silenced);
}

/**
 * Drops the least important attacks of each bar that is too fast to play at the song's tempo.
 * What stays keeps its pitch and onset, and is held where notes were dropped.
 */
export function thinFastNotes(track: model.Track, level: 1 | 2) {
  let removed = 0;
  let { tempo } = track.score;
  for (const masterBar of track.score.masterBars) {
    const duration = masterBar.calculateDuration();
    const changes = masterBar.tempoAutomations.map((change) => ({
      tick: change.ratioPosition * duration,
      tempo: change.value,
    }));
    const startTempo = tempo;
    const secondsAt = (tick: number) => {
      let seconds = 0;
      let from = 0;
      let current = startTempo;
      for (const change of changes) {
        if (change.tick >= tick) break;
        seconds += ((change.tick - from) / quarter) * (60 / current);
        from = change.tick;
        current = change.tempo;
      }
      return seconds + ((tick - from) / quarter) * (60 / current);
    };
    tempo = changes.at(-1)?.tempo ?? tempo;
    for (const staff of track.staves) {
      const bar = staff.bars[masterBar.index];
      if (!bar || !staff.isStringed || staff.isPercussion) continue;
      const dropped = chooseDropped(
        readOnsets(bar, secondsAt, level),
        bar,
        secondsAt(duration),
        level,
      );
      dropOnsets(dropped, bar);
      removed += dropped.reduce((sum, { notes }) => sum + notes.length, 0);
    }
  }
  return removed;
}

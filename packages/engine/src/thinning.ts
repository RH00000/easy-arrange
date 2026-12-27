import { model } from "@coderline/alphatab";
import { isRetainedAttack, unlinkNote } from "./notes";
import { noteTechniques } from "./passage";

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
  /** What the song loses without it, before the tune and bass are counted. */
  worth: number;
  frets: Map<number, number>;
  notes: model.Note[];
  top: number;
  low: number;
  muted: boolean;
  /** The first beat and a note held into the next bar need their attack. */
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
  if (tick === 0) return 1.5;
  if (tick % (beat * 2) === 0) return 0.9;
  if (tick % beat === 0) return 0.8;
  if (tick % (quarter / 2) === 0) return 0.6;
  // Part of a triplet is hard to count.
  if (tick % (quarter / 8)) return 0.1;
  return level === 1 || tick % (quarter / 4) ? 0.2 : 0.3;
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
    const end = Math.max(
      ...notes.map((note) => {
        const { beat } = lastTied(note);
        return beat.voice.bar === bar
          ? Math.round(beat.displayStart + beat.displayDuration)
          : bar.masterBar.calculateDuration();
      }),
    );
    const previous = onsets.at(-1);
    const afterRest = silentFrom < tick;
    if (previous && afterRest) previous.worth += 0.2;
    const onset: Onset = {
      tick,
      seconds: secondsAt(notes[0].beat.playbackStart),
      worth:
        pulseAt(bar.masterBar, tick, level) +
        Math.min((end - tick) / quarter, 1.5) * 0.3 +
        (afterRest || previous?.muted ? 0.2 : 0),
      frets: new Map(notes.map((note) => [note.string, note.fret])),
      notes,
      top: Math.max(...pitches),
      low: Math.min(...pitches),
      muted: !pitched.length,
      fixed:
        (tick === 0 && pitched.length > 0) ||
        notes.some((note) => lastTied(note).beat.voice.bar !== bar),
    };
    // A note written in two voices belongs to a line.
    if (pitched.length > new Set(pitches).size) onset.worth += 0.5;
    // A muted hit keeps time but carries no tune.
    if (onset.muted) onset.worth = 0.05;
    else if (isRepeat(onset, previous)) onset.worth *= 0.5;
    onsets.push(onset);
    silentFrom = Math.max(silentFrom, end);
  }
  return onsets;
}

function isRepeat(onset: Onset, previous: Onset | undefined) {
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
      [...onset.frets].every(([string, fret]) =>
        nearby.every(({ frets }) => (frets.get(string) ?? fret) === fret),
      );
    return held ? "pattern" : "move";
  });
}

/** A pickup follows silence, so its few notes don't have to share the time of one or two beats. */
function fullBarSeconds(bar: model.MasterBar, barEnd: number) {
  return bar.isAnacrusis
    ? Math.max(
        barEnd,
        (barEnd * bar.calculateDuration(false)) / bar.calculateDuration(),
      )
    : barEnd;
}

/** How far each attack goes over the level: 0 fits, 1 is twice too fast. */
function findExcess(
  kept: Onset[],
  barEnd: number,
  barSeconds: number,
  level: 1 | 2,
) {
  const kinds = findKinds(kept);
  // Count the next downbeat, so a run into it isn't missed.
  kinds.push(kinds[0]);
  const times = [...kept.map(({ seconds }) => seconds), barEnd];
  const needed = (from: number, to: number, column: 0 | 1 | 2) =>
    kinds
      .slice(from, to)
      .reduce((sum, kind) => sum + 1 / speeds[level][kind][column], 0);
  const loads = kept.map(() => needed(0, kept.length, 0) / barSeconds);
  for (const [gaps, column] of [
    [2, 2],
    [4, 1],
  ] as const)
    for (let i = 0; i + gaps < times.length; i++) {
      const load =
        needed(i + 1, i + gaps + 1, column) / (times[i + gaps] - times[i]);
      for (let j = i; j <= i + gaps && j < kept.length; j++)
        loads[j] = Math.max(loads[j], load);
    }
  return loads.map((load) => (load > 1.05 ? load - 1 : 0));
}

function findCommonStep(a: number, b: number): number {
  return b ? findCommonStep(b, a % b) : a;
}

/** Builds a score for a choice of attacks: what is left of the song, less what is too fast or limps. */
function makeJudge(
  onsets: Onset[],
  bar: model.MasterBar,
  barEnd: number,
  level: 1 | 2,
  triplets: Onset[][],
) {
  const beat = beatTicks(bar);
  const duration = bar.calculateDuration();
  const barSeconds = fullBarSeconds(bar, barEnd);
  const beatOf = ({ tick }: Onset) => Math.floor(tick / beat);
  const beats = [...new Set(onsets.map(beatOf))].map((index) => {
    const group = onsets.filter((onset) => beatOf(onset) === index);
    return {
      group,
      top: Math.max(...group.map(({ top }) => top)),
      low: Math.min(...group.map(({ low }) => low)),
    };
  });
  // A low note that keeps coming back under a tune is a pedal.
  for (const { group, top } of beats)
    for (const onset of group)
      if (
        onset.top < top &&
        onsets.some(
          (other) => other.tick < onset.tick && isRepeat(onset, other),
        )
      )
        onset.worth *= 0.5;
  const peak = Math.max(...beats.map(({ top }) => top));
  // Without a bar's one high note, the same note around it would just repeat. Triplets follow their beat.
  const turn = onsets.find(
    (onset, i) =>
      onset.top === peak &&
      onsets.filter(({ top }) => top === peak).length === 1 &&
      onsets[i + 1] &&
      isRepeat(onsets[i + 1], onsets[i - 1]) &&
      !triplets.some((group) => group.includes(onset)),
  );
  const grid = quarter / (level === 1 ? 2 : 4);
  const bonus = (
    kept: Set<Onset>,
    group: Onset[],
    is: (onset: Onset) => boolean,
    passing = 0.2,
  ) => {
    const same = group.filter(is);
    const left = same.filter((onset) => kept.has(onset));
    if (!left.length) return 0;
    // A high or low note between the counts passes by, unless it stands alone or repeats as in a tremolo.
    const stays = left.some(({ tick }) => {
      const next = onsets.find((onset) => onset.tick > tick);
      return tick % grid === 0 || (next?.tick ?? duration) - tick > grid;
    });
    return stays || same.length > 1 ? 1 : passing;
  };
  const value = (kept: Set<Onset>) => {
    let sum = 0;
    for (const onset of kept) sum += onset.worth;
    for (const [i, { group, top, low }] of beats.entries()) {
      // A tune or bass that moves matters more than one that stays.
      const before = beats[i - 1];
      sum +=
        bonus(kept, group, (onset) => onset.top === top) *
        (top === before?.top ? 0.8 : 1.2);
      sum +=
        bonus(kept, group, (onset) => onset.low === low) *
        (low === before?.low ? 0.1 : 0.3);
    }
    if (turn && kept.has(turn)) sum += 2;
    return sum + bonus(kept, onsets, ({ top }) => top === peak, 0.3) * 1.2;
  };
  const pitched = onsets.filter(({ muted }) => !muted);
  const ticks = [...pitched.map(({ tick }) => tick), duration];

  const isSteady = (from: number, to: number, step: number) => {
    for (let tick = from; tick <= to; tick += step)
      if (!ticks.includes(tick)) return false;
    return true;
  };

  return (kept: Set<Onset>) => {
    if (
      triplets.some(
        ([lead, ...rest]) =>
          rest.some((onset) => kept.has(onset)) &&
          ![lead, ...rest].every((onset) => kept.has(onset)),
      )
    )
      return -Infinity;
    const list = onsets.filter((onset) => kept.has(onset));
    const at = ticks.filter(
      (_, i) => i === pitched.length || kept.has(pitched[i]),
    );
    // Players feel a hole in steady eighths more than one in sixteenths.
    const cost = (gap: number) => (gap >= quarter / 2 ? 4 : 1);
    // Starting late limps too.
    let limps = ticks[0] === at[0] ? 0 : ticks[0] % (quarter / 2) ? 1 : 4;
    // An offbeat sixteenth leads in at any distance.
    for (let i = at[0] % (quarter / 2) ? 1 : 0; i + 1 < at.length; i++) {
      const gap = at[i + 1] - at[i];
      const third = gap / 3;
      if (
        third % (quarter / 8) === 0 &&
        gap % beat &&
        isSteady(at[i], at[i + 1], third)
      )
        limps += cost(third);
      const next = at[i + 2] - at[i + 1];
      if (
        next &&
        next !== gap &&
        isSteady(at[i], at[i + 2], findCommonStep(gap, next))
      )
        limps += cost(Math.min(gap, next));
    }
    const shapes = beats.map(({ group }) =>
      group
        .filter((onset) => kept.has(onset))
        .map(({ tick }) => tick % beat)
        .join(),
    );
    // The same figure on every beat is a rhythm of its own.
    if (shapes.every((shape) => shape === shapes[0])) limps /= 2;
    // An empty beat is a hole, unless the whole bar moves in longer notes.
    if (shapes.some((shape) => shape && shape !== "0"))
      limps += shapes.filter((shape) => !shape).length * 2;
    // Two empty beats in a row are a hole at any speed.
    limps +=
      shapes.filter((shape, i) => !shape && shapes[i - 1] === "").length * 2;
    return findExcess(list, barEnd, barSeconds, level).reduce(
      (sum, excess) => sum - (excess && 0.4 + excess * 0.8),
      value(kept) - limps,
    );
  };
}

/** Chooses the attacks to drop so the level can play the bar and still hear the song in it. */
function chooseDropped(
  onsets: Onset[],
  bar: model.MasterBar,
  barEnd: number,
  level: 1 | 2,
) {
  const barSeconds = fullBarSeconds(bar, barEnd);
  if (!findExcess(onsets, barEnd, barSeconds, level).some(Boolean)) return [];
  // Part of a triplet is harder to count than all of it or only its beat.
  const triplets = [
    ...new Set(onsets.map(({ tick }) => Math.floor(tick / quarter))),
  ]
    .map((index) => {
      const [lead, ...rest] = onsets.filter(
        ({ tick, muted }) => !muted && Math.floor(tick / quarter) === index,
      );
      return [lead, ...rest.filter(({ tick }) => tick % (quarter / 32))];
    })
    .filter(
      (group) => group.length > 1 && !group.some(({ fixed }, i) => i && fixed),
    );
  const judge = makeJudge(onsets, bar, barEnd, level, triplets);
  const beat = beatTicks(bar);
  const places = [...new Set(onsets.map(({ tick }) => tick % beat))];
  // A step of 0 keeps nothing, so a very fast song can use every other beat.
  const steps = [1, quarter / 4, quarter / 3, quarter / 2, beat, 0];
  const rhythms = [
    // One rhythm for the odd beats and one for the even, or one for each half.
    ...[beat, bar.calculateDuration() / 2].flatMap((part) =>
      steps.flatMap((step) =>
        steps.map(
          (other) => (tick: number) =>
            (tick % beat) % (Math.floor(tick / part) % 2 ? other : step) === 0,
        ),
      ),
    ),
    ...[quarter / 2, beat].flatMap((step) =>
      places.map(
        (accent) => (tick: number) =>
          (tick % beat) % step === 0 || tick % beat === accent,
      ),
    ),
  ];
  let kept = new Set(onsets);
  let best = judge(kept);
  const consider = (choice: Set<Onset>) => {
    const score = choice.size ? judge(choice) : -Infinity;
    if (score <= best + 1e-9) return false;
    best = score;
    kept = choice;
    return true;
  };
  for (const fits of rhythms)
    consider(
      new Set(
        onsets.filter(
          ({ tick, fixed, muted }) => fixed || (!muted && fits(tick)),
        ),
      ),
    );
  // A figure played twice in a bar has to change the same way both times.
  const half = bar.calculateDuration() / 2;
  const twins = new Map(
    onsets.map((onset) => [
      onset,
      onsets.find(
        (other) =>
          Math.abs(other.tick - onset.tick) === half && isRepeat(other, onset),
      ),
    ]),
  );
  const twice = onsets.every((onset) => twins.get(onset));
  const units = [
    ...triplets.map(([, ...rest]) => rest),
    ...onsets
      .filter((onset) => !triplets.some((group) => group.indexOf(onset) > 0))
      .map((onset) => [onset]),
  ].filter((unit) => !unit.some(({ fixed }) => fixed));
  for (let better = true; better;) {
    better = false;
    const from = kept;
    for (const unit of units) {
      const choice = new Set(from);
      for (const one of twice
        ? unit.flatMap((onset) => [onset, twins.get(onset)!])
        : unit)
        if (from.has(unit[0])) choice.delete(one);
        else choice.add(one);
      better = consider(choice) || better;
    }
  }
  return onsets.filter((onset) => !kept.has(onset));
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

function attackAt(note: model.Note) {
  while (note.tieOrigin) note = note.tieOrigin;
  return note.beat.absoluteDisplayStart;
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
              beat.notes.some(
                (heard) =>
                  heard.string === note.string &&
                  // One note written in two voices is no clash.
                  !(
                    heard.fret === note.fret &&
                    attackAt(heard) === attackAt(note)
                  ),
              ),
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
    // The held note may already be tied to a later one.
    note.tieDestination = from.tieDestination;
    if (note.tieDestination) note.tieDestination.tieOrigin = note;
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
  for (const voice of bar.voices) {
    // A tie in front of a dropped note can join the longer note.
    for (let i = voice.beats.length - 2; i > 0; i--) {
      const [held, beat, next] = voice.beats.slice(i - 1);
      if (
        beat.notes.length &&
        beat.notes.length === held.notes.length &&
        silenced.has(next) &&
        canHold(held, beat) &&
        beat.notes.every(
          (note) =>
            note.tieOrigin?.beat === held &&
            !note.tieDestination &&
            !Object.values(noteTechniques(note)).some(Boolean),
        )
      ) {
        for (const note of [...beat.notes]) {
          unlinkNote(note);
          beat.removeNote(note);
        }
        silenced.add(beat);
      }
    }
    holdNotes(voice, silenced);
  }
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
    const changes = masterBar.tempoAutomations
      // Some files hold a tempo of 0.
      .filter(({ value }) => value > 0)
      .map((change) => ({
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
        masterBar,
        secondsAt(duration),
        level,
      );
      dropOnsets(dropped, bar);
      removed += dropped.reduce((sum, { notes }) => sum + notes.length, 0);
    }
  }
  return removed;
}

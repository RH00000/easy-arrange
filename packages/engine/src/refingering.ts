import { model } from "@coderline/alphatab";
import {
  barreWidth,
  difficultyProfiles,
  hasEasyFingering,
  isChordShape,
  isBarreShape,
  isEasyChord,
  isHardBarre,
  isLightFourNoteVoicing,
  placeHand,
  type HandRange,
} from "./passage";
import { readAttacks, type Attack, type Position } from "./voicing";

type Shape = { attack: Attack; position: Position }[];
type Grip = {
  fresh: Shape;
  /** Whether it stretches past the level's limit. */
  wide: boolean;
  strings: number[];
  cost: number;
  original: boolean;
};

type State = {
  previous?: State;
  fresh: Shape;
  held: Shape;
  hand: HandRange | undefined;
  /** When the hand last fretted something, in seconds. */
  frettedAt: number;
  strings: number[];
  /** How many strings the last note is from its written one. */
  offset: number | undefined;
  /** The notes of the last few attacks, latest first. */
  recent?: Shape;
  /** Whether the hand moved more than a fret to get here. */
  jumped: boolean;
  /** Where the fingers have been since the hand last moved. */
  pressed: Set<string>;
  /** Hand moves so far in the bar. */
  shifts: number;
  cost: number;
  original: boolean;
};

const comfort = {
  1: { shiftSeconds: 0.6, stretch: 60, fretEffort: 1 / 40 },
  2: { shiftSeconds: 0.3, stretch: 70, fretEffort: 1 / 120 },
} as const;
// Each step keeps only the easiest choices, so dense scores stay fast.
const statesKept = 24;
const gripsTried = 32;
// A path this much worse than the best one so far almost never catches up.
const costMargin = 10;
// The widest stretch an advanced player can hold, in millimeters.
const longestReach = 130;

/**
 * How bad it is to cut each note off, by the later note that would do it.
 * Only notes written on another string count, because the import lets them ring together.
 */
function ringLosses(attacks: Attack[], fretSpan: number) {
  const losses = new Map<Attack, Map<Attack, number>>();
  const next = new Map<Attack, Attack>();
  const before = new Map<Attack, Attack>();
  const last = new Map<string, Attack>();
  for (const attack of attacks) {
    const { key } = attack.original;
    const previous = last.get(key);
    if (previous) {
      next.set(previous, attack);
      before.set(attack, previous);
    }
    last.set(key, attack);
  }
  last.clear();
  // A note that comes back on its string belongs to a held shape or a pedal.
  const returns = (from: Attack | undefined, to: Attack | undefined) =>
    from && to && from.pitch === to.pitch && to.start - from.start <= 3840;
  for (const attack of attacks) {
    const cuts = new Map<Attack, number>();
    for (const [key, other] of last) {
      if (attack.start - other.start > 960) last.delete(key);
      else if (
        other.start < attack.start &&
        key !== attack.original.key &&
        (!other.original.fret ||
          !attack.original.fret ||
          Math.abs(other.original.fret - attack.original.fret) <= fretSpan)
      )
        cuts.set(
          other,
          returns(other, next.get(other)) || returns(before.get(attack), attack)
            ? 3
            : Math.abs(other.pitch - attack.pitch) > 2
              ? 1.5
              : 0.1,
        );
    }
    losses.set(attack, cuts);
    last.set(attack.original.key, attack);
  }
  return losses;
}

/** When the hand has to let go of ringing notes in the import, because it goes somewhere else. */
function findLetGo(attacks: Attack[], fretSpan: number) {
  const letGo = new Map<Attack, number>();
  let ringing: Attack[] = [];
  for (const attack of attacks) {
    const { fret } = attack.original;
    ringing = ringing.filter((held) => {
      if (held.end <= attack.start) return false;
      if (!fret || Math.abs(held.original.fret - fret) <= fretSpan) return true;
      letGo.set(held, attack.start);
      return false;
    });
    if (fret && attack.notes.some((note) => note.isLetRing))
      ringing.push(attack);
  }
  return letGo;
}

function staffOf(attack: Attack) {
  return attack.notes[0].beat.voice.bar.staff;
}

function barreReplaced(beat: model.Beat, capo: number) {
  const delta = capo - beat.voice.bar.staff.capo;
  return (
    delta > 0 &&
    (!beat.isBarre || beat.barreFret === delta) &&
    (beat.chord?.barreFrets.every((fret) => fret === delta) ?? true)
  );
}

/** Turns ticks, asked for in ascending order, into seconds. */
function clock(score: model.Score) {
  const changes = score.masterBars.flatMap((bar) =>
    bar.tempoAutomations
      // Some files hold a tempo of 0.
      .filter(({ value }) => value > 0)
      .map(({ ratioPosition, value }) => ({
        tick: bar.start + ratioPosition * bar.calculateDuration(),
        tempo: value,
      })),
  );
  let tempo = score.tempo || 120;
  let last = 0;
  let seconds = 0;
  let next = 0;
  function advance(tick: number) {
    seconds += ((tick - last) / 960) * (60 / tempo);
    last = tick;
  }
  return (tick: number) => {
    for (; changes[next]?.tick <= tick; next++) {
      advance(changes[next].tick);
      tempo = changes[next].tempo;
    }
    advance(tick);
    return seconds;
  };
}

/** The distance between two frets, which are wider apart near the nut. */
function stretchMm(low: number, high: number) {
  return 648 * (2 ** (-low / 12) - 2 ** (-high / 12));
}

/** How many strings a shape is from its written place. */
function offsetOf([{ attack, position }]: Shape) {
  return position.string - attack.original.string;
}

function fretRange(shape: Shape) {
  let low = Infinity;
  let high = 0;
  for (const { attack, position } of shape) {
    if (position.fret <= 0 || attack.notes[0].isDead) continue;
    low = Math.min(low, position.fret);
    high = Math.max(high, position.fret);
  }
  return { low, high };
}

/** Techniques that depend on the string or fret, or that say nothing about where the hand is. */
function mustStay({ notes }: Attack) {
  return notes.some(
    (note) =>
      !note.isStringed ||
      note.isDead ||
      note.isHarmonic ||
      note.hasBend ||
      note.isLeftHandTapped ||
      note.isTrill ||
      note.string !== notes[0].string ||
      note.beat.voice.bar.staff !== notes[0].beat.voice.bar.staff ||
      note.beat.graceType !== model.GraceType.None ||
      note.beat.tap ||
      note.beat.slap ||
      note.beat.pop ||
      note.beat.brushType !== model.BrushType.None ||
      note.beat.hasRasgueado ||
      note.beat.hasWhammyBar,
  );
}

/** The note that cuts a let-ring note off, by the same rule as `noteEnd`: the next one on its string in its voice. */
function findCutter(note: model.Note) {
  if (!note.isLetRing) return;
  const { beat } = note;
  const limit =
    beat.absolutePlaybackStart + beat.voice.bar.masterBar.calculateDuration();
  for (
    let next = beat.nextBeat;
    // A voice may end before its bar does, so there can be a gap before the cut.
    next && !next.isRest && next.absolutePlaybackStart < limit;
    next = next.nextBeat
  ) {
    const cutter = next.getNoteOnString(note.string);
    if (cutter) return cutter;
  }
}

/**
 * Finds the attacks that must share a string: the two ends of a hammer-on, pull-off or slide,
 * and a ringing note with the note that cuts it off. A chain with a fixed note is fixed as a whole.
 */
function linkAttacks(attacks: Attack[]) {
  const attackOf = new Map(
    attacks.flatMap((attack) => attack.notes.map((note) => [note, attack])),
  );
  const origins = new Map<Attack, Attack[]>();
  const targets = new Map<Attack, Attack[]>();
  const fixed = new Set(attacks.filter(mustStay));
  function link(from: Attack, to: Attack) {
    if (from === to) return;
    origins.set(to, [...(origins.get(to) ?? []), from]);
    targets.set(from, [...(targets.get(from) ?? []), to]);
  }
  for (const attack of attacks) {
    const { key } = attack.original;
    for (const note of attack.notes) {
      const cutter = findCutter(note);
      if (!cutter) continue;
      const target = attackOf.get(cutter);
      if (target) link(attack, target);
      else fixed.add(attack);
    }
    for (const { hammerPullDestination, slideTarget } of attack.notes) {
      for (const note of [hammerPullDestination, slideTarget]) {
        if (!note) continue;
        const target = attackOf.get(note);
        if (target && target.original.key === key) link(attack, target);
        else fixed.add(attack);
      }
    }
  }
  for (const attack of fixed) {
    // A set also visits what is added while it is being read.
    for (const linked of [
      ...(origins.get(attack) ?? []),
      ...(targets.get(attack) ?? []),
    ])
      fixed.add(linked);
  }
  return { origins, targets, fixed };
}

/**
 * Finds the most comfortable fingering of the whole part.
 * It fails when that costs `costLimit` or more. `strict` also fails when a limit can't be met. Otherwise breaking one is only very expensive.
 */
function search(
  attacks: Attack[],
  staffFrets: Map<model.Staff, number>,
  capo: number | undefined,
  level: 1 | 2,
  strict: boolean,
  costLimit = Infinity,
): { cost: number; moved: Map<model.Note, Position> } | undefined {
  const limits = difficultyProfiles[level];
  const { shiftSeconds, stretch, fretEffort } = comfort[level];
  const { origins, targets, fixed } = linkAttacks(attacks);
  const losses = ringLosses(attacks, limits.fretSpan);
  const letGo = findLetGo(attacks, limits.fretSpan);
  const releases = new Map(
    attacks.map((attack) => [
      attack,
      Math.max(
        attack.end,
        ...(targets.get(attack) ?? []).map(({ start }) => start),
      ),
    ]),
  );

  /** The unit's playable positions, by how far it moves across the strings. */
  function listOptions(unit: Attack[]): Shape[] | undefined {
    const written = unit.map((attack) => ({
      attack,
      position: attack.original,
    }));
    const staff = staffOf(unit[0]);
    const nextCapo = capo ?? staff.capo;
    const barred = unit
      .flatMap(({ notes }) => notes.map(({ beat }) => beat))
      .filter((beat) => barreWidth(beat) > 0);
    const replacesBarre =
      barred.length > 0 &&
      barred.every((beat) => barreReplaced(beat, nextCapo));
    if (
      strict &&
      !replacesBarre &&
      barred.some((beat) => isHardBarre(beat, level))
    )
      return;
    if (
      unit.some((attack) => fixed.has(attack)) ||
      (barred.length > 0 && !replacesBarre)
    )
      return nextCapo === staff.capo ? [written] : undefined;

    const { tuning } = staff;
    const options: Shape[] = [];
    for (let offset = 1 - tuning.length; offset < tuning.length; offset++) {
      if (replacesBarre && offset) continue;
      const shape: Shape = [];
      for (const attack of unit) {
        const { string, fret } = attack.original;
        const nextString = string + offset;
        const nextFret =
          tuning[tuning.length - string] +
          fret +
          staff.capo -
          tuning[tuning.length - nextString] -
          nextCapo;
        const needsFret = attack.notes.some(
          (note) =>
            note.slideOrigin ||
            note.slideInType !== model.SlideInType.None ||
            note.slideOutType !== model.SlideOutType.None ||
            note.vibrato !== model.VibratoType.None,
        );
        if (
          !(nextFret >= (needsFret && fret > 0 ? 1 : 0)) ||
          nextFret + nextCapo > staffFrets.get(staff)!
        )
          break;
        shape.push({
          attack,
          position:
            nextFret === fret && !offset
              ? attack.original
              : {
                  string: nextString,
                  fret: nextFret,
                  key: `${staff.index}:${nextString}`,
                },
        });
      }
      if (shape.length < unit.length) continue;
      const shift = shape[0].position.fret - unit[0].original.fret;
      // A chord has to look the same on its new strings.
      if (
        offset &&
        shape.some(
          ({ attack, position }) =>
            position.fret - attack.original.fret !== shift,
        )
      )
        continue;
      options.push(shape);
    }
    return options.length ? options : undefined;
  }

  // A chord shape moves as a whole.
  const together = new Map<Attack | model.Beat, Attack[]>();
  for (const attack of attacks) {
    const key = attack.chord ?? attack;
    const unit = together.get(key);
    if (unit) unit.push(attack);
    else together.set(key, [attack]);
  }
  const unitOf = new Map<Attack, Attack[]>();
  const choices = new Map<Attack[], Shape[]>();
  for (const unit of together.values()) {
    const options = listOptions(unit);
    if (!options) return;
    choices.set(unit, options);
    for (const attack of unit) unitOf.set(attack, unit);
  }
  // Linked notes share a string, so each can only go where all the others can follow.
  const unchecked = new Set(together.values());
  for (const unit of unchecked) {
    unchecked.delete(unit);
    const offsets = new Set(choices.get(unit)!.map(offsetOf));
    for (const attack of unit) {
      for (const linked of [
        ...(origins.get(attack) ?? []),
        ...(targets.get(attack) ?? []),
      ]) {
        const other = unitOf.get(linked)!;
        const all = choices.get(other)!;
        const left = all.filter((shape) => offsets.has(offsetOf(shape)));
        if (left.length === all.length) continue;
        if (!left.length) return;
        choices.set(other, left);
        unchecked.add(other);
      }
    }
  }

  /** Keeps notes as written, with all they are linked to. Returns the first attack that this changes. */
  function pin(blocking: Attack[]) {
    let first = Infinity;
    const units = new Set(blocking.map((attack) => unitOf.get(attack)!));
    for (const unit of units) {
      const all = choices.get(unit)!;
      const written = all.filter((shape) =>
        shape.every(({ attack, position }) => position === attack.original),
      );
      if (written.length === all.length) continue;
      choices.set(unit, written);
      for (const attack of unit) {
        first = Math.min(first, indexOf.get(attack)!);
        for (const linked of [
          ...(origins.get(attack) ?? []),
          ...(targets.get(attack) ?? []),
        ])
          units.add(unitOf.get(linked)!);
      }
    }
    return first;
  }

  /** Every way to play the notes that start together, easiest first. */
  function listGrips(starts: Attack[]): Grip[] {
    const units = [...new Set(starts.map((attack) => unitOf.get(attack)!))].map(
      (unit) => choices.get(unit)!,
    );
    const grips: Grip[] = [];
    let budget = 4_000;
    function add(fresh: Shape, wide = false) {
      let cost = 0;
      // Behind a capo the frets are easier to press, but the hand is still up the neck.
      const reach = (capo ?? staffOf(starts[0]).capo) * 0.4;
      for (const { attack, position } of fresh) {
        const { fret } = position;
        if (fret > 0) cost += (fret + reach) ** 2 * fretEffort;
        if (position.string !== attack.original.string)
          cost += attack.chord ? 0.3 : 0.45 / fresh.length;
      }
      grips.push({
        fresh,
        wide,
        strings: [
          ...new Set(fresh.map(({ position }) => position.string)),
        ].sort((a, b) => a - b),
        cost,
        original: fresh.every(
          ({ attack, position }) => position === attack.original,
        ),
      });
    }
    function place(i: number, fresh: Shape, used: Set<string>) {
      if (--budget < 0) return;
      if (i === units.length) {
        const { low, high } = fretRange(fresh);
        const wide = high - low > limits.fretSpan;
        // Linked notes may have no other way on.
        if (!wide || !strict) add(fresh, wide);
        return;
      }
      for (const option of units[i]) {
        if (option.some(({ position }) => used.has(position.key))) continue;
        place(
          i + 1,
          [...fresh, ...option],
          new Set([...used, ...option.map(({ position }) => position.key)]),
        );
      }
    }
    place(0, [], new Set());
    grips.sort((a, b) => +a.wide - +b.wide || a.cost - b.cost);
    grips.length = Math.min(grips.length, gripsTried);
    // The written fingering stays a choice, even when it breaks a limit.
    if (!strict && !grips.some(({ original }) => original))
      add(starts.map((attack) => ({ attack, position: attack.original })));
    return grips;
  }

  function isEasyShape(shape: Shape) {
    const origin = shape[0].attack.notes[0].beat;
    return (
      isChordShape(origin) &&
      shape.length === origin.notes.length &&
      shape.every(({ attack }) => attack.notes[0].beat === origin) &&
      origin.notes.every((note) => !note.isTieDestination) &&
      (barreWidth(origin) === 0 ||
        // A marked barre that stays put keeps its written frets.
        (shape.every(({ attack, position }) => position === attack.original) &&
          isEasyChord(origin, level)) ||
        (capo !== undefined && barreReplaced(origin, capo))) &&
      hasEasyFingering(
        origin.voice.bar.staff,
        shape.map(({ attack, position }) => ({
          string: position.string,
          fret: position.fret,
          isDead: attack.notes[0].isDead,
        })),
        level,
      )
    );
  }

  function tooManyNotes(sounding: Shape) {
    return (
      sounding.length > limits.chordSize &&
      !isEasyShape(sounding) &&
      !(
        level === 1 &&
        isLightFourNoteVoicing(
          sounding.map(({ attack, position }) => ({
            staff: staffOf(attack),
            ...position,
          })),
        )
      )
    );
  }

  /** The notes of the last few attacks, latest first. */
  function recent(state: State) {
    if (!state.recent) {
      state.recent = [];
      let from: State | undefined = state;
      for (let i = 0; from && i < 3; i++, from = from.previous)
        state.recent.push(...from.fresh);
    }
    return state.recent;
  }

  /** How much work it is to get from one grip to the next. */
  function moveTo(
    state: State,
    { fresh, strings, cost, original }: Grip,
    tick: number,
    seconds: number,
    startsBar: boolean,
  ): State | undefined {
    for (const { attack, position } of fresh) {
      const holder = state.held.find(
        (held) => held.position.key === position.key,
      );
      if (
        holder &&
        releases.get(holder.attack)! > tick &&
        // The import may already cut a note off, but moving one there would shorten it.
        (strict ||
          position !== attack.original ||
          holder.position !== holder.attack.original)
      )
        return;
      if (
        origins
          .get(attack)
          ?.some(
            (origin) =>
              state.held.find((held) => held.attack === origin)?.position
                .key !== position.key,
          )
      )
        return;
    }
    const held = state.held.filter(
      ({ attack }) =>
        attack.end > tick && (strict || !(letGo.get(attack)! <= tick)),
    );
    const sounding = [...held, ...fresh];
    if (strict && tooManyNotes(sounding)) return;
    const { low, high } = fretRange(sounding);
    const nut = capo ?? staffOf(fresh[0].attack).capo;
    const reach = high ? stretchMm(low + nut, high + nut) : 0;
    let total = state.cost + cost;
    if (high - low > limits.fretSpan) {
      if (strict) return;
      // The same frets are further apart near the nut.
      total += 200 + 50 * (high - low - limits.fretSpan) + 0.3 * reach;
    }
    const next: State = {
      previous: state,
      fresh,
      held: [...state.held, ...fresh],
      hand: state.hand,
      frettedAt: state.frettedAt,
      offset: state.offset,
      strings,
      jumped: false,
      pressed: state.pressed,
      shifts: startsBar ? 0 : state.shifts,
      cost: total,
      original: state.original && original,
    };
    if (fretRange(fresh).high) {
      next.cost += Math.max(0, reach - stretch) / 10;
      const { hand, movement } = placeHand(state.hand, low, high);
      // Reaching one fret further barely moves the hand.
      const effort = movement > 1 ? 2 + movement : 0.25;
      next.jumped = movement > 1;
      if (movement) {
        const time = Math.max(0.01, seconds - state.frettedAt);
        next.cost += effort * Math.min(12, Math.max(0.2, shiftSeconds / time));
        next.shifts++;
        // A new capo is only worth it when it makes the whole part fit.
        if (capo !== undefined && next.shifts > limits.positionShifts) return;
      }
      next.hand = hand;
      next.frettedAt = seconds;
    }
    const notes = recent(state);
    for (const { attack, position } of fresh) {
      const { fret, key } = position;
      const last = notes.find(
        (other) =>
          other.attack.pitch === attack.pitch &&
          other.attack.original.key === attack.original.key,
      );
      // A repeated note is easiest to follow, and to read, in one place.
      if (last && last.position.key !== key) next.cost += 4;
      const cut = notes.find((other) => other.position.key === key);
      if (cut) next.cost += losses.get(attack)!.get(cut.attack) ?? 0;
      const moved = position.string - attack.original.string;
      if (!attack.notes[0].isDead) {
        // Moving neighbors by different amounts breaks up a written hand shape.
        if (moved !== (next.offset ?? moved)) next.cost += 0.8;
        next.offset = moved;
      }
      if (
        fret > 0 &&
        !attack.notes[0].isDead &&
        (next.jumped || !state.pressed.has(`${key}:${fret}`))
      )
        next.cost += 0.5;
    }
    // A grip that is written as one shape slid along the neck is easiest that way.
    if (fresh.length > 1 && fresh.length === state.fresh.length) {
      const slides = fresh.map(({ attack, position }) => {
        const from = state.fresh.find(
          (other) => other.attack.original.key === attack.original.key,
        );
        return (
          from && {
            written: attack.original.fret - from.attack.original.fret,
            now: position.fret - from.position.fret,
          }
        );
      });
      if (
        slides.every((slide) => slide?.written === slides[0]?.written) &&
        slides.some((slide) => slide?.now !== slides[0]?.now)
      )
        next.cost += 4;
    }
    if (state.strings.length === 1 && strings.length === 1) {
      const crossed = Math.abs(state.strings[0] - strings[0]);
      next.cost += 0.1 * crossed + 0.5 * Math.max(0, crossed - 1);
    } else {
      next.cost +=
        0.1 * strings.filter((s) => !state.strings.includes(s)).length;
    }
    return next;
  }

  const secondsAt = clock(staffOf(attacks[0]).track.score);
  /** Copied only for the states that are kept, because it is slow. */
  function remember(state: State) {
    state.pressed = new Set(state.jumped ? [] : state.pressed);
    for (const { attack, position } of state.fresh) {
      if (!attack.notes[0].isDead)
        state.pressed.add(`${position.key}:${position.fret}`);
    }
  }

  let states: State[] = [
    {
      fresh: [],
      held: [],
      hand: undefined,
      frettedAt: -Infinity,
      offset: undefined,
      strings: [],
      jumped: false,
      pressed: new Set(),
      shifts: 0,
      // Moving the capo has to make the whole part easier, not just a few notes.
      cost: capo === undefined ? 0 : (0.17 + 0.095 * capo) * attacks.length,
      original: true,
    },
  ];
  const { masterBars } = staffOf(attacks[0]).track.score;
  const indexOf = new Map(attacks.map((attack, i) => [attack, i]));
  const steps: { states: State[]; bar: number; index: number }[] = [];
  // Going back may repeat one song's worth of notes, so dense music stays fast.
  let repeats = attacks.length;
  let bar = 0;
  let index = 0;
  while (index < attacks.length) {
    steps.push({ states, bar, index });
    const tick = attacks[index].start;
    const seconds = secondsAt(tick);
    const previousBar = bar;
    while (masterBars[bar + 1]?.start <= tick) bar++;
    const starts: Attack[] = [];
    while (attacks[index]?.start === tick) starts.push(attacks[index++]);
    const nextTick = attacks[index]?.start ?? Infinity;
    const grips = listGrips(starts);
    const next = new Map<string, State>();
    let lowest = Infinity;
    let stuck = !strict && !states[0].original;
    for (const state of states) {
      for (const grip of grips) {
        if (
          state.cost + grip.cost > lowest + costMargin &&
          !(state.original && grip.original)
        ) {
          stuck = false;
          continue;
        }
        const moved = moveTo(state, grip, tick, seconds, bar !== previousBar);
        if (!moved || moved.cost >= costLimit) continue;
        if (!state.original) stuck = false;
        moved.held = moved.held.filter(({ attack }) => {
          const release = releases.get(attack)!;
          return (
            release > nextTick || (release === nextTick && targets.has(attack))
          );
        });
        lowest = Math.min(lowest, moved.cost);
        const key = `${capo === undefined ? "" : moved.shifts}:${moved.hand?.low}-${moved.hand?.high}:${moved.strings}:${moved.held.map(({ position }) => position.key)}`;
        const best = next.get(key);
        if (!best || moved.cost < best.cost) next.set(key, moved);
        // This path can always go on, whatever the limits.
        if (moved.original && !strict) next.set("original", moved);
      }
    }
    if (stuck && repeats > 0) {
      // Only the import can go on from here. Keep the notes in the way as written and go back to the first of them.
      const first = pin([
        ...starts,
        ...states[0].held.map(({ attack }) => attack),
      ]);
      if (first < index) {
        repeats -= index - first;
        while (steps.at(-1)!.index > first) steps.pop();
        ({ states, bar, index } = steps.pop()!);
        continue;
      }
    }
    if (!next.size) return;
    states = [...next.values()].sort((a, b) => a.cost - b.cost);
    const original = next.get("original");
    states.length = Math.min(states.length, statesKept);
    if (original && !states.includes(original)) states.push(original);
    for (const state of states) remember(state);
  }

  let best: State | undefined = states.reduce((a, b) =>
    b.cost < a.cost ? b : a,
  );
  const { cost } = best;
  const moved = new Map<model.Note, Position>();
  for (; best; best = best.previous) {
    for (const { attack, position } of best.fresh) {
      if (position !== attack.original) {
        for (const note of attack.notes) moved.set(note, position);
      }
    }
  }
  return { cost, moved };
}

export function planRefingering(
  notes: model.Note[],
  level: 1 | 2,
  byPassage = false,
) {
  const attacks = readAttacks(notes, new Set());
  if (!attacks.length) return;
  // A written shape that no hand can hold isn't worth keeping whole.
  const shapes = new Map<model.Beat, Shape>();
  for (const attack of attacks) {
    if (!attack.chord) continue;
    const shape = shapes.get(attack.chord) ?? [];
    shape.push({ attack, position: attack.original });
    shapes.set(attack.chord, shape);
  }
  for (const [chord, shape] of shapes) {
    const { low, high } = fretRange(shape);
    const { capo } = chord.voice.bar.staff;
    if (high && stretchMm(low + capo, high + capo) > longestReach)
      for (const { attack } of shape) attack.chord = undefined;
  }
  const staffFrets = new Map<model.Staff, number>();
  for (const attack of attacks) {
    const staff = staffOf(attack);
    staffFrets.set(
      staff,
      Math.max(staffFrets.get(staff) ?? 24, attack.original.fret + staff.capo),
    );
  }
  const staves = [...staffFrets.keys()];
  const covered = new Set(attacks.flatMap((attack) => attack.notes));
  const fixedCapos = new Set(
    notes
      .filter((note) => note.isStringed && !covered.has(note))
      .map((note) => note.beat.voice.bar.staff),
  );
  const candidates = [
    undefined,
    // A part that breaks a limit anyway keeps its capo.
    ...(byPassage ? [] : [0, 1, 2, 3, 4, 5]).filter(
      (fret) =>
        !staves.every((staff) => staff.capo === fret) &&
        [...fixedCapos].every((staff) => staff.capo === fret),
    ),
  ];
  let best:
    (ReturnType<typeof search> & { capo: number | undefined }) | undefined;
  for (const capo of candidates) {
    const result = search(
      attacks,
      staffFrets,
      capo,
      level,
      !byPassage,
      best?.cost,
    );
    if (result) best = { ...result, capo };
    // A player who can hold these barres doesn't need a capo to avoid them.
    if (
      result &&
      capo === undefined &&
      notes.some(({ beat }) =>
        isBarreShape(beat.voice.bar.staff, beat.notes, level),
      )
    )
      break;
  }
  if (!best) return;
  const capos = new Map<model.Staff, number>();
  if (best.capo !== undefined) {
    for (const staff of staves) {
      if (staff.capo !== best.capo) capos.set(staff, best.capo);
    }
  }
  return { moved: best.moved, capos, removed: [] };
}

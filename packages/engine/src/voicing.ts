import { model } from "@coderline/alphatab";
import {
  difficultyProfiles,
  isChordShape,
  isLightFourNoteVoicing,
  noteEnd,
} from "./passage";

export type Position = { string: number; fret: number; key: string };

export type Attack = {
  notes: model.Note[];
  start: number;
  end: number;
  pitch: number;
  /** The beat, when it is a chord held as one shape. */
  chord: model.Beat | undefined;
  required: boolean;
  fixed: boolean;
  original: Position;
  position: Position;
  removed: boolean;
};

function fixedFingering(note: model.Note) {
  return (
    !note.isStringed ||
    note.isDead ||
    note.isHarmonic ||
    note.hasBend ||
    note.isLetRing ||
    note.isLeftHandTapped ||
    note.isTrill ||
    note.hammerPullOrigin !== null ||
    note.isHammerPullOrigin ||
    note.slideOrigin !== null ||
    note.slideInType !== model.SlideInType.None ||
    note.slideOutType !== model.SlideOutType.None ||
    note.slurOrigin !== null ||
    note.slurDestination !== null
  );
}

/** alphaTab relinks a hammer-on or slide to the next note on its string, so notes in between must stay put. */
export function findBeatsInsideLinks(notes: model.Note[]) {
  const insideLink = new Set<model.Beat>();
  for (const { beat, hammerPullDestination, slideTarget } of notes) {
    for (const target of [hammerPullDestination, slideTarget]) {
      if (!target) continue;
      for (
        let next = beat.nextBeat;
        next && next !== target.beat;
        next = next.nextBeat
      )
        insideLink.add(next);
    }
  }
  return insideLink;
}

/** Joins one note written in two voices, since the hand plays it once. */
function mergeUnisons(attacks: Attack[]) {
  const merged = new Map<string, Attack>();
  for (const attack of attacks) {
    const key = `${attack.start}:${attack.original.key}:${attack.pitch}`;
    const twin = merged.get(key);
    if (!twin) {
      merged.set(key, attack);
      continue;
    }
    // The chord's own note goes first, because it says which shape this belongs to.
    twin.notes = attack.chord
      ? [...attack.notes, ...twin.notes]
      : [...twin.notes, ...attack.notes];
    twin.end = Math.max(twin.end, attack.end);
    twin.chord ??= attack.chord;
    twin.required ||= attack.required;
    twin.fixed ||= attack.fixed;
  }
  return [...merged.values()];
}

export function readAttacks(
  notes: Iterable<model.Note>,
  melody: ReadonlySet<model.Note>,
) {
  const attacks: Attack[] = [];
  const allNotes = [...notes];
  const insideLink = findBeatsInsideLinks(allNotes);
  for (const note of allNotes) {
    const staff = note.beat.voice.bar.staff;
    if (!staff.isStringed || staff.isPercussion || note.isTieDestination)
      continue;
    const start = note.beat.absolutePlaybackStart;
    const chain = [note];
    for (let next = note.tieDestination; next; next = next.tieDestination) {
      chain.push(next);
    }
    const end = Math.max(...chain.map(noteEnd));
    if (end <= start) continue;
    const fixed = chain.some(
      (part) =>
        fixedFingering(part) ||
        part.beat.graceType !== model.GraceType.None ||
        insideLink.has(part.beat) ||
        part.string !== note.string ||
        part.beat.voice.bar.staff !== staff,
    );
    const original = {
      string: note.string,
      fret: note.isStringed ? note.fret : 0,
      key: note.isStringed
        ? `${staff.index}:${note.string}`
        : `note:${note.id}`,
    };
    attacks.push({
      notes: chain,
      start,
      end,
      pitch: note.realValue,
      chord: isChordShape(note.beat) ? note.beat : undefined,
      required: fixed || chain.some((part) => melody.has(part)),
      fixed,
      original,
      position: original,
      removed: false,
    });
  }
  return mergeUnisons(attacks).sort((a, b) => a.start - b.start);
}

/** The later beats in the voice that start while a let-ring note still sounds. */
export function* beatsUnderRing(note: model.Note) {
  if (!note.isLetRing) return;
  const end = noteEnd(note);
  for (
    let next = note.beat.nextBeat;
    next && next.absolutePlaybackStart < end;
    next = next.nextBeat
  )
    yield next;
}

function span(positions: Iterable<Position>) {
  let min = Infinity;
  let max = 0;
  for (const { fret } of positions) {
    if (fret <= 0) continue;
    min = Math.min(min, fret);
    max = Math.max(max, fret);
  }
  return max ? max - min : 0;
}

function harmonyOrder(active: Attack[]) {
  const pitchClass = (pitch: number) => ((pitch % 12) + 12) % 12;
  const names = ["C", "D", "E", "F", "G", "A", "B"];
  const rootClasses = [0, 2, 4, 5, 7, 9, 11];
  const bass = Math.min(...active.map((attack) => attack.pitch));
  const chord = active
    .map((attack) => attack.notes[0].beat.chord?.name)
    .find((name) => /^[A-G]/.test(name ?? ""));
  const namedRoot = chord?.match(/^([A-G])([#b♯♭])?/);
  const accidental = namedRoot?.[2];
  const alteration =
    accidental === "#" || accidental === "♯"
      ? 1
      : accidental === "b" || accidental === "♭"
        ? -1
        : 0;
  const root = namedRoot
    ? pitchClass(rootClasses[names.indexOf(namedRoot[1])] + alteration)
    : pitchClass(bass);
  const lowToHigh = [...active].sort((a, b) => a.pitch - b.pitch);
  const rootNote = lowToHigh.find(
    (attack) => pitchClass(attack.pitch) === root,
  );
  const fifth = lowToHigh.find(
    (attack) => pitchClass(attack.pitch) === (root + 7) % 12,
  );
  const octave = lowToHigh.find(
    (attack) =>
      rootNote &&
      attack.pitch > rootNote.pitch &&
      pitchClass(attack.pitch) === root,
  );
  function priority(attack: Attack) {
    if (attack.required) return -1;
    if (attack === rootNote) return 0;
    if (attack === fifth) return 1;
    if (attack === octave) return 2;
    return 3;
  }
  return [...active].sort(
    (a, b) => priority(a) - priority(b) || a.pitch - b.pitch,
  );
}

function selectPositions(
  order: Attack[],
  positions: Map<Attack, Position[]>,
  chordSize: number,
  fretSpan: number,
) {
  const windows = new Set([1]);
  for (const choices of positions.values()) {
    for (const { fret } of choices) if (fret > 0) windows.add(fret);
  }
  let best = new Map<Attack, Position>();
  let bestPriority = Infinity;
  let bestMoves = Infinity;
  for (const lowest of windows) {
    const chosen = new Map<Attack, Position>();
    const occupied = new Map<string, Attack>();
    function place(attack: Attack, visited: Set<string>): boolean {
      for (const position of positions.get(attack) ?? []) {
        if (
          position.fret > 0 &&
          (position.fret < lowest || position.fret > lowest + fretSpan)
        )
          continue;
        if (visited.has(position.key)) continue;
        visited.add(position.key);
        const occupant = occupied.get(position.key);
        if (occupant && !place(occupant, visited)) continue;
        occupied.set(position.key, attack);
        chosen.set(attack, position);
        return true;
      }
      return false;
    }
    let priority = 0;
    for (let i = 0; i < order.length && chosen.size < chordSize; i++) {
      if (place(order[i], new Set())) priority += i;
    }
    if (order.some((attack) => attack.required && !chosen.has(attack)))
      continue;
    const moves = [...chosen].filter(
      ([attack, position]) => position !== attack.original,
    ).length;
    if (
      chosen.size > best.size ||
      (chosen.size === best.size &&
        (priority < bestPriority ||
          (priority === bestPriority && moves < bestMoves)))
    ) {
      best = chosen;
      bestPriority = priority;
      bestMoves = moves;
    }
  }
  return best;
}

export function protectLetRingCutoffs(attacks: Attack[]) {
  const ringEnds = new Map<string, Set<number>>();
  for (const attack of attacks) {
    if (ringEnds.get(attack.original.key)?.has(attack.start)) {
      // Keep attacks that cut off a sustained note on this string.
      attack.required = true;
      attack.fixed = true;
    }
    if (attack.notes.some((note) => note.isLetRing)) {
      const ends = ringEnds.get(attack.original.key) ?? new Set<number>();
      ends.add(attack.end);
      ringEnds.set(attack.original.key, ends);
    }
  }
}

export function planVoicings(
  notes: Iterable<model.Note>,
  melody: ReadonlySet<model.Note>,
  level: 1 | 2,
) {
  const limits = difficultyProfiles[level];
  const attacks = readAttacks(notes, melody);
  protectLetRingCutoffs(attacks);
  // Part of a chord can be harder to strum than all of it, so a hard one is kept and flagged.
  for (const attack of attacks) {
    if (attack.chord) attack.required = attack.fixed = true;
  }
  // An emptied beat becomes a rest, which would cut off a ringing note. Keep its top note.
  const attackOf = new Map(
    attacks.flatMap((attack) => attack.notes.map((note) => [note, attack])),
  );
  for (const note of attackOf.keys()) {
    for (const { notes } of beatsUnderRing(note)) {
      if (!notes.length) continue;
      const top = notes.reduce((a, b) => (b.realValue > a.realValue ? b : a));
      const attack = attackOf.get(top);
      if (attack) attack.required = true;
    }
  }
  const stringStarts = new Map<string, number[]>();
  const highestFret = new Map<model.Staff, number>();
  for (const attack of attacks) {
    const starts = stringStarts.get(attack.original.key) ?? [];
    starts.push(attack.start);
    stringStarts.set(attack.original.key, starts);
    const staff = attack.notes[0].beat.voice.bar.staff;
    highestFret.set(
      staff,
      Math.max(highestFret.get(staff) ?? 24, attack.original.fret),
    );
  }
  function overlapsLaterAttack(key: string, attack: Attack) {
    const starts = stringStarts.get(key) ?? [];
    let first = 0;
    let last = starts.length;
    while (first < last) {
      const middle = (first + last) >>> 1;
      if (starts[middle] <= attack.start) first = middle + 1;
      else last = middle;
    }
    return first < starts.length && starts[first] < attack.end;
  }
  function choices(attack: Attack, tick: number) {
    if (attack.fixed || attack.start < tick) return [attack.position];
    const staff = attack.notes[0].beat.voice.bar.staff;
    const { tuning } = staff;
    const tuningPitch = tuning[tuning.length - attack.original.string];
    const positions = [attack.original];
    for (let string = 1; string <= tuning.length; string++) {
      if (string === attack.original.string) continue;
      const fret =
        tuningPitch + attack.original.fret - tuning[tuning.length - string];
      const key = `${staff.index}:${string}`;
      if (
        fret >= 0 &&
        fret <= (highestFret.get(staff) ?? 24) &&
        !overlapsLaterAttack(key, attack)
      ) {
        positions.push({ string, fret, key });
      }
    }
    return positions;
  }

  let active: Attack[] = [];
  let index = 0;
  while (index < attacks.length) {
    const tick = attacks[index].start;
    active = active.filter((attack) => !attack.removed && attack.end > tick);
    while (attacks[index]?.start === tick) active.push(attacks[index++]);
    if (
      (active.length <= limits.chordSize ||
        (level === 1 &&
          active.length === 4 &&
          isLightFourNoteVoicing(
            active.map(({ notes, position }) => ({
              staff: notes[0].beat.voice.bar.staff,
              ...position,
            })),
          ))) &&
      span(active.map((attack) => attack.position)) <= limits.fretSpan
    )
      continue;

    // Later notes must not take out a bass note that is already ringing.
    const bass = active.reduce((a, b) => (b.pitch < a.pitch ? b : a));
    if (bass.start < tick) bass.required = true;
    const order = harmonyOrder(active);
    const required = order.filter((attack) => attack.required).length;
    const positions = new Map(
      order.map((attack) => [attack, choices(attack, tick)]),
    );
    const size = Math.max(limits.chordSize, required);
    let result = selectPositions(order, positions, size, limits.fretSpan);
    if (!result.size)
      result = selectPositions(order, positions, size, Infinity);
    if (!result.size) continue;
    for (const attack of active) {
      const position = result.get(attack);
      if (position) attack.position = position;
      else attack.removed = true;
    }
  }

  const removed: model.Note[] = [];
  for (const attack of attacks) {
    if (attack.removed) removed.push(...attack.notes);
  }
  return { removed };
}

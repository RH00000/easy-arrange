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
import {
  protectLetRingCutoffs,
  readAttacks,
  type Attack,
  type Position,
} from "./voicing";

type Shape = { attack: Attack; position: Position }[];
type State = {
  previous?: State;
  fresh: Shape;
  held: Shape;
  hand: HandRange | undefined;
  strings: number[];
  shifts: number;
  cost: number;
  edits: number;
  keepsBar: boolean;
  keptBars: number;
};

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

function isBetter(a: State, b: State, byPassage: boolean) {
  // Moving as little as possible keeps playable bars close to the kept bars around them.
  const order = byPassage
    ? [a.keptBars - b.keptBars, a.edits - b.edits, a.cost - b.cost]
    : [a.cost - b.cost, a.edits - b.edits];
  return (order.find((difference) => difference !== 0) ?? 0) < 0;
}

/** By passage, a bar with no playable path keeps its current fingering and the search goes on. */
function search(
  attacks: Attack[],
  staffFrets: Map<model.Staff, number>,
  capo: number | undefined,
  level: 1 | 2,
  byPassage: boolean,
) {
  const limits = difficultyProfiles[level];
  const choices = new Map<Attack, Position[]>();
  const ringingStaves = new Set(
    attacks
      .filter((attack) => attack.notes.some((note) => note.isLetRing))
      .map(staffOf),
  );
  for (const attack of attacks) {
    const staff = staffOf(attack);
    const nextCapo = capo ?? staff.capo;
    const { string, fret } = attack.original;
    const bars = attack.notes
      .map((note) => note.beat)
      .filter((beat) => barreWidth(beat) > 0);
    const replacesBarre =
      bars.length > 0 && bars.every((beat) => barreReplaced(beat, nextCapo));
    if (bars.some((beat) => isHardBarre(beat, level)) && !replacesBarre) {
      if (!byPassage) return;
      choices.set(attack, []);
      continue;
    }
    if (
      attack.fixed ||
      ringingStaves.has(staff) ||
      attack.notes.some(
        ({ beat }) =>
          beat.brushType !== model.BrushType.None ||
          beat.hasRasgueado ||
          beat.hasWhammyBar,
      ) ||
      (bars.length > 0 && !replacesBarre)
    ) {
      if (nextCapo !== staff.capo) return;
      choices.set(attack, [attack.original]);
      continue;
    }

    const physicalPitch =
      staff.tuning[staff.tuning.length - string] + fret + staff.capo;
    const positions: Position[] = [];
    for (let nextString = 1; nextString <= staff.tuning.length; nextString++) {
      // A chord keeps its shape, so only the capo may change its frets.
      if ((replacesBarre || attack.chord) && nextString !== string) continue;
      const nextFret =
        physicalPitch -
        staff.tuning[staff.tuning.length - nextString] -
        nextCapo;
      if (nextFret < 0 || nextFret + nextCapo > staffFrets.get(staff)!)
        continue;
      const position =
        nextFret === fret && nextString === string
          ? attack.original
          : {
              string: nextString,
              fret: nextFret,
              key: `${staff.index}:${nextString}`,
            };
      positions.push(position);
    }
    if (!positions.length) return;
    choices.set(attack, positions);
  }

  let states: State[] = [
    {
      fresh: [],
      held: [],
      hand: undefined,
      strings: [],
      shifts: 0,
      cost: 0,
      edits: 0,
      keepsBar: false,
      keptBars: 0,
    },
  ];
  const masterBars = staffOf(attacks[0]).track.score.masterBars;
  // Running out here would look like an unplayable track, or leave every later bar unsearched.
  let totalBudget = byPassage
    ? Infinity
    : Math.max(48_000, attacks.length * 480);
  let bar = 0;
  let index = 0;
  while (index < attacks.length) {
    const firstAttack = index === 0;
    const tick = attacks[index].start;
    const previousBar = bar;
    while (masterBars[bar + 1]?.start <= tick) bar++;
    const startsBar = firstAttack || bar !== previousBar;
    const starts: Attack[] = [];
    while (attacks[index]?.start === tick) starts.push(attacks[index++]);
    const isEasyShape = (shape: Shape) => {
      const origin = shape[0].attack.notes[0].beat;
      return (
        isChordShape(origin) &&
        shape.length === origin.notes.length &&
        shape.every(({ attack }) => attack.notes[0].beat === origin) &&
        origin.notes.every((note) => !note.isTieDestination) &&
        (barreWidth(origin) === 0 ||
          // A marked barre that stays put keeps its written frets.
          (shape.every(
            ({ attack, position }) => position === attack.original,
          ) &&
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
    };
    const nextTick = attacks[index]?.start ?? Infinity;
    const next = new Map<string, State>();
    function add(state: State) {
      const { hand, shifts, strings, held, keepsBar } = state;
      const key = `${keepsBar}:${hand?.low}-${hand?.high}:${shifts}:${strings}:${held.map(({ position }) => position.key).join(",")}`;
      const best = next.get(key);
      if (!best || isBetter(state, best, byPassage)) next.set(key, state);
    }
    // ponytail: keep pathological voicing layers bounded, revisit with the four-minute benchmark.
    let budget = 12_000;
    for (const previous of states) {
      const held = previous.held.filter(({ attack }) => attack.end > tick);
      if (
        byPassage &&
        (startsBar || previous.keepsBar) &&
        held.every(({ attack, position }) => position === attack.original)
      ) {
        const fresh = starts.map((attack) => ({
          attack,
          position: attack.original,
        }));
        add({
          ...previous,
          previous,
          fresh,
          held: [...held, ...fresh].filter(
            ({ attack }) => attack.end > nextTick,
          ),
          hand: undefined,
          shifts: 0,
          keepsBar: true,
          keptBars: previous.keptBars + Number(startsBar),
        });
      }
      if (!startsBar && previous.keepsBar) continue;
      const occupied = new Set(held.map(({ position }) => position.key));
      const fresh: Shape = [];
      function place(i: number, low: number, high: number) {
        if (--budget < 0 || --totalBudget < 0) return;
        if (i < starts.length) {
          const attack = starts[i];
          for (const position of choices.get(attack)!) {
            if (occupied.has(position.key) || budget < 0 || totalBudget < 0)
              continue;
            const nextLow =
              position.fret > 0 ? Math.min(low, position.fret) : low;
            const nextHigh = Math.max(high, position.fret);
            if (nextHigh - nextLow > limits.fretSpan) continue;
            occupied.add(position.key);
            fresh.push({ attack, position });
            place(i + 1, nextLow, nextHigh);
            fresh.pop();
            occupied.delete(position.key);
          }
          return;
        }

        const sounding = [...held, ...fresh];
        if (
          sounding.length > limits.chordSize &&
          !isEasyShape(sounding) &&
          !(
            level === 1 &&
            sounding.length === 4 &&
            isLightFourNoteVoicing(
              sounding.map(({ attack, position }) => ({
                staff: staffOf(attack),
                ...position,
              })),
            )
          )
        )
          return;
        const previousHand = bar === previousBar ? previous.hand : undefined;
        const frettedAttack = fresh.some(({ position }) => position.fret > 0);
        const { hand, movement } = frettedAttack
          ? placeHand(previousHand, low, high)
          : { hand: previousHand, movement: 0 };
        const shifts =
          (bar === previousBar ? previous.shifts : 0) + Number(movement > 0);
        if (shifts > limits.positionShifts) return;
        const strings = [
          ...new Set(fresh.map(({ position }) => position.string)),
        ].sort((a, b) => a - b);
        const stringChanges = previous.strings.length
          ? strings.filter((string) => !previous.strings.includes(string))
              .length
          : 0;
        const effort = fresh.reduce(
          (sum, { position }) =>
            sum + position.fret + Number(position.fret > 0),
          0,
        );
        const cost =
          previous.cost +
          4 * movement +
          stringChanges +
          effort +
          (high ? high - low : 0);
        const edits =
          previous.edits +
          fresh.filter(({ attack, position }) => position !== attack.original)
            .length;
        add({
          previous,
          fresh: [...fresh],
          held: sounding.filter(({ attack }) => attack.end > nextTick),
          hand,
          strings,
          shifts,
          cost,
          edits,
          keepsBar: false,
          keptBars: previous.keptBars,
        });
      }

      const frets = held
        .map(({ position }) => position.fret)
        .filter((fret) => fret > 0);
      place(0, Math.min(Infinity, ...frets), Math.max(0, ...frets));
      if (!byPassage && (budget < 0 || totalBudget < 0)) return;
    }
    if (!next.size) return;
    states = [...next.values()];
  }

  let best = states.reduce((a, b) => (isBetter(b, a, byPassage) ? b : a));
  const { cost } = best;
  const moved = new Map<model.Note, Position>();
  while (best.previous) {
    for (const { attack, position } of best.fresh) {
      if (position !== attack.original) {
        for (const note of attack.notes) moved.set(note, position);
      }
    }
    best = best.previous;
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
  protectLetRingCutoffs(attacks);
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
    // Kept bars need the imported capo.
    ...(byPassage ? [] : [0, 1, 2, 3, 4, 5]).filter(
      (fret) =>
        !staves.every((staff) => staff.capo === fret) &&
        [...fixedCapos].every((staff) => staff.capo === fret),
    ),
  ];
  let best:
    (ReturnType<typeof search> & { capo: number | undefined }) | undefined;
  for (const capo of candidates) {
    const result = search(attacks, staffFrets, capo, level, byPassage);
    if (result && (!best || result.cost < best.cost))
      best = { ...result, capo };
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

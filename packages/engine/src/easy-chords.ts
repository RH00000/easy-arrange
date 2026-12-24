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
type Harmony = { root: number; minor: boolean | undefined };
type Target = { frets: Frets; name: string | undefined };

const openPitches = [40, 45, 50, 55, 59, 64];
const noteNames = "C C# D Eb E F F# G Ab A Bb B".split(" ");

// F and Bm need a barre, so Beginner uses a close relative with the same root and third.
const basicShapes: {
  root: number;
  minor?: true;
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
  { root: 11, minor: true, frets: "x20202", suffix: "7", level: 1 },
  { root: 11, minor: true, frets: "x24432", level: 2 },
];

const harmonyKey = ({ root, minor }: Harmony) => `${root}:${minor}`;

/** The basic shapes this tuning can play, by the chord they sound with the capo. */
function findShapes(staff: model.Staff, capo: number, level: 1 | 2) {
  const tuning = [...staff.tuning].reverse();
  const shapes = new Map<string, Target & { substitute: boolean }>();
  if (tuning.length !== openPitches.length) return shapes;
  const offset = tuning[5] - openPitches[5];
  for (const {
    root,
    minor = false,
    frets,
    suffix,
    level: only,
  } of basicShapes) {
    if (only && only !== level) continue;
    const positions = [...frets].map((fret) =>
      fret === "x" ? null : Number(fret),
    );
    if (
      positions.some(
        (fret, i) => fret !== null && tuning[i] - openPitches[i] !== offset,
      )
    )
      continue;
    const sounding = (((root + offset + capo) % 12) + 12) % 12;
    shapes.set(harmonyKey({ root: sounding, minor }), {
      frets: positions,
      // Tabs tuned down a half step still call this shape by its usual name.
      name: `${noteNames[(root + capo) % 12]}${minor ? "m" : ""}${suffix ?? ""}`,
      substitute: suffix !== undefined,
    });
  }
  return shapes;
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
    if (!best || cost < best.cost) best = { root, minor, cost };
  }
  if (best) return { root: best.root, minor: best.minor };
  // Power and sus chords have no third to tell major from minor.
  const steps = [...classes].map((step) => (step - bass + 12) % 12);
  if (
    steps.includes(7) &&
    steps.every((step) => [0, 2, 5, 7, 10].includes(step))
  )
    return { root: bass, minor: undefined };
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

function nameHarmonies(strums: Set<model.Beat>) {
  const harmonies = new Map<model.Beat, Harmony | undefined>();
  const minorVotes = new Map<number, number>();
  for (const beat of strums) {
    const harmony = findHarmony(beat.notes.filter(isPitched));
    harmonies.set(beat, harmony);
    if (harmony?.minor === undefined) continue;
    const votes = minorVotes.get(harmony.root) ?? 0;
    minorVotes.set(harmony.root, votes + (harmony.minor ? 1 : -1));
  }
  for (const harmony of harmonies.values()) {
    const votes = harmony && minorVotes.get(harmony.root);
    // Take the third from the rest of the song, or leave the chord as written.
    if (harmony?.minor === undefined && votes) harmony!.minor = votes > 0;
  }
  return harmonies;
}

/** Moves the picked notes for a new capo, or returns false if one has nowhere to go. */
function movePicked(
  staff: model.Staff,
  strums: Set<model.Beat>,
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
    (attack) => !strums.has(attack.notes[0].beat),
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

/** Whether every fretted note sits within one four-fret hand position. */
function fitsHand(frets: Frets) {
  const fretted = frets.filter((fret) => fret);
  return (
    Math.max(...fretted.map(Number)) - Math.min(...fretted.map(Number)) <= 3
  );
}

function planStaff(
  staff: model.Staff,
  strums: Set<model.Beat>,
  capo: number,
  level: 1 | 2,
  harmonies: Map<model.Beat, Harmony | undefined>,
) {
  const shapes = findShapes(staff, capo, level);
  const picked = movePicked(staff, strums, capo);
  if (!picked) return;
  const targets = new Map<model.Beat, Target>();
  let cost = 0;
  let strummed = 0;
  for (const beat of strums) {
    const held = heldFrom(beat);
    if (held) {
      targets.set(beat, targets.get(held)!);
      continue;
    }
    strummed++;
    const harmony = harmonies.get(beat);
    const shape = harmony && shapes.get(harmonyKey(harmony));
    const own = staff.tuning.map((): number | null => null);
    for (const note of beat.notes.filter(isPitched))
      own[note.string - 1] = note.fret + staff.capo - capo;
    const notes = own.flatMap((fret, i) =>
      fret === null ? [] : [{ string: i + 1, fret, isDead: false }],
    );
    const reachable = own.every((fret) => fret === null || fret >= 0);
    // Swapping one chord away from the picked notes around it would add a hand jump.
    const nearby = beat.voice.beats
      .filter((other) => !strums.has(other))
      .flatMap((other) => other.notes.filter(isPitched))
      .map((note) => picked.get(note)?.fret ?? note.fret);
    const staysClose =
      reachable &&
      hasEasyFingering(staff, notes, level) &&
      fitsHand([...own, ...nearby]);
    if (shape && (!staysClose || fitsHand([...shape.frets, ...nearby]))) {
      targets.set(beat, shape);
      cost += shape.substitute ? 0.5 : 0;
      continue;
    }
    if (!reachable) return;
    targets.set(beat, { frets: own, name: undefined });
    if (isBarreShape(staff, notes, level)) continue;
    cost += hasEasyFingering(staff, notes, level) ? 1 : 4;
  }
  // Moving the capo has to earn its place, and a low one is easier to live with.
  const capoCost = capo === staff.capo ? 0 : 0.2 + capo * 0.02;
  return { capo, targets, picked, cost: cost / strummed + capoCost };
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

/** Swaps strummed chords for basic shapes. With `oneStrum`, holds one strum until the chord or bar changes. */
export function easeChords(
  track: model.Track,
  level: 1 | 2,
  oneStrum: boolean,
) {
  let chordsSwapped = 0;
  let strumsJoined = 0;
  for (const staff of track.staves) {
    if (!staff.isStringed || staff.isPercussion) continue;
    const voices = staff.bars.flatMap((bar) => bar.voices);
    const strums = findStrums(voices.flatMap((voice) => voice.beats));
    if (![...strums].some((beat) => !heldFrom(beat))) continue;
    const harmonies = nameHarmonies(strums);
    const plan = [...new Set([staff.capo, 0, 1, 2, 3, 4, 5])]
      .flatMap((capo) => planStaff(staff, strums, capo, level, harmonies) ?? [])
      .reduce((a, b) => (b.cost < a.cost ? b : a));
    const { targets } = plan;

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

    const heldBeats = new Map(
      [...strums].map((beat) => [beat, heldFrom(beat)]),
    );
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
        } else beat.chordId = null;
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
  return { chordsSwapped, strumsJoined };
}

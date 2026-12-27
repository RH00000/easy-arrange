import { model } from "@coderline/alphatab";
import { findBeatsUnderRing, isRetainedAttack } from "./notes";
import { hasEasyFingering, noteTechniques } from "./passage";

const quarter = 960;

/**
 * What a hand can hold at each level. This is looser than docs/LEVELS.md, sections 4 and 9,
 * because its own limits would leave many bars with only the tune and the bass.
 */
const holds = {
  1: { plucked: 3, stretch: 70, position: 4, fingers: 3, changeSeconds: 1.2 },
  2: { plucked: 4, stretch: 100, position: 7, fingers: 4, changeSeconds: 0.6 },
} as const;

/** Compound meters such as 6/8 have dotted beats, as in thinning.ts. */
function beatTicks(bar: model.MasterBar) {
  return bar.timeSignatureDenominator === 8 &&
    bar.timeSignatureNumerator % 3 === 0
    ? quarter * 1.5
    : quarter;
}

/** One pitch struck at one moment. Two voices can write it at once. */
type Tone = { pitch: number; notes: model.Note[]; end: number };
type Onset = {
  start: number;
  bar: number;
  tones: Tone[];
  /** Every string struck, muted ones included. */
  strings: Set<number>;
};

function tiedChain(note: model.Note) {
  const chain = [note];
  for (let next = note.tieDestination; next; next = next.tieDestination)
    chain.push(next);
  return chain;
}

function endOf(note: model.Note) {
  return Math.max(
    ...tiedChain(note).map(
      ({ beat }) => beat.absolutePlaybackStart + beat.playbackDuration,
    ),
  );
}

/** Reads the notes that start together, low to high. */
function readOnsets(staff: model.Staff): Onset[] {
  const onsets = new Map<number, Map<number, Tone>>();
  const strings = new Map<number, Set<number>>();
  for (const bar of staff.bars)
    for (const beat of bar.voices.flatMap(({ beats }) => beats))
      for (const note of beat.notes.filter(isRetainedAttack)) {
        const start = Math.round(beat.absolutePlaybackStart);
        strings.set(start, (strings.get(start) ?? new Set()).add(note.string));
        // A muted hit is neither tune nor bass.
        if (note.isDead) continue;
        const tones = onsets.get(start) ?? new Map<number, Tone>();
        onsets.set(start, tones);
        const tone = tones.get(note.realValue);
        if (tone) {
          tone.notes.push(note);
          tone.end = Math.max(tone.end, endOf(note));
        } else
          tones.set(note.realValue, {
            pitch: note.realValue,
            notes: [note],
            end: endOf(note),
          });
      }
  return [...onsets]
    .sort(([a], [b]) => a - b)
    .map(([start, tones]) => ({
      start,
      bar: [...tones.values()][0].notes[0].beat.voice.bar.index,
      tones: [...tones.values()].sort((a, b) => a.pitch - b.pitch),
      strings: strings.get(start)!,
    }));
}

/** How far the easiest grip for these pitches goes over the level. 0 fits. */
function measureStrain(pitches: number[], open: number[], level: 1 | 2) {
  const { stretch, position, fingers } = holds[level];
  // Stays this high when there are more notes than strings to play them on.
  let best = 20;
  const used = new Set<number>();
  const frets: number[] = [];
  function place(i: number) {
    if (i === pitches.length) {
      const fretted = frets.filter((fret) => fret > 0);
      const low = Math.min(...fretted);
      const high = Math.max(...fretted);
      const wide = fretted.length
        ? 648 * (2 ** (-low / 12) - 2 ** (-high / 12))
        : 0;
      best = Math.min(
        best,
        Math.max(0, wide - stretch) / 15 +
          (fretted.length ? Math.max(0, low - position) / 2 : 0) +
          Math.max(0, fretted.length - fingers) * 1.5,
      );
      return;
    }
    for (const [string, pitch] of open.entries()) {
      const fret = pitches[i] - pitch;
      if (fret < 0 || fret > 24 || used.has(string)) continue;
      used.add(string);
      frets.push(fret);
      place(i + 1);
      frets.pop();
      used.delete(string);
    }
  }
  place(0);
  return best;
}

const pitchClass = (pitch: number) => ((pitch % 12) + 12) % 12;

/** Guesses the root from stacked thirds and fifths, or from the bass. */
function findRoot(pitches: number[]) {
  const heard = new Set(pitches.map(pitchClass));
  const bass = pitchClass(Math.min(...pitches));
  const fit = (root: number) => {
    const has = (step: number) => Number(heard.has((root + step) % 12));
    return (
      2 * Math.max(has(3), has(4)) + 2 * has(7) + Number(root === bass) * 1.5
    );
  };
  return [...heard].reduce((a, b) => (fit(b) > fit(a) ? b : a), bass);
}

/** What an inner note adds to the harmony. */
function harmonyWorth(pitch: number, others: number[], root: number) {
  if (others.some((other) => pitchClass(other - pitch) === 0)) return 0.1;
  const step = pitchClass(pitch - root);
  if (step === 3 || step === 4) return 2;
  if (step === 10 || step === 11) return 1.5;
  // Nothing else sounds this root, or it would be a doubling.
  if (step === 0) return 1.4;
  return step === 7 ? 0.4 : 0.8;
}

function canDrop({ notes }: Tone) {
  return notes.every((note) =>
    tiedChain(note).every((part) => {
      const techniques = { ...noteTechniques(part), "let ring": false };
      return (
        !Object.values(techniques).some(Boolean) &&
        !part.hammerPullOrigin &&
        !part.slideOrigin &&
        !part.slurOrigin &&
        !part.slurDestination
      );
    }),
  );
}

const pitchesOf = (tones: Tone[]) => tones.map(({ pitch }) => pitch).join();

/** Fingers have to pluck a chord that skips a string, while a pick can strum one that doesn't. */
function skipsString({ strings }: Onset) {
  return Math.max(...strings) - Math.min(...strings) >= strings.size;
}

const inVoices = (tones: Tone[]) =>
  new Set(tones.flatMap(({ notes }) => notes.map(({ beat }) => beat.voice)))
    .size;

/** The tempo at a tick. */
function readTempo(score: model.Score) {
  const changes = score.masterBars.flatMap((bar) =>
    bar.tempoAutomations
      // Some files hold a tempo of 0.
      .filter(({ value }) => value > 0)
      .map(({ ratioPosition, value }) => ({
        tick: bar.start + ratioPosition * bar.calculateDuration(),
        tempo: value,
      })),
  );
  return (tick: number) =>
    changes.filter((change) => change.tick <= tick).at(-1)?.tempo ??
    score.tempo;
}

/** Tells how much a part is plucked by the fingers. Strummed parts and riffs belong to other rules. */
function findStyle(onsets: Onset[]) {
  const chords = onsets.filter(({ tones }) => tones.length > 2);
  const plucked = chords.filter(
    (onset) => skipsString(onset) || inVoices(onset.tones) > 1,
  );
  // A bass and a tune, with at least two unused strings between them.
  const pinches = onsets.filter(({ tones, strings }) => {
    const [a, b] = strings;
    return tones.length === 2 && strings.size === 2 && Math.abs(a - b) > 2;
  });
  if (chords.length >= (onsets.length * 2) / 3) return "strummed";
  if (plucked.length >= chords.length * 0.4) return "plucked";
  return pinches.length >= onsets.length * 0.04 ? "mixed" : "strummed";
}

/** Picks the inner notes to keep: the ones the harmony needs most, less what they cost the hand. */
function chooseKept(
  tones: Tone[],
  inner: Tone[],
  held: Tone[],
  isPassing: boolean,
  measure: (choice: Tone[]) => number,
) {
  // Every choice is tried, so a file with an impossible stack of notes would freeze the page.
  if (inner.length > 10) return tones;
  const root = findRoot([...held, ...tones].map(({ pitch }) => pitch));
  let kept = tones;
  let best = -Infinity;
  // Counting down starts with every note, so a tie drops nothing.
  for (let bits = (1 << inner.length) - 1; bits >= 0; bits--) {
    const chosen = inner.filter((_, i) => bits & (1 << i));
    const choice = tones.filter(
      (tone) => !inner.includes(tone) || chosen.includes(tone),
    );
    const worth = chosen.reduce(
      (sum, tone) =>
        sum +
        harmonyWorth(
          tone.pitch,
          choice.filter((other) => other !== tone).map(({ pitch }) => pitch),
          root,
        ),
      0,
    );
    const score = worth * (isPassing ? 0.5 : 1) - measure(choice);
    if (score > best + 1e-9) {
      best = score;
      kept = choice;
    }
  }
  return kept;
}

/** Finds what is left of the fingerstyle chords that lost notes. They may no longer look like chords, which later rules protect. */
export function findThinnedChords(track: model.Track, original: model.Track) {
  return track.staves.flatMap((staff) => {
    if (!staff.isStringed || staff.isPercussion) return [];
    const imported = readOnsets(original.staves[staff.index]);
    if (findStyle(imported) === "strummed") return [];
    const sizes = new Map(
      imported.map(({ start, tones }) => [start, tones.length]),
    );
    return readOnsets(staff)
      .filter(
        ({ start, tones }) =>
          tones.length > 1 && tones.length < (sizes.get(start) ?? 0),
      )
      .flatMap(({ tones }) => tones.flatMap(({ notes }) => notes));
  });
}

/**
 * Finds inner notes to leave out where plucking or holding them all is too hard for the level.
 * The tune and the bass stay. `original` shows whether the part is fingerstyle.
 */
export function findInnerNotes(
  track: model.Track,
  original: model.Track,
  level: 1 | 2,
) {
  const removed: model.Note[] = [];
  const { plucked, changeSeconds } = holds[level];
  const underRing = findBeatsUnderRing(track);
  const tempoAt = readTempo(track.score);
  for (const staff of track.staves) {
    if (!staff.isStringed || staff.isPercussion) continue;
    const style = findStyle(readOnsets(original.staves[staff.index]));
    if (style === "strummed") continue;
    const open = staff.tuning.map((pitch) => pitch + staff.capo);
    const bars = new Map<number, Onset[]>();
    for (const onset of readOnsets(staff))
      bars.set(onset.bar, [...(bars.get(onset.bar) ?? []), onset]);
    let held: Tone[] = [];
    for (const [index, onsets] of bars) {
      const { masterBar } = staff.bars[index];
      const beat = beatTicks(masterBar);
      // Each bar starts afresh, so equal bars are reduced alike.
      let grip: Tone[] = [];
      let gripStart = -Infinity;
      const isNew = (tone: Tone, from: Tone[]) =>
        !open.includes(tone.pitch) &&
        !from.some(({ pitch }) => pitch === tone.pitch);
      const stacked = onsets.filter(({ tones }) => tones.length > 1);
      const changes = stacked.filter(({ tones }, i) =>
        tones.some((tone) => isNew(tone, stacked[i - 1]?.tones ?? [])),
      ).length;
      const barSeconds =
        (masterBar.calculateDuration() / quarter) *
        (60 / tempoAt(masterBar.start));
      // In a bar of quick changes, every finger that has to land counts.
      const hurry =
        Math.min(
          1,
          Math.max(0, (changes * changeSeconds) / barSeconds - 1) * 2,
        ) * 0.9;
      for (const onset of onsets) {
        const { start, tones } = onset;
        held = held.filter(({ end }) => end > start + 1);
        const inner = tones.slice(1, -1).filter(canDrop);
        const before = [...held, ...grip];
        // Harmony counts less off the beat, right after another grip.
        const isPassing =
          (start - masterBar.start) % beat > 0 && start - gripStart < beat;
        const measure = (choice: Tone[]) =>
          measureStrain(
            [...new Set([...held, ...choice].map(({ pitch }) => pitch))],
            open,
            level,
          ) +
          Math.max(0, choice.length - plucked) * 3 +
          // Some imports write two notes on one string, which nobody can play.
          (new Set(choice.map(({ notes }) => notes[0].string)).size <
          choice.length
            ? 20
            : 0) +
          inner.filter((tone) => choice.includes(tone) && isNew(tone, before))
            .length *
            hurry;
        // A full easy chord with nothing else in the bar, such as the last one, is easy to strum with the thumb.
        const isStrum =
          (onsets.every(
            (other) => pitchesOf(other.tones) === pitchesOf(tones),
          ) ||
            (style === "mixed" && inVoices(tones) === 1)) &&
          tones.length > 3 &&
          !skipsString(onset) &&
          hasEasyFingering(
            staff,
            tones.map(({ notes }) => notes[0]),
            level,
          );
        const kept =
          inner.length && !isStrum && measure(tones) > 0
            ? chooseKept(tones, inner, held, isPassing, measure)
            : tones;
        const gone = tones
          .filter((tone) => !kept.includes(tone))
          .flatMap(({ notes }) => notes);
        for (const note of gone) {
          const chain = tiedChain(note);
          // An emptied beat becomes a rest, which would cut off a ringing note.
          if (
            !chain.some(
              ({ beat }) =>
                underRing.has(beat) &&
                beat.notes.every((other) => gone.includes(other)),
            )
          )
            removed.push(...chain);
        }
        if (kept.length > 1) {
          grip = kept;
          gripStart = start;
        }
        held.push(...kept);
      }
    }
  }
  return removed;
}

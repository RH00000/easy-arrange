import { model } from "@coderline/alphatab";
import { findBeatsUnderRing, isRetainedAttack } from "./notes";
import { hasEasyFingering, noteTechniques } from "./passage";

const quarter = 960;

/** What a hand can hold at each level, from docs/LEVELS.md, sections 4 and 9. */
const holds = {
  1: { plucked: 3, stretch: 70, position: 4, fingers: 3, changeSeconds: 1.2 },
  2: { plucked: 4, stretch: 100, position: 7, fingers: 4, changeSeconds: 0.6 },
} as const;

/** One pitch struck at one moment. Two voices can write it at once. */
type Tone = { pitch: number; notes: model.Note[]; end: number };
type Onset = { start: number; bar: number; tones: Tone[] };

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
  for (const bar of staff.bars)
    for (const beat of bar.voices.flatMap(({ beats }) => beats))
      for (const note of beat.notes.filter(isRetainedAttack)) {
        // A muted hit is neither tune nor bass.
        if (note.isDead) continue;
        const start = Math.round(beat.absolutePlaybackStart);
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
  if (step === 3 || step === 4) return 1.6;
  if (step === 10 || step === 11) return 1.3;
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

const stringsOf = (tones: Tone[]) =>
  new Set(tones.map(({ notes }) => notes[0].string));

/** Fingers have to pluck a chord that skips a string, while a pick can strum one that doesn't. */
function skipsString(tones: Tone[]) {
  const strings = stringsOf(tones);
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
    ({ tones }) => skipsString(tones) || inVoices(tones) > 1,
  );
  // A bass and a tune, with at least two unused strings between them.
  const pinches = onsets.filter(({ tones }) => {
    const [a, b] = stringsOf(tones);
    return tones.length === 2 && Math.abs(a - b) > 2;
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
    let grip: Tone[] = [];
    let gripStart = -Infinity;
    for (const [index, onsets] of bars) {
      const { masterBar } = staff.bars[index];
      const isNew = (tone: Tone, from: Tone[]) =>
        !open.includes(tone.pitch) &&
        !from.some(({ pitch }) => pitch === tone.pitch);
      const stacked = onsets.filter(({ tones }) => tones.length > 1);
      const changes = stacked.filter(({ tones }, i) =>
        tones.some((tone) => isNew(tone, stacked[i - 1]?.tones ?? grip)),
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
      for (const { start, tones } of onsets) {
        held = held.filter(({ end }) => end > start + 1);
        const inner = tones.slice(1, -1).filter(canDrop);
        const before = [...held, ...grip];
        // Harmony counts less off the beat, right after another grip.
        const isPassing =
          (start - masterBar.start) % quarter > 0 &&
          start - gripStart < quarter;
        const measure = (choice: Tone[]) =>
          measureStrain(
            [...new Set([...held, ...choice].map(({ pitch }) => pitch))],
            open,
            level,
          ) +
          Math.max(0, choice.length - plucked) * 3 +
          inner.filter((tone) => choice.includes(tone) && isNew(tone, before))
            .length *
            hurry;
        // A full easy chord with nothing else in the bar, such as the last one, is easy to strum with the thumb.
        const isStrum =
          (onsets.every(
            (onset) => pitchesOf(onset.tones) === pitchesOf(tones),
          ) ||
            (style === "mixed" && inVoices(tones) === 1)) &&
          tones.length > 3 &&
          !skipsString(tones) &&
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

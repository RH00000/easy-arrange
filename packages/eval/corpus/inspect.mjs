// Opens a tab file with alphaTab and reports the facts the manifest needs.
import { importer, model, Settings } from "@coderline/alphatab";
import { readFileSync } from "node:fs";

const STANDARD = "64,59,55,50,45,40";
const GUITAR_PROGRAMS = [24, 31]; // MIDI nylon guitar to guitar harmonics

export function load(path) {
  const bytes = new Uint8Array(readFileSync(path));
  return importer.ScoreLoader.loadScoreFromBytes(bytes, new Settings());
}

const median = (list) =>
  [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

/** Facts about one staff, or null when it isn't a guitar tab part. */
export function inspectTrack(track) {
  const staff = track.staves.find(
    (s) => !s.isPercussion && s.stringTuning.tunings.length > 0,
  );
  if (!staff) return null;
  const tuning = [...staff.stringTuning.tunings];
  const strings = tuning.length;
  // Bass reaches below B1 on 6 strings, banjo and ukulele have 4 or 5 strings.
  if (strings < 6 || strings > 8 || median(tuning) < 40) return null;
  const { program } = track.playbackInfo;
  const f = {
    index: track.index,
    name: track.name.trim(),
    strings,
    tuning,
    capo: staff.capo,
    program,
    notes: 0,
    onsets: 0,
    chordOnsets: 0,
    bars: 0,
    emptyBars: 0,
    voices: 0,
    tuplets: 0,
    ties: 0,
    graces: 0,
    ticks: 0,
    maxFret: 0,
    badNotes: 0,
  };
  const pitches = [];
  const seq = [];
  let polyphonicBars = 0;
  let pedal = 0;
  for (const bar of staff.bars) {
    let voicesHere = 0;
    let barNotes = 0;
    const barPitches = [];
    for (const voice of bar.voices) {
      let sounding = 0;
      for (const beat of voice.beats) {
        if (beat.isRest) continue;
        const notes = beat.notes.filter((n) => !n.isTieDestination);
        f.ties += beat.notes.length - notes.length;
        if (notes.length === 0) continue;
        if (beat.graceType !== model.GraceType.None) f.graces++;
        else {
          f.onsets++;
          f.ticks += beat.playbackDuration;
          if (beat.hasTuplet) f.tuplets++;
          if (notes.length >= 3) f.chordOnsets++;
        }
        f.badNotes += notes.filter(
          (n) =>
            n.string < 1 || n.string > strings || n.fret < 0 || n.fret > 36,
        ).length;
        f.maxFret = Math.max(f.maxFret, ...notes.map((n) => n.fret));
        sounding += notes.length;
        const values = notes.map((n) => n.realValue);
        pitches.push(...values);
        barPitches.push(...values);
        seq.push(values.sort((a, b) => a - b).join("."));
      }
      if (sounding) voicesHere++;
      barNotes += sounding;
    }
    f.notes += barNotes;
    if (barNotes) f.bars++;
    else f.emptyBars++;
    if (voicesHere > 1) polyphonicBars++;
    if (
      barPitches.length &&
      Math.max(...barPitches) - Math.min(...barPitches) >= 17
    )
      pedal++;
  }
  if (!f.notes) return null;
  f.multiVoiceShare = polyphonicBars / f.bars;
  f.wideShare = pedal / f.bars;
  f.chordShare = f.chordOnsets / Math.max(1, f.onsets);
  f.pitch = median(pitches);
  f.beatLength = f.ticks / Math.max(1, f.onsets) / 960;
  f.guitarProgram =
    program >= GUITAR_PROGRAMS[0] && program <= GUITAR_PROGRAMS[1];
  f.seq = seq;
  return f;
}

/** Rough role of a part. Hand corrections live in picks.json. */
export function classify(f) {
  const name = f.name.toLowerCase();
  const solid = f.program >= 29 && f.program <= 30;
  if (
    !solid &&
    f.chordShare < 0.5 &&
    (f.multiVoiceShare > 0.35 || f.wideShare > 0.45)
  )
    return "fingerstyle";
  if (f.chordShare >= 0.4) return "chords";
  if (/solo|lead/.test(name) && f.chordShare < 0.2) return "solo";
  if (f.wideShare > 0.45 && f.chordShare < 0.4) return "fingerstyle";
  return f.pitch >= 60 && f.chordShare < 0.15 ? "solo" : "riff";
}

export function inspectScore(score) {
  const bars = score.masterBars;
  const has = new Set();
  let lastTempo = null;
  for (const b of bars) {
    if (![1, 2, 3, 4, 6, 8, 9, 12].includes(b.timeSignatureNumerator))
      has.add("odd-meter");
    if (b.isRepeatStart || b.isRepeatEnd) has.add("repeats");
    if (b.isAnacrusis) has.add("pickup");
    for (const t of b.tempoAutomations ?? []) {
      if (lastTempo !== null && t.value !== lastTempo) has.add("tempo-change");
      lastTempo = t.value;
    }
  }
  return { bars: bars.length, tempo: Math.round(score.tempo), has };
}

export function features(scoreFacts, tracks) {
  const has = new Set(scoreFacts.has);
  for (const t of tracks) {
    if (t.strings === 6 ? t.tuning.join() !== STANDARD : t.strings !== 7)
      has.add("alternate-tuning");
    if (t.strings === 7) has.add("seven-string");
    if (t.capo > 0) has.add("capo");
    if (t.tuplets) has.add("tuplets");
    if (t.ties) has.add("ties");
    if (t.graces) has.add("grace-notes");
    if (t.multiVoiceShare > 0.1) has.add("multi-voice");
    if (t.emptyBars) has.add("empty-bars");
  }
  return [...has].sort();
}

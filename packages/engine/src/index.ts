import { model } from "@coderline/alphatab";
import { easeChords } from "./easy-chords";
import {
  difficultyProfiles,
  difficultyWarnings,
  gradeTrack,
  isChordShape,
  noteEnd,
} from "./passage";
import { planRefingering } from "./refingering";
import { simplifyRhythm } from "./rhythm";
import { beatsUnderRing, planVoicings, type Position } from "./voicing";

export {
  difficultyProfiles,
  gradeTrack,
  measurePassage,
  planArrangements,
} from "./passage";

export type Level = 1 | 2 | 3;

/** Whether Thin out fast melody and Easier chords start switched on. */
export const simplifyByDefault = true;

function* trackBeats(track: model.Track): Generator<model.Beat> {
  for (const staff of track.staves) {
    for (const bar of staff.bars) {
      for (const voice of bar.voices) {
        yield* voice.beats;
      }
    }
  }
}

export function* trackNotes(track: model.Track): Generator<model.Note> {
  for (const beat of trackBeats(track)) yield* beat.notes;
}

function dropOrnaments(track: model.Track) {
  let removed = 0;
  for (const note of trackNotes(track)) {
    if (note.ornament !== model.NoteOrnament.None) {
      note.ornament = model.NoteOrnament.None;
      removed++;
    }
  }
  return removed;
}

function unlinkNote(note: model.Note) {
  if (note.tieOrigin) note.tieOrigin.tieDestination = note.tieDestination;
  if (note.tieDestination) {
    note.tieDestination.tieOrigin = note.tieOrigin;
    note.tieDestination.isTieDestination = note.tieOrigin !== null;
    if (!note.tieOrigin) note.tieDestination.isVisible = true;
  }
  if (note.hammerPullOrigin) {
    note.hammerPullOrigin.hammerPullDestination = null;
    note.hammerPullOrigin.isHammerPullOrigin = false;
  }
  if (note.hammerPullDestination)
    note.hammerPullDestination.hammerPullOrigin = null;
  if (note.slideOrigin) {
    note.slideOrigin.slideTarget = null;
    note.slideOrigin.slideOutType = model.SlideOutType.None;
  }
  if (note.slideTarget) note.slideTarget.slideOrigin = null;
  if (note.slurOrigin) note.slurOrigin.slurDestination = null;
  if (note.slurDestination) {
    note.slurDestination.slurOrigin = null;
    note.slurDestination.isSlurDestination = false;
  }
}

/** Beats that would cut off a ringing note if they were silenced. */
function findBeatsUnderRing(track: model.Track) {
  const underRing = new Set<model.Beat>();
  for (const note of trackNotes(track)) {
    if (note.beat.graceType !== model.GraceType.None) continue;
    for (const beat of beatsUnderRing(note)) underRing.add(beat);
  }
  return underRing;
}

function dropGraceNotes(track: model.Track) {
  let removed = 0;
  const affectedVoices = new Map<model.Voice, model.Beat>();
  // Grace notes under a ringing note stay and get flagged.
  const underRing = findBeatsUnderRing(track);
  for (const beat of trackBeats(track)) {
    if (
      beat.graceType === model.GraceType.None ||
      !beat.notes.length ||
      underRing.has(beat)
    )
      continue;
    if (!beat.isEmpty && !affectedVoices.has(beat.voice)) {
      affectedVoices.set(beat.voice, beat);
    }
    for (const note of [...beat.notes]) {
      unlinkNote(note);
      beat.removeNote(note);
      removed++;
    }
    // Keep this silent slot so alphaTab still accounts for the borrowed ticks.
    beat.isEmpty = true;
  }
  for (const [voice, firstGraceBeat] of affectedVoices) {
    // An entirely empty voice contributes no duration to a pickup bar.
    if (voice.beats.every((beat) => beat.isEmpty))
      firstGraceBeat.isEmpty = false;
  }
  return removed;
}

const cellDurations = new Map([
  [240, model.Duration.Sixteenth],
  [480, model.Duration.Eighth],
  [960, model.Duration.Quarter],
]);

/** Multiplies a beat's length, or returns false if no single note value fits. */
function stretchBeat(beat: model.Beat, factor: number) {
  if (factor === 1) return true;
  const dots = Number.isInteger(Math.log2(factor)) ? 0 : 1;
  const duration = (beat.duration * (dots ? 1.5 : 1)) / factor;
  if (!(duration in model.Duration) || (dots && beat.dots)) return false;
  beat.duration = duration;
  beat.dots += dots;
  // MusicXML beats carry their own length, which wins over the note value.
  if (beat.overrideDisplayDuration !== undefined)
    beat.overrideDisplayDuration *= factor;
  return true;
}

/**
 * Keeps the first attack of each too-fast rhythm cell and holds it for the whole cell.
 * Muted hits give way to the first pitched attack, which stays at its own onset.
 */
function thinFastNotes(track: model.Track, level: 1 | 2) {
  const ticks = difficultyProfiles[level].shortestAttackTicks;
  const underRing = findBeatsUnderRing(track);
  let removed = 0;
  for (const staff of track.staves) {
    if (!staff.isStringed || staff.isPercussion) continue;
    for (const { beats } of staff.bars.flatMap((bar) => bar.voices)) {
      for (let i = 0; i < beats.length; i++) {
        const first = beats[i];
        if (
          first.graceType !== model.GraceType.None ||
          first.displayDuration >= ticks ||
          !first.notes.some(isRetainedAttack)
        )
          continue;
        for (const [cell, duration] of cellDurations) {
          // A tuplet may only line up with the beat again after a longer cell.
          if (cell < ticks || (cell > ticks && !first.hasTuplet)) continue;
          const end = first.displayStart + cell;
          const last = beats.findIndex(
            (beat, index) =>
              index > i &&
              beat.graceType === model.GraceType.None &&
              beat.displayStart + beat.displayDuration === end,
          );
          if (first.displayStart % cell || last < 0) continue;
          const pitched = beats.findIndex(
            (beat, index) =>
              index >= i &&
              index <= last &&
              beat.notes.some((note) => !note.isDead && isRetainedAttack(note)),
          );
          const keptIndex = pitched < 0 ? i : pitched;
          const kept = beats[keptIndex];
          const dropped = beats.slice(keptIndex + 1, last + 1);
          const mutedHits = beats
            .slice(i, keptIndex)
            .flatMap((beat) => beat.notes)
            .filter((note) => note.isDead && isRetainedAttack(note));
          const attacks = [
            ...mutedHits,
            ...dropped.flatMap((beat) => beat.notes).filter(isRetainedAttack),
          ];
          if (
            !attacks.length ||
            dropped.some((beat) => beat.automations.length) ||
            mutedHits.some((note) => underRing.has(note.beat)) ||
            // Dropping these would turn a held note into a new attack.
            attacks.some((note) => {
              let held = note;
              while (held.tieDestination) held = held.tieDestination;
              return !dropped.includes(held.beat) && !mutedHits.includes(held);
            })
          )
            break;
          if (kept === first) {
            first.duration = duration;
            first.dots = 0;
            first.tupletNumerator = -1;
            first.tupletDenominator = -1;
            first.overrideDisplayDuration = undefined;
          } else if (
            !stretchBeat(kept, (end - kept.displayStart) / kept.displayDuration)
          )
            break;
          for (const note of mutedHits) {
            unlinkNote(note);
            note.beat.removeNote(note);
          }
          for (const note of dropped.flatMap((beat) => beat.notes))
            unlinkNote(note);
          beats.splice(keptIndex + 1, dropped.length);
          removed += attacks.length;
          break;
        }
      }
    }
  }
  return removed;
}

function skipGraceTies(
  note: model.Note | null,
  direction: "tieOrigin" | "tieDestination",
) {
  while (note && note.beat.graceType !== model.GraceType.None)
    note = note[direction];
  return note;
}

function isRetainedAttack(note: model.Note) {
  return (
    note.beat.graceType === model.GraceType.None &&
    (!note.isTieDestination ||
      (note.tieOrigin && !skipGraceTies(note.tieOrigin, "tieOrigin")))
  );
}

function findMelodyCandidates(track: model.Track): ReadonlySet<model.Note> {
  const highestAtOnset = new Map<string, model.Note>();
  for (const beat of trackBeats(track)) {
    const bar = beat.voice.bar;
    if (bar.staff.isPercussion || beat.graceType !== model.GraceType.None)
      continue;
    const onset = `${bar.index}:${beat.displayStart}`;
    for (const note of beat.notes) {
      if (!note.isStringed || note.isDead || !isRetainedAttack(note)) continue;
      const current = highestAtOnset.get(onset);
      if (!current || note.realValue > current.realValue)
        highestAtOnset.set(onset, note);
    }
  }

  const candidates = new Set<model.Note>();
  for (const attack of highestAtOnset.values()) {
    let note: model.Note | null = attack;
    while (note && !candidates.has(note)) {
      if (note.beat.graceType === model.GraceType.None) candidates.add(note);
      note = note.tieDestination;
    }
  }
  return candidates;
}

/** The top note of a strum is part of the chord, so only separately picked notes are a tune to protect. */
function withoutChords(notes: ReadonlySet<model.Note>) {
  return new Set([...notes].filter((note) => !isChordShape(note.beat)));
}

function melodyTiming(notes: ReadonlySet<model.Note>) {
  const bars = new Map<number, string[]>();
  for (const note of notes) {
    const { beat } = note;
    const bar = beat.voice.bar.index;
    const events = bars.get(bar) ?? [];
    events.push(
      JSON.stringify([
        beat.voice.bar.staff.index,
        beat.voice.index,
        note.realValue,
        beat.displayStart,
        beat.displayDuration,
        beat.playbackStart,
        beat.playbackDuration,
        noteEnd(note),
        skipGraceTies(note.tieOrigin, "tieOrigin")?.beat.absolutePlaybackStart,
        skipGraceTies(note.tieDestination, "tieDestination")?.beat
          .absolutePlaybackStart,
        note.accentuated,
        note.dynamics,
      ]),
    );
    bars.set(bar, events);
  }
  return bars;
}

function attackKey(note: model.Note) {
  const { beat } = note;
  return JSON.stringify([
    beat.voice.bar.staff.index,
    beat.voice.index,
    beat.voice.bar.index,
    beat.displayStart,
    beat.playbackStart,
    note.realValue,
    note.accentuated,
    note.dynamics,
  ]);
}

/** Easier chords may change strums, but not picked notes or where a strum can start. */
function validateEasedChords(original: model.Track, eased: model.Track) {
  const picked = (track: model.Track) =>
    [...trackNotes(track)]
      .filter((note) => !isChordShape(note.beat) && isRetainedAttack(note))
      // A muted strum can be covered by the chord held before it.
      .filter((note) => !note.isDead)
      .map(attackKey)
      .sort();
  const onset = ({ beat }: model.Note) =>
    [
      beat.voice.bar.staff.index,
      beat.voice.index,
      beat.voice.bar.index,
      beat.displayStart,
    ].join(":");
  const onsets = new Set([...trackNotes(original)].map(onset));
  if (
    picked(original).join() !== picked(eased).join() ||
    [...trackNotes(eased)].some(
      (note) => isRetainedAttack(note) && !onsets.has(onset(note)),
    )
  )
    throw new Error(
      "The easier chords changed a picked note or a strum's timing.",
    );
}

function applyVoicings(
  track: model.Track,
  {
    removed,
    moved,
    capos,
  }: {
    removed: model.Note[];
    moved: Map<model.Note, Position>;
    capos?: Map<model.Staff, number>;
  },
) {
  const edited = new Set<model.Beat>();
  for (const note of removed) {
    unlinkNote(note);
    note.beat.removeNote(note);
    edited.add(note.beat);
  }
  if (capos?.size) {
    for (const [staff, capo] of capos) staff.capo = capo;
    for (const beat of trackBeats(track)) {
      if (capos.has(beat.voice.bar.staff) && beat.chord) edited.add(beat);
    }
  }
  for (const [note, position] of moved) {
    note.string = position.string;
    note.fret = position.fret;
    note.leftHandFinger = model.Fingers.Unknown;
    note.rightHandFinger = model.Fingers.Unknown;
    edited.add(note.beat);
  }
  for (const beat of edited) {
    if (beat.isRest) beat.overrideDisplayDuration = beat.displayDuration;
    beat.barreShape = model.BarreShape.None;
    beat.barreFret = -1;
    const chord = beat.chord;
    if (chord) {
      const label = new model.Chord();
      label.name = chord.name;
      label.showName = chord.showName;
      label.showDiagram = false;
      label.showFingering = false;
      beat.chordId = label.uniqueId;
      beat.voice.bar.staff.addChord(beat.chordId, label);
    }
  }
}

/** Counts arranged notes whose string or fret differs from the import, once each. */
function countMovedNotes(original: model.Track, arranged: model.Track) {
  const key = (note: model.Note) => {
    const { bar, index } = note.beat.voice;
    return [
      bar.staff.index,
      bar.index,
      index,
      note.beat.displayStart,
      note.realValue,
      note.string,
      note.fret,
    ].join(":");
  };
  const unmoved = new Map<string, number>();
  for (const note of trackNotes(original))
    unmoved.set(key(note), (unmoved.get(key(note)) ?? 0) + 1);
  let moved = 0;
  for (const note of trackNotes(arranged)) {
    const left = unmoved.get(key(note)) ?? 0;
    if (left) unmoved.set(key(note), left - 1);
    else moved++;
  }
  return moved;
}

function measureVoice(voice: model.Voice): [number, number] {
  let display = 0;
  let playback = 0;
  for (const beat of voice.beats) {
    display += beat.displayDuration;
    playback += beat.playbackDuration;
  }
  return [display, playback];
}

function timing(score: model.Score) {
  return {
    bars: score.masterBars.map((bar) => [
      bar.start,
      bar.calculateDuration(),
      bar.timeSignatureNumerator,
      bar.timeSignatureDenominator,
      bar.tripletFeel,
      bar.isAnacrusis,
      bar.isRepeatStart,
      bar.repeatCount,
      bar.alternateEndings,
    ]),
    tracks: score.tracks.map((track) =>
      track.staves.map((staff) =>
        staff.bars.map((bar) => bar.voices.map(measureVoice)),
      ),
    ),
  };
}

/** Names a bar the way the score prints it. A pickup has no number. */
export function barLabel(bar: model.MasterBar) {
  return bar.isAnacrusis
    ? "Pickup"
    : `Bar ${bar.barNumberText || bar.index + 1}`;
}

/** Validates structure and timing in musical ticks for every bar and voice. */
export function validateTiming(
  original: model.Score,
  arrangement: model.Score,
): void {
  if (original.masterBars.length !== arrangement.masterBars.length) {
    throw new Error("The arrangement changed the bar count.");
  }
  const source = timing(original);
  const result = timing(arrangement);
  for (const [index, bar] of source.bars.entries()) {
    if (JSON.stringify(bar) !== JSON.stringify(result.bars[index])) {
      throw new Error(
        `${barLabel(original.masterBars[index])}: meter, repeat structure, or timing changed.`,
      );
    }
  }
  if (JSON.stringify(source.tracks) !== JSON.stringify(result.tracks)) {
    throw new Error("The arrangement changed voice timing.");
  }
}

export function arrange(
  original: model.Score,
  trackIndex: number,
  level: Level,
  thinFast = simplifyByDefault,
  easyChords = simplifyByDefault,
  oneStrum = false,
) {
  let track = original.tracks[trackIndex];
  if (!track) throw new Error("Choose a valid track.");
  if (level === 3) {
    return {
      score: original,
      chordsSwapped: 0,
      strumsJoined: 0,
      fastNotesRemoved: 0,
      ornamentsRemoved: 0,
      graceNotesRemoved: 0,
      chordNotesRemoved: 0,
      notesRefingered: 0,
      rhythmCellsSimplified: 0,
      difficultChordBars: [],
      difficultBars: [],
      difficultyWarnings: [],
      melodyCandidates: findMelodyCandidates(track),
      grade: gradeTrack(track),
    };
  }

  let score = model.JsonConverter.jsObjectToScore(
    model.JsonConverter.scoreToJsObject(original),
  );
  validateTiming(original, score);
  let eased = { chordsSwapped: 0, strumsJoined: 0 };
  if (easyChords) {
    eased = easeChords(score.tracks[trackIndex], level, oneStrum);
    score = model.JsonConverter.jsObjectToScore(
      model.JsonConverter.scoreToJsObject(score),
    );
    validateTiming(original, score);
    validateEasedChords(track, score.tracks[trackIndex]);
    // The new chords are what later rules have to keep.
    track = model.JsonConverter.jsObjectToScore(
      model.JsonConverter.scoreToJsObject(score),
    ).tracks[trackIndex];
  }
  const originalAttacks = new Map<string, number>();
  for (const note of trackNotes(track)) {
    if (!isRetainedAttack(note)) continue;
    const key = attackKey(note);
    originalAttacks.set(key, (originalAttacks.get(key) ?? 0) + 1);
  }
  const fastNotesRemoved = thinFast
    ? thinFastNotes(score.tracks[trackIndex], level)
    : 0;
  if (fastNotesRemoved > 0) {
    score = model.JsonConverter.jsObjectToScore(
      model.JsonConverter.scoreToJsObject(score),
    );
    validateTiming(original, score);
  }
  // Later rules must protect the melody that thinning left. Every attack is still checked against the import.
  const originalMelody = melodyTiming(
    withoutChords(
      findMelodyCandidates(
        fastNotesRemoved > 0 ? score.tracks[trackIndex] : track,
      ),
    ),
  );
  const graceNotesRemoved = dropGraceNotes(score.tracks[trackIndex]);
  if (graceNotesRemoved > 0) {
    score = model.JsonConverter.jsObjectToScore(
      model.JsonConverter.scoreToJsObject(score),
    );
    validateTiming(original, score);
  }
  const ornamentsRemoved = dropOrnaments(score.tracks[trackIndex]);
  validateTiming(original, score);
  let trackToArrange = score.tracks[trackIndex];
  const beforeVoicing = findMelodyCandidates(trackToArrange);
  let plan = planRefingering([...trackNotes(trackToArrange)], level);
  let chordNotesRemoved = 0;
  if (!plan) {
    const local = planVoicings(
      trackNotes(trackToArrange),
      beforeVoicing,
      level,
    );
    applyVoicings(trackToArrange, local);
    chordNotesRemoved = local.removed.length;
    if (chordNotesRemoved || local.moved.size) {
      score = model.JsonConverter.jsObjectToScore(
        model.JsonConverter.scoreToJsObject(score),
      );
      validateTiming(original, score);
      trackToArrange = score.tracks[trackIndex];
      plan = planRefingering([...trackNotes(trackToArrange)], level);
    }
  }
  plan ??= planRefingering([...trackNotes(trackToArrange)], level, true);
  if (plan && (plan.moved.size || plan.capos.size)) {
    applyVoicings(trackToArrange, plan);
    score = model.JsonConverter.jsObjectToScore(
      model.JsonConverter.scoreToJsObject(score),
    );
    validateTiming(original, score);
  }
  trackToArrange = score.tracks[trackIndex];
  const rhythmCellsSimplified = simplifyRhythm(
    trackToArrange,
    level,
    withoutChords(findMelodyCandidates(trackToArrange)),
  );
  if (rhythmCellsSimplified) {
    score = model.JsonConverter.jsObjectToScore(
      model.JsonConverter.scoreToJsObject(score),
    );
    validateTiming(original, score);
  }
  const arranged = score.tracks[trackIndex];
  const melodyCandidates = findMelodyCandidates(arranged);
  const finalMelody = melodyTiming(melodyCandidates);
  for (const [bar, events] of originalMelody) {
    const kept = new Set(finalMelody.get(bar));
    if (events.some((event) => !kept.has(event))) {
      throw new Error(
        `${barLabel(original.masterBars[bar])}: melody pitch, timing, tie, or accent changed.`,
      );
    }
  }
  for (const note of trackNotes(arranged)) {
    if (!isRetainedAttack(note)) continue;
    const key = attackKey(note);
    const count = originalAttacks.get(key) ?? 0;
    if (!count) {
      throw new Error(
        `${barLabel(note.beat.voice.bar.masterBar)}: an attack has a new pitch, onset, or accent.`,
      );
    }
    originalAttacks.set(key, count - 1);
  }
  return {
    score,
    ...eased,
    fastNotesRemoved,
    ornamentsRemoved,
    graceNotesRemoved,
    chordNotesRemoved,
    notesRefingered: countMovedNotes(track, arranged),
    rhythmCellsSimplified,
    melodyCandidates,
    grade: gradeTrack(arranged),
    ...difficultyWarnings(arranged, level, melodyCandidates),
  };
}

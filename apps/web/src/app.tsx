import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { model } from "@coderline/alphatab";
import {
  arrange,
  barLabel,
  planArrangements,
  simplifyByDefault,
} from "@easy-arrange/engine";
import {
  exportScore,
  lostBendBars,
  tuxGuitarPickupMeter,
} from "./export-score";
import { guitarTones, type GuitarTone } from "./guitar-tone";
import {
  extensions,
  importScore,
  loadSample,
  notationStaves,
} from "./import-score";
import {
  pickingAdvice,
  pickingStyles,
  separatedAttackBars,
  type PickingStyle,
} from "./picking-advice";
import { ScorePlayer } from "./score-player";

type Imported = Awaited<ReturnType<typeof importScore>> & { id: number };
type View = "original" | "arrangement";
const levelNames = { 1: "Beginner", 2: "Intermediate", 3: "Advanced" };
const levelNotes = {
  1: "For players who know the basic open chords but can’t play barre chords yet.",
  2: "For players who can hold E and A shape barre chords, like F and Bm.",
  3: "Too much of the song is above the Intermediate limits.",
};

// Each beat lists frets from the high E string down. Both bars are the engine's
// own output for Capo Study, without the tied repeat of the chord.
const barreBar = [
  ["1", "1", "2", "3", "3", "1"],
  ["", "", "2", "", "", ""],
  ["", "1", "", "", "", ""],
];
const openBar = [
  ["0", "0", "1", "2", "2", "0"],
  ["", "", "1", "", "", ""],
  ["", "0", "", "", "", ""],
];

function TabBar({ beats, label }: { beats: string[][]; label: string }) {
  return (
    <div class="tab-bar" role="img" aria-label={label}>
      {beats.map((frets, beat) => (
        <div class="tab-beat" key={beat}>
          {frets.map((fret, string) => (
            <span key={string}>{fret && <b>{fret}</b>}</span>
          ))}
        </div>
      ))}
    </div>
  );
}

function Example() {
  return (
    <div class="sheet example">
      <figure>
        <figcaption>
          <strong>What the tab says</strong>
          An F barre chord, with one finger across all six strings.
        </figcaption>
        <TabBar
          beats={barreBar}
          label="Tab for an F barre chord, 1 3 3 2 1 1 from low to high, then two single notes."
        />
      </figure>
      <figure>
        <figcaption>
          <strong>What you play instead</strong>
          An open E shape with a capo on fret 1. It sounds the same.
        </figcaption>
        <TabBar
          beats={openBar}
          label="Tab for an open E shape, 0 2 2 1 0 0 from low to high, then the same two notes, with a capo on fret 1."
        />
      </figure>
    </div>
  );
}

function count(amount: number, noun: string) {
  return `${amount} ${noun}${amount === 1 ? "" : "s"}`;
}

// A file can be dropped far down the score, out of sight of the file panel.
function scrollToError(element: HTMLElement | null) {
  element?.scrollIntoView({ block: "nearest" });
}

function barList(score: model.Score, indexes: number[]) {
  return indexes
    .map((index) => {
      const bar = score.masterBars[index];
      return bar.isAnacrusis ? "Pickup" : bar.barNumberText || index + 1;
    })
    .join(", ");
}

// 40% to 250% in steps of 5.
const speedPercents = Array.from({ length: 43 }, (_, step) => 40 + step * 5);

export function App() {
  const input = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const [loaded, setLoaded] = useState<Imported | null>(null);
  const [trackIndex, setTrackIndex] = useState(0);
  const [preferredTarget, setPreferredTarget] = useState(1);
  const [pickingByTrack, setPickingByTrack] = useState<
    Partial<Record<number, PickingStyle>>
  >({});
  const [thinFast, setThinFast] = useState(simplifyByDefault);
  const [easyChords, setEasyChords] = useState(simplifyByDefault);
  const [oneStrum, setOneStrum] = useState(false);
  const [view, setView] = useState<View>("original");
  const [speed, setSpeed] = useState(1);
  const [metronome, setMetronome] = useState(false);
  const [countIn, setCountIn] = useState(false);
  const [tone, setTone] = useState<GuitarTone>("written");
  const [loop, setLoop] = useState(false);
  const [loopBars, setLoopBars] = useState({ start: 0, end: 0 });
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [failedExport, setFailedExport] = useState<model.Score | null>(null);

  const plan = useMemo(
    () => loaded && planArrangements(loaded.score.tracks[trackIndex]),
    [loaded, trackIndex],
  );
  const level =
    plan?.targets.find((target) => target === preferredTarget) ??
    plan?.targets[0] ??
    // A Beginner tab has no easier target, but its chords can still be made simpler.
    (plan && easyChords ? 1 : undefined);
  const result = useMemo(() => {
    if (!loaded || !level) return null;
    try {
      return {
        arrangement: arrange(
          loaded.score,
          trackIndex,
          level,
          // The switch is hidden when there is nothing to simplify.
          thinFast && plan!.targets.length > 0,
          easyChords,
          oneStrum,
        ),
        error: "",
      };
    } catch (error) {
      return {
        arrangement: null,
        error:
          error instanceof Error
            ? error.message
            : "The arrangement couldn't be prepared.",
      };
    }
  }, [loaded, trackIndex, plan, level, thinFast, easyChords, oneStrum]);

  async function open(importing: ReturnType<typeof importScore>) {
    const id = ++request.current;
    setError("");
    setFailedExport(null);
    setBusy(true);
    try {
      const next = await importing;
      if (id !== request.current) return;
      setTrackIndex(next.tracks[0].index);
      setView("original");
      setPreferredTarget(1);
      setPickingByTrack({});
      setTone("written");
      setThinFast(simplifyByDefault);
      setEasyChords(simplifyByDefault);
      setOneStrum(false);
      setLoopBars({ start: 0, end: next.score.masterBars.length - 1 });
      setLoaded({ ...next, id });
    } catch (error) {
      if (id === request.current)
        setError(
          error instanceof Error
            ? error.message
            : "The file couldn't be opened.",
        );
    } finally {
      if (id === request.current) setBusy(false);
    }
  }

  // Without this, the browser leaves the page to open a file dropped outside the panel.
  useEffect(() => {
    const listeners = new AbortController();
    const { signal } = listeners;
    const hasFile = (event: DragEvent) =>
      event.dataTransfer?.types.includes("Files");
    window.addEventListener(
      "dragover",
      (event) => {
        if (!hasFile(event)) return;
        event.preventDefault();
        setDragging(true);
      },
      { signal },
    );
    window.addEventListener(
      "dragleave",
      (event) => {
        if (!event.relatedTarget) setDragging(false);
      },
      { signal },
    );
    window.addEventListener(
      "drop",
      (event) => {
        if (!hasFile(event)) return;
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer?.files[0];
        if (file) void open(importScore(file));
      },
      { signal },
    );
    return () => listeners.abort();
  }, []);

  const arrangement = result?.arrangement;
  const arrangementScore = arrangement?.score;
  const hasPickup = arrangementScore?.masterBars[0]?.isAnacrusis;
  const pickupMeter =
    hasPickup && tuxGuitarPickupMeter(arrangementScore, trackIndex);

  const unsimplifiedStaff =
    !!arrangementScore &&
    notationStaves(arrangementScore.tracks[trackIndex]).length > 0;
  const lostBends = useMemo(
    () =>
      arrangementScore ? lostBendBars(arrangementScore.tracks[trackIndex]) : [],
    [arrangementScore, trackIndex],
  );

  function downloadArrangement(format: "gp7" | "tuxguitar" = "gp7") {
    if (!arrangementScore || !loaded || !level || busy) return;
    setFailedExport(null);
    try {
      const file = exportScore(
        arrangementScore,
        trackIndex,
        loaded.fileName,
        levelNames[level],
        format,
      );
      const link = document.createElement("a");
      const url = URL.createObjectURL(file);
      link.href = url;
      link.download = file.name;
      document.body.appendChild(link);
      try {
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 0);
      }
    } catch {
      setFailedExport(arrangementScore);
    }
  }

  const visibleScore = view === "original" ? loaded?.score : arrangement?.score;
  const pickingStyle = pickingByTrack[trackIndex] ?? "unspecified";
  const pickingTrack = visibleScore?.tracks[trackIndex];
  const showPickingAdvice = pickingStyle !== "unspecified";
  const separatedBars = useMemo(
    () =>
      showPickingAdvice && pickingTrack
        ? separatedAttackBars(pickingTrack)
        : [],
    [showPickingAdvice, pickingTrack],
  );
  const visibleCapos = [
    ...new Set(
      visibleScore?.tracks[trackIndex].staves
        .filter((staff) => staff.isStringed && !staff.isPercussion)
        .map((staff) => staff.capo),
    ),
  ];
  const fastNotes = arrangement?.fastNotesRemoved ?? 0;
  const ornaments = arrangement?.ornamentsRemoved ?? 0;
  const graceNotes = arrangement?.graceNotesRemoved ?? 0;
  const chordNotes = arrangement?.chordNotesRemoved ?? 0;
  const chordsSwapped = arrangement?.chordsSwapped ?? 0;
  const strumsJoined = arrangement?.strumsJoined ?? 0;
  const rhythmCells = arrangement?.rhythmCellsSimplified ?? 0;
  const movedNotes = arrangement?.notesRefingered ?? 0;
  const difficultyWarnings = arrangement?.difficultyWarnings ?? [];
  const sourceTitle =
    loaded?.score.title.trim() || loaded?.fileName.replace(/\.[^.]+$/, "");
  const removed = [
    fastNotes > 0 && count(fastNotes, "fast note"),
    ornaments > 0 && count(ornaments, "ornament"),
    graceNotes > 0 && count(graceNotes, "grace note"),
    chordNotes > 0 && count(chordNotes, "chord note"),
  ].filter(Boolean);

  const filePanel = (
    <section
      class={`drop-zone${dragging ? " dragging" : ""}`}
      aria-label="Guitar tab file"
    >
      <p class="file-name">{loaded?.fileName ?? "Drop a tab here"}</p>
      {!loaded && (
        <p class="note">Guitar Pro (.gp3 to .gp) or MusicXML, up to 10 MB</p>
      )}
      <button
        class={loaded ? "button" : "button primary"}
        type="button"
        onClick={() => input.current?.click()}
      >
        {loaded ? "Open another file" : "Choose a file"}
      </button>
      {!loaded && (
        <button
          class="button"
          type="button"
          onClick={() => void open(loadSample())}
        >
          Try a sample
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept={extensions.join(",")}
        aria-label="Upload guitar tab"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void open(importScore(file));
        }}
      />
      {busy && <p role="status">Opening file…</p>}
      {error && (
        <p class="error" role="alert" ref={scrollToError}>
          {error}
        </p>
      )}
    </section>
  );

  return (
    <>
      <header class="masthead">
        <a class="brand" href="./">
          <img
            src={`${import.meta.env.BASE_URL}favicon.svg`}
            alt=""
            width="26"
            height="26"
          />
          Easy Arrange
        </a>
        <p>
          Your files stay on this computer.{" "}
          <a
            href="https://docs.google.com/forms/d/e/1FAIpQLSdFnGo6D4Qc6-cOrFdCpUZ5qzq98vmH24c064Y5DjxXhOSqWg/viewform"
            target="_blank"
            rel="noreferrer"
          >
            Give feedback
          </a>{" "}
          or{" "}
          <a
            href="https://github.com/RH00000/easy-arrange/issues/new"
            target="_blank"
            rel="noreferrer"
          >
            report on GitHub
          </a>
        </p>
      </header>

      {!loaded || !plan ? (
        <main class="start">
          <div class="pitch">
            <h1>Open a tab that’s too hard for you.</h1>
            <p>
              Easy Arrange writes a simpler version of the guitar part and keeps
              the timing. Play both, slow them down, and loop the bars you’re
              stuck on.
            </p>
            <div class="pickguard">{filePanel}</div>
          </div>
          <Example />
        </main>
      ) : (
        <main class="workspace">
          <aside class="pickguard" aria-label="Arrangement settings">
            {filePanel}
            <section class="settings" aria-label="Arrange">
              <label for="track">Track</label>
              <select
                id="track"
                value={trackIndex}
                onChange={(event) => {
                  setTrackIndex(Number(event.currentTarget.value));
                  setView("original");
                  setPreferredTarget(1);
                }}
              >
                {loaded.tracks.map((track) => (
                  <option key={track.index} value={track.index}>
                    {track.index + 1}. {track.name || "Untitled track"}
                  </option>
                ))}
              </select>

              <p class="grade">
                Your tab is <strong>{levelNames[plan.grade.level]}</strong>
              </p>
              <p class="note">{levelNotes[plan.grade.level]}</p>
              {plan.grade.reasons.length > 0 && (
                <details>
                  <summary>Why this grade?</summary>
                  <p>
                    {plan.grade.reasons.length} of{" "}
                    {count(plan.grade.playedBars, "bar")} with notes{" "}
                    {plan.grade.reasons.length === 1 ? "is" : "are"} above{" "}
                    {levelNames[plan.grade.level === 3 ? 2 : 1]} at the song’s
                    own tempo. A song can have one in 20 and keep the easier
                    grade.
                  </p>
                  <ul>
                    {plan.grade.reasons.map(({ bar, reasons }) => (
                      <li key={bar}>
                        <b>{barLabel(loaded.score.masterBars[bar - 1])}:</b>{" "}
                        {reasons.join(". ")}
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              {plan.targets.length > 0 ? (
                <>
                  <label for="level">Arrange it for</label>
                  <select
                    id="level"
                    value={level}
                    aria-describedby="level-note"
                    onChange={(event) => {
                      setPreferredTarget(Number(event.currentTarget.value));
                      setView("arrangement");
                    }}
                  >
                    {plan.targets.map((target) => (
                      <option key={target} value={target}>
                        {levelNames[target]}
                      </option>
                    ))}
                  </select>
                  <p class="note" id="level-note" aria-live="polite">
                    {levelNotes[level!]}
                  </p>
                  <label class="check">
                    <input
                      type="checkbox"
                      checked={thinFast}
                      aria-describedby="thin-note"
                      onChange={(event) => {
                        setThinFast(event.currentTarget.checked);
                        setView("arrangement");
                      }}
                    />
                    Thin out fast melody
                  </label>
                  <p class="note" id="thin-note">
                    Drops the least important notes where a bar is too fast for
                    this level at the song’s tempo. The notes you still play
                    keep their pitch and timing.
                  </p>
                </>
              ) : (
                <p class="note">
                  Every bar is already within the Beginner limits, so there’s
                  nothing that has to be simplified.
                </p>
              )}
              <label class="check">
                <input
                  type="checkbox"
                  checked={easyChords}
                  aria-describedby="easy-chords-note"
                  onChange={(event) => {
                    const { checked } = event.currentTarget;
                    setEasyChords(checked);
                    setView(
                      checked || plan.targets.length
                        ? "arrangement"
                        : "original",
                    );
                  }}
                />
                Easier chords
              </label>
              <p class="note" id="easy-chords-note">
                Swaps strummed chords for basic shapes, like C for Cadd9. It may
                add a capo. Solo notes keep their pitch and timing.
              </p>
              {easyChords && (
                <>
                  <label class="check">
                    <input
                      type="checkbox"
                      checked={oneStrum}
                      aria-describedby="one-strum-note"
                      onChange={(event) => {
                        setOneStrum(event.currentTarget.checked);
                        setView("arrangement");
                      }}
                    />
                    One strum per chord
                  </label>
                  <p class="note" id="one-strum-note">
                    Holds each chord until it or the bar changes, so you can
                    practice the changes first.
                  </p>
                </>
              )}

              <label for="picking-style">Picking style</label>
              <select
                id="picking-style"
                value={pickingStyle}
                aria-describedby="picking-advice"
                onChange={(event) =>
                  setPickingByTrack({
                    ...pickingByTrack,
                    [trackIndex]: event.currentTarget.value as PickingStyle,
                  })
                }
              >
                {Object.entries(pickingStyles).map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
              <p class="note" id="picking-advice" aria-live="polite">
                {pickingAdvice[pickingStyle]} This doesn’t change the grade or
                the arrangement.
              </p>
              {visibleScore && separatedBars.length > 0 && (
                <details>
                  <summary>
                    Notes together on separated strings in{" "}
                    {count(separatedBars.length, "bar")}
                  </summary>
                  <p>{barList(visibleScore, separatedBars)}</p>
                </details>
              )}
            </section>
          </aside>

          <section class="sheet" aria-labelledby="score-title">
            <div class="score-header">
              <div>
                <h1 id="score-title">{sourceTitle}</h1>
                <p>
                  {count(loaded.score.masterBars.length, "bar")},{" "}
                  {loaded.score.tempo} BPM
                  {visibleCapos.length === 1 &&
                    (visibleCapos[0] > 0
                      ? `, capo on fret ${visibleCapos[0]}`
                      : ", no capo")}
                </p>
              </div>
              <div class="view-switch" role="group" aria-label="Score version">
                <button
                  type="button"
                  aria-pressed={view === "original"}
                  onClick={() => setView("original")}
                >
                  Original
                </button>
                <button
                  type="button"
                  disabled={!level}
                  aria-pressed={view === "arrangement"}
                  onClick={() => setView("arrangement")}
                >
                  Arrangement
                </button>
              </div>
            </div>

            {view === "arrangement" && result?.error && (
              <p class="score-alert" role="alert">
                {result.error}
              </p>
            )}
            {view === "arrangement" && arrangement && arrangementScore && (
              <div class="outcome">
                <p role="status">
                  Graded <strong>{levelNames[arrangement.grade.level]}</strong>
                  {!difficultyWarnings.length &&
                    !unsimplifiedStaff &&
                    ", and every target and fidelity check passed"}
                  .{removed.length > 0 && ` Removed ${removed.join(" and ")}.`}
                  {chordsSwapped > 0 &&
                    ` Swapped ${count(chordsSwapped, "strummed chord")} for easier shapes.`}
                  {strumsJoined > 0 &&
                    ` Took out ${count(strumsJoined, "repeated strum")}.`}
                  {rhythmCells > 0 &&
                    ` Simplified ${count(rhythmCells, "accompaniment rhythm")}.`}
                  {movedNotes > 0 &&
                    ` Moved ${count(movedNotes, "note")} to new positions.`}
                  {!removed.length &&
                    !chordsSwapped &&
                    !strumsJoined &&
                    !rhythmCells &&
                    !movedNotes &&
                    " Nothing could be simplified, so this is the same as your original."}
                </p>
                <div class="downloads">
                  <button
                    class="button"
                    type="button"
                    disabled={busy}
                    onClick={() => downloadArrangement()}
                  >
                    Download GP7
                  </button>
                  {pickupMeter && (
                    <button
                      class="button"
                      type="button"
                      disabled={busy}
                      onClick={() => downloadArrangement("tuxguitar")}
                    >
                      Download for TuxGuitar
                    </button>
                  )}
                </div>
                <p class="note">
                  Downloads contain the selected track only, with its original
                  guitar sound. Layout and some notation may change.
                  {pickupMeter
                    ? ` The TuxGuitar copy writes the pickup as ${pickupMeter.numerator}/${pickupMeter.denominator} to preserve its length.`
                    : hasPickup &&
                      " A timing-compatible TuxGuitar download is unavailable for this pickup."}
                </p>
                {unsimplifiedStaff && (
                  <p class="note">
                    <strong>The notation staff wasn’t fully simplified.</strong>{" "}
                    This track also has a notation staff that doesn’t match the
                    tab. Its chords and rhythms are unchanged and still play,
                    and the download may open without showing the tab.
                  </p>
                )}
                {lostBends.length > 0 && (
                  <p class="note">
                    <strong>
                      Downloads will be missing{" "}
                      {count(lostBends.length, "bend")}.
                    </strong>{" "}
                    The GP7 export can’t save bends or whammy bar moves this
                    detailed. The notes stay, and playback here keeps the bends.
                    Bars affected:{" "}
                    {barList(arrangementScore, [...new Set(lostBends)])}.
                  </p>
                )}
                {failedExport === arrangementScore && (
                  <p class="error" role="alert">
                    This arrangement couldn’t be exported. Try another target or
                    score.
                  </p>
                )}
                {difficultyWarnings.length > 0 && (
                  <details class="difficulty-warning" open>
                    <summary>
                      {count(difficultyWarnings.length, "bar")} still above{" "}
                      {level === 1 ? "Beginner" : "Intermediate"}
                    </summary>
                    <ul aria-label="Difficulty reasons by bar" tabIndex={0}>
                      {difficultyWarnings.map(({ bar, reasons }) => {
                        const measure = arrangement.score.masterBars[bar - 1];
                        return (
                          <li key={bar}>
                            <b>{barLabel(measure)}:</b> {reasons.join(". ")}
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                )}
              </div>
            )}

            {visibleScore && (
              <ScorePlayer
                score={visibleScore}
                trackIndex={trackIndex}
                speed={speed}
                metronome={metronome}
                countIn={metronome && countIn}
                tone={tone}
                loopBars={loop ? loopBars : null}
                key={`${loaded.id}:${view}:${trackIndex}:${view === "arrangement" ? `${level}:${thinFast}:${easyChords}:${oneStrum}` : 3}`}
              >
                <label>
                  Speed
                  <select
                    value={speed}
                    onChange={(event) =>
                      setSpeed(Number(event.currentTarget.value))
                    }
                  >
                    {speedPercents.map((percent) => (
                      <option key={percent} value={percent / 100}>
                        {percent}%
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={metronome}
                    onChange={(event) =>
                      setMetronome(event.currentTarget.checked)
                    }
                  />
                  Metronome
                </label>
                {metronome && (
                  <label>
                    <input
                      type="checkbox"
                      checked={countIn}
                      onChange={(event) =>
                        setCountIn(event.currentTarget.checked)
                      }
                    />
                    Count-in
                  </label>
                )}
                <label>
                  Tone
                  <select
                    value={tone}
                    onChange={(event) =>
                      setTone(event.currentTarget.value as GuitarTone)
                    }
                  >
                    {Object.entries(guitarTones).map(([value, name]) => (
                      <option key={value} value={value}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={loop}
                    onChange={(event) => setLoop(event.currentTarget.checked)}
                  />
                  Loop
                </label>
                {loop &&
                  (["start", "end"] as const).map((bound) => (
                    <label key={bound}>
                      {bound === "start" ? "Start bar" : "End bar"}
                      <select
                        value={loopBars[bound]}
                        onChange={(event) => {
                          const index = Number(event.currentTarget.value);
                          setLoopBars(
                            bound === "start"
                              ? {
                                  start: index,
                                  end: Math.max(index, loopBars.end),
                                }
                              : {
                                  start: Math.min(index, loopBars.start),
                                  end: index,
                                },
                          );
                        }}
                      >
                        {loaded.score.masterBars.map((bar, index) => (
                          <option key={index} value={index}>
                            {bar.isAnacrusis
                              ? "Pickup"
                              : bar.barNumberText || index + 1}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
              </ScorePlayer>
            )}
          </section>
        </main>
      )}
    </>
  );
}

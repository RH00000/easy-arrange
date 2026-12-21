import { useMemo, useRef, useState } from "preact/hooks";
import type { model } from "@coderline/alphatab";
import { arrange, planArrangements } from "@easy-arrange/engine";
import { exportScore, tuxGuitarPickupMeter } from "./export-score";
import { extensions, importScore } from "./import-score";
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

function EmptyScore() {
  return (
    <div class="empty-score">
      <div class="staff-art" aria-hidden="true">
        <div class="staff-lines" />
        <div class="tab-mark">
          T<br />A<br />B
        </div>
        <span class="fret fret-one">0</span>
        <span class="fret fret-two">2</span>
        <span class="fret fret-three">4</span>
        <span class="fret fret-four">2</span>
      </div>
      <p>Open a tab to see your score here.</p>
    </div>
  );
}

export function App() {
  const input = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const [loaded, setLoaded] = useState<Imported | null>(null);
  const [trackIndex, setTrackIndex] = useState(0);
  const [preferredTarget, setPreferredTarget] = useState(1);
  const [pickingByTrack, setPickingByTrack] = useState<
    Partial<Record<number, PickingStyle>>
  >({});
  const [view, setView] = useState<View>("original");
  const [speed, setSpeed] = useState(1);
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
    plan?.targets[0];
  const result = useMemo(() => {
    if (!loaded || !level) return null;
    try {
      return {
        arrangement: arrange(loaded.score, trackIndex, level),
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
  }, [loaded, trackIndex, level]);

  async function openFile(file: File) {
    const id = ++request.current;
    setError("");
    setFailedExport(null);
    setBusy(true);
    try {
      const next = await importScore(file);
      if (id !== request.current) return;
      setTrackIndex(next.tracks[0].index);
      setView("original");
      setPreferredTarget(1);
      setPickingByTrack({});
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

  const arrangement = result?.arrangement;
  const arrangementScore = arrangement?.score;
  const hasPickup = arrangementScore?.masterBars[0]?.isAnacrusis;
  const pickupMeter =
    hasPickup && tuxGuitarPickupMeter(arrangementScore, trackIndex);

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
  const ornaments = arrangement?.ornamentsRemoved ?? 0;
  const graceNotes = arrangement?.graceNotesRemoved ?? 0;
  const rhythmCells = arrangement?.rhythmCellsSimplified ?? 0;
  const difficultyWarnings = arrangement?.difficultyWarnings ?? [];
  const sourceTitle =
    loaded?.score.title.trim() || loaded?.fileName.replace(/\.[^.]+$/, "");

  return (
    <>
      <header class="masthead">
        <div class="wrap masthead-inner">
          <a class="brand" href="./">
            <span class="brand-mark" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            Easy Arrange
          </a>
          <span class="header-note">
            <span aria-hidden="true" /> Files stay on this device
          </span>
        </div>
      </header>
      <main class="wrap">
        <section class="intro" aria-labelledby="heading">
          <h1 id="heading">
            Guitar tabs, <em>made easier.</em>
          </h1>
          <p>Open a score, simplify the part, and practice at your own pace.</p>
        </section>

        <div class="workspace">
          <aside class="sidebar" aria-label="Arrangement settings">
            <section class="side-panel">
              <h2>Source file</h2>
              <div
                class={`drop-zone${dragging ? " dragging" : ""}`}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={(event) => {
                  if (
                    !event.currentTarget.contains(
                      event.relatedTarget as Node | null,
                    )
                  )
                    setDragging(false);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  const file = event.dataTransfer?.files[0];
                  if (file) void openFile(file);
                }}
              >
                <span class="upload-icon" aria-hidden="true">
                  ↑
                </span>
                <p class="file-name">
                  {loaded?.fileName ?? "Drop a guitar tab here"}
                </p>
                <p class="file-types">Guitar Pro or MusicXML</p>
                <button
                  class="upload-button"
                  type="button"
                  onClick={() => input.current?.click()}
                >
                  {loaded ? "Replace file" : "Choose file"}
                </button>
                <input
                  ref={input}
                  type="file"
                  accept={extensions.join(",")}
                  aria-label="Upload guitar tab"
                  hidden
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (file) void openFile(file);
                  }}
                />
              </div>
              {busy && <p role="status">Opening file…</p>}
              {error && (
                <p class="import-error" role="alert">
                  {error}
                </p>
              )}
            </section>

            <section class="side-panel settings">
              <h2>Arrange</h2>
              <label for="track">Track</label>
              <select
                id="track"
                value={trackIndex}
                disabled={!loaded}
                onChange={(event) => {
                  setTrackIndex(Number(event.currentTarget.value));
                  setView("original");
                  setPreferredTarget(1);
                }}
              >
                {loaded ? (
                  loaded.tracks.map((track) => (
                    <option key={track.index} value={track.index}>
                      {track.index + 1}. {track.name || "Untitled track"}
                    </option>
                  ))
                ) : (
                  <option>Choose a file first</option>
                )}
              </select>
              {plan && (
                <>
                  <p class="rule-note">
                    Original difficulty · {levelNames[plan.grade.level]}
                  </p>
                  {plan.grade.reasons.length > 0 && (
                    <details class="rule-note">
                      <summary>Why this grade?</summary>
                      <ul>
                        {plan.grade.reasons.map(({ bar, reasons }) => (
                          <li key={bar}>
                            Bar {bar} · {reasons.join(" · ")}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  {level ? (
                    <>
                      <label for="level">Arrangement target</label>
                      <select
                        id="level"
                        value={level}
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
                    </>
                  ) : (
                    <p class="rule-note">All bars meet the Beginner limits.</p>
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
                  <p class="rule-note" id="picking-advice" aria-live="polite">
                    {pickingAdvice[pickingStyle]} Style is advisory. Grades use
                    the score.
                  </p>
                  {visibleScore && separatedBars.length > 0 && (
                    <details class="rule-note">
                      <summary>
                        Simultaneous notes on separated strings ·{" "}
                        {separatedBars.length}{" "}
                        {separatedBars.length === 1 ? "bar" : "bars"}
                      </summary>
                      <p>
                        {separatedBars
                          .map((index) => {
                            const bar = visibleScore.masterBars[index];
                            return bar.isAnacrusis
                              ? "Pickup"
                              : bar.barNumberText || index + 1;
                          })
                          .join(", ")}
                      </p>
                    </details>
                  )}
                </>
              )}
            </section>
          </aside>

          <section class="score-panel" aria-labelledby="score-title">
            <div class="score-header">
              <div>
                <h2 id="score-title">{sourceTitle || "Practice score"}</h2>
                {loaded && (
                  <p>
                    {loaded.score.masterBars.length} bars · {loaded.score.tempo}{" "}
                    BPM
                    {visibleCapos.length === 1 &&
                      (visibleCapos[0] > 0
                        ? ` · Capo at fret ${visibleCapos[0]}`
                        : " · No capo")}
                  </p>
                )}
              </div>
              <div class="view-switch" aria-label="Score version">
                <button
                  type="button"
                  disabled={!loaded}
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
            {loaded && (
              <div class="practice-settings">
                <label>
                  Speed{" "}
                  <select
                    value={speed}
                    onChange={(event) =>
                      setSpeed(Number(event.currentTarget.value))
                    }
                  >
                    <option value={0.5}>50%</option>
                    <option value={0.75}>75%</option>
                    <option value={1}>100%</option>
                    <option value={1.25}>125%</option>
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={loop}
                    onChange={(event) => setLoop(event.currentTarget.checked)}
                  />{" "}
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
                {view === "arrangement" && arrangement && (
                  <span class="rule-result" role="status">
                    {levelNames[arrangement.grade.level]} grade
                    {!difficultyWarnings.length &&
                      " · Target and fidelity checks passed"}
                    {` · ${ornaments} ornament${ornaments === 1 ? "" : "s"} and ${graceNotes} grace note${graceNotes === 1 ? "" : "s"} removed`}
                    {rhythmCells > 0 &&
                      ` · ${rhythmCells} accompaniment ${rhythmCells === 1 ? "rhythm" : "rhythms"} simplified`}
                  </span>
                )}
              </div>
            )}
            {view === "arrangement" && arrangementScore && (
              <div class="practice-settings">
                <button
                  class="play-button"
                  type="button"
                  disabled={busy}
                  onClick={() => downloadArrangement()}
                >
                  Download GP7
                </button>
                {pickupMeter && (
                  <button
                    class="play-button"
                    type="button"
                    disabled={busy}
                    onClick={() => downloadArrangement("tuxguitar")}
                  >
                    Download for TuxGuitar
                  </button>
                )}
                <span class="rule-note">
                  Selected track only. Layout and some notation may change.
                  {pickupMeter
                    ? ` The TuxGuitar copy writes the pickup as ${pickupMeter.numerator}/${pickupMeter.denominator} to preserve its length.`
                    : hasPickup &&
                      " A timing-compatible TuxGuitar download is unavailable for this pickup."}
                </span>
                {failedExport === arrangementScore && (
                  <span class="import-error" role="alert">
                    This arrangement couldn’t be exported. Try another target or
                    score.
                  </span>
                )}
              </div>
            )}
            {view === "arrangement" && result?.error && (
              <p class="score-alert" role="alert">
                {result.error}
              </p>
            )}
            {view === "arrangement" &&
              arrangement &&
              difficultyWarnings.length > 0 && (
                <div class="score-alert difficulty-warning" role="status">
                  <strong>Arrangement needs review</strong>
                  <span>
                    Checks flagged for the{" "}
                    {level === 1 ? "Beginner" : "Intermediate"} target
                  </span>
                  <ul aria-label="Difficulty reasons by bar" tabIndex={0}>
                    {difficultyWarnings.map(({ bar, reasons }) => {
                      const measure = arrangement.score.masterBars[bar - 1];
                      return (
                        <li key={bar}>
                          <b>
                            {measure.isAnacrusis
                              ? "Pickup"
                              : `Bar ${measure.barNumberText || bar}`}
                          </b>
                          {" · "}
                          {reasons.join(" · ")}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            {visibleScore ? (
              <ScorePlayer
                score={visibleScore}
                trackIndex={trackIndex}
                speed={speed}
                loopBars={loop ? loopBars : null}
                key={`${loaded?.id}:${view}:${trackIndex}:${view === "arrangement" ? level : 3}`}
              />
            ) : (
              !loaded && <EmptyScore />
            )}
          </section>
        </div>
      </main>
    </>
  );
}

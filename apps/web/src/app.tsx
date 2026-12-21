import { useMemo, useRef, useState } from "preact/hooks";
import { arrange, type Level } from "@easy-arrange/engine";
import { extensions, importScore } from "./import-score";
import { ScorePlayer } from "./score-player";

type Imported = Awaited<ReturnType<typeof importScore>> & { id: number };
type View = "original" | "arrangement";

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
  const [level, setLevel] = useState<Level>(1);
  const [view, setView] = useState<View>("original");
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");

  const result = useMemo(() => {
    if (!loaded) return null;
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
    setBusy(true);
    try {
      const next = await importScore(file);
      if (id !== request.current) return;
      setTrackIndex(next.tracks[0].index);
      setView("original");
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
  const visibleScore = view === "original" ? loaded?.score : arrangement?.score;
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
                onChange={(event) =>
                  setTrackIndex(Number(event.currentTarget.value))
                }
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
              <label for="level">Difficulty</label>
              <select
                id="level"
                value={level}
                disabled={!loaded}
                onChange={(event) => {
                  setLevel(Number(event.currentTarget.value) as Level);
                  setView("arrangement");
                }}
              >
                <option value={1}>1 · Beginner</option>
                <option value={2}>2 · Intermediate</option>
                <option value={3}>3 · Original</option>
              </select>
              <p class="rule-note">
                Beginner and intermediate simplify ornaments, chords, and wide
                fret stretches.
              </p>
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
                  disabled={!loaded}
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
                  Loop score
                </label>
                {view === "arrangement" && arrangement && (
                  <span class="rule-result" role="status">
                    {level === 3
                      ? "Original level"
                      : `${ornaments} ornament${ornaments === 1 ? "" : "s"} and ${graceNotes} grace note${graceNotes === 1 ? "" : "s"} removed`}
                    {rhythmCells > 0 &&
                      ` · ${rhythmCells} accompaniment ${rhythmCells === 1 ? "rhythm" : "rhythms"} simplified`}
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
                  <strong>Difficulty warning</strong>
                  <span>Above {level === 1 ? "Beginner" : "Intermediate"}</span>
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
                loop={loop}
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

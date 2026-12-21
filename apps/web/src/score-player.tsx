import {
  AlphaTabApi,
  PlayerMode,
  ScrollMode,
  StaveProfile,
  synth,
  type model,
} from "@coderline/alphatab";
import { useEffect, useRef, useState } from "preact/hooks";

type Props = {
  score: model.Score;
  trackIndex: number;
  speed: number;
  loop: boolean;
};

function clockTime(milliseconds: number): string {
  const seconds = Math.floor(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function ScorePlayer({ score, trackIndex, speed, loop }: Props) {
  const surface = useRef<HTMLDivElement>(null);
  const apiRef = useRef<AlphaTabApi | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [error, setError] = useState("");
  const [renderDelayed, setRenderDelayed] = useState(false);
  const [time, setTime] = useState({ current: 0, end: 0 });

  useEffect(() => {
    const base = import.meta.env.BASE_URL;
    const api = new AlphaTabApi(surface.current!, {
      core: { fontDirectory: `${base}font/` },
      display: { staveProfile: StaveProfile.ScoreTab, padding: [24, 28] },
      player: {
        playerMode: PlayerMode.EnabledSynthesizer,
        soundFont: `${base}soundfont/sonivox.sf2`,
        scrollMode: ScrollMode.Off,
      },
    });
    apiRef.current = api;
    api.error.on(() =>
      setError("The score or playback assets could not be loaded."),
    );
    const renderDeadline = window.setTimeout(
      () => setRenderDelayed(true),
      12_000,
    );
    api.renderFinished.on(() => {
      window.clearTimeout(renderDeadline);
      setRenderDelayed(false);
      setRendered(true);
    });
    api.playerReady.on(() => {
      api.changeTrackSolo([score.tracks[trackIndex]], true);
      setReady(true);
    });
    api.playerStateChanged.on((event) =>
      setPlaying(event.state === synth.PlayerState.Playing),
    );
    api.playerPositionChanged.on((event) =>
      setTime({ current: event.currentTime, end: event.endTime }),
    );
    api.renderScore(score, [trackIndex]);

    return () => {
      window.clearTimeout(renderDeadline);
      apiRef.current = null;
      api.destroy();
    };
  }, [score, trackIndex]);

  useEffect(() => {
    const api = apiRef.current;
    if (api) {
      api.playbackSpeed = speed;
      api.isLooping = loop;
    }
  }, [score, trackIndex, speed, loop, ready]);

  return (
    <>
      <div class="transport">
        <button
          class="play-button"
          type="button"
          disabled={!ready}
          onClick={() => apiRef.current?.playPause()}
        >
          <span aria-hidden="true">{playing ? "Ⅱ" : "▶"}</span>{" "}
          {playing ? "Pause" : "Play"}
        </button>
        <button
          class="stop-button"
          type="button"
          disabled={!ready}
          onClick={() => apiRef.current?.stop()}
        >
          Stop
        </button>
        <output class="timer" aria-label="Playback position">
          {clockTime(time.current)} / {clockTime(time.end)}
        </output>
        {!ready && !error && (
          <span class="audio-status" role="status">
            Loading playback…
          </span>
        )}
      </div>
      {error && (
        <p class="score-alert" role="alert">
          {error}
        </p>
      )}
      {renderDelayed && !error && (
        <p class="score-alert" role="alert">
          The notation hasn't rendered. Reload the page if the score doesn't
          appear.
        </p>
      )}
      {!rendered && !renderDelayed && !error && (
        <p class="score-alert" role="status">
          Rendering score…
        </p>
      )}
      {rendered && (
        <p class="tab-note">
          <strong>0</strong> in tab means play the string open.
        </p>
      )}
      <div
        class="notation"
        ref={surface}
        aria-label="Guitar score"
        aria-busy={!rendered && !renderDelayed && !error}
      />
    </>
  );
}

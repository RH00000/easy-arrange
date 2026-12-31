import {
  AlphaTabApi,
  PlayerMode,
  type rendering,
  StaveProfile,
  synth,
  type model,
} from "@coderline/alphatab";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { applyGuitarTone, type GuitarTone } from "./guitar-tone";
import {
  addClicks,
  clickChannel,
  clickSoundFont,
  countInFile,
} from "./metronome";

type Props = {
  score: model.Score;
  trackIndex: number;
  speed: number;
  metronome: boolean;
  countIn: boolean;
  tone: GuitarTone;
  loopBars: { start: number; end: number } | null;
  children: ComponentChildren;
};

function clockTime(milliseconds: number): string {
  const seconds = Math.floor(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function ScorePlayer({
  score,
  trackIndex,
  speed,
  metronome,
  countIn,
  tone,
  loopBars,
  children,
}: Props) {
  const surface = useRef<HTMLDivElement>(null);
  const transport = useRef<HTMLDivElement>(null);
  const apiRef = useRef<AlphaTabApi | null>(null);
  const loadedTone = useRef(tone);
  const resume = useRef<{ tick: number; playing: boolean } | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const counting = useRef(false);
  const [countingIn, setCountingIn] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [error, setError] = useState("");
  const [renderDelayed, setRenderDelayed] = useState(false);
  const [loopUnavailable, setLoopUnavailable] = useState(false);
  const [time, setTime] = useState({ current: 0, end: 0 });

  function setCounting(value: boolean) {
    counting.current = value;
    setCountingIn(value);
  }

  function startCountIn() {
    const api = apiRef.current!;
    const { currentTick, originalTempo } = api.player!.currentPosition;
    const bars = api.tickCache?.masterBars ?? [];
    const bar = bars.find(({ end }) => currentTick < end) ?? bars[0];
    if (!bar) return api.play();
    setCounting(true);
    api.scrollToCursor();
    api.player!.playOneTimeMidiFile(
      countInFile(
        bar.masterBar,
        currentTick - bar.start,
        originalTempo,
        clickChannel(score),
      ),
    );
  }

  function cancelCountIn() {
    if (!counting.current) return;
    setCounting(false);
    // Only play() makes alphaTab drop the count-in. Until then, seeking misplaces the score.
    const player = apiRef.current!.player!;
    player.pause();
    player.play();
    player.pause();
  }

  useEffect(() => {
    const base = import.meta.env.BASE_URL;
    const api = new AlphaTabApi(surface.current!, {
      core: { fontDirectory: `${base}font/` },
      display: { staveProfile: StaveProfile.ScoreTab, padding: [24, 28] },
      player: {
        playerMode: PlayerMode.EnabledSynthesizer,
        soundFont: `${base}soundfont/sonivox.sf2`,
      },
    });
    apiRef.current = api;
    let followedLine: number | undefined;
    // Keeps the line being played just below the sticky controls.
    function follow({ barBounds }: rendering.BeatBounds) {
      followedLine = barBounds.masterBarBounds.realBounds.y;
      window.scrollTo({
        top:
          window.scrollY +
          surface.current!.getBoundingClientRect().top +
          followedLine -
          transport.current!.offsetHeight -
          12,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
    }
    // alphaTab's own scrolling also moves the page when a score opens.
    api.customScrollHandler = {
      forceScrollTo: follow,
      onBeatCursorUpdating(beat) {
        if (
          api.playerState === synth.PlayerState.Playing &&
          beat.barBounds.masterBarBounds.realBounds.y !== followedLine
        )
          follow(beat);
      },
      [Symbol.dispose]() {},
    };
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
    api.midiLoad.on((file) => {
      applyGuitarTone(file, trackIndex, loadedTone.current);
      addClicks(file, clickChannel(score));
    });
    let clicksLoaded = false;
    // Loading the main soundfont clears the others, so add the clicks after it.
    api.soundFontLoaded.on(() => {
      if (clicksLoaded) return;
      clicksLoaded = true;
      api.loadSoundFont(clickSoundFont(), true);
    });
    api.playerReady.on(() => {
      api.changeTrackSolo([score.tracks[trackIndex]], true);
      api.player!.setChannelSolo(clickChannel(score), true);
      setReady(true);
      if (!resume.current) return;
      const { tick, playing } = resume.current;
      resume.current = null;
      // The reloaded player forgets its loop range. Setting the range also seeks, so set the position last.
      const range = api.playbackRange;
      api.playbackRange = range;
      api.tickPosition = tick;
      if (playing) api.play();
    });
    api.playerStateChanged.on((event) => {
      const started = event.state === synth.PlayerState.Playing;
      setPlaying(started);
      if (started) setCounting(false);
      if (started) api.scrollToCursor();
    });
    api.playerPositionChanged.on((event) => {
      setTime({ current: event.currentTime, end: event.endTime });
      // alphaTab reports no position during the count-in, only once it ends.
      if (counting.current) api.play();
    });
    api.renderScore(score, [trackIndex]);

    return () => {
      window.clearTimeout(renderDeadline);
      apiRef.current = null;
      api.destroy();
    };
  }, [score, trackIndex]);

  // Runs before the effects below, which seek.
  useEffect(cancelCountIn, [speed, metronome, countIn, tone, loopBars]);

  useEffect(() => {
    if (ready && apiRef.current) apiRef.current.playbackSpeed = speed;
  }, [speed, ready]);

  useEffect(() => {
    if (ready)
      apiRef.current?.player?.setChannelVolume(
        clickChannel(score),
        metronome ? 0.7 : 0, // Louder clicks clip over a loud guitar.
      );
  }, [metronome, ready, score]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api || loadedTone.current === tone) return;
    loadedTone.current = tone;
    // Reloading stops and rewinds the player, so pick up from the same place.
    resume.current ??= {
      tick: api.tickPosition,
      playing: api.playerState === synth.PlayerState.Playing,
    };
    api.loadMidiForScore();
  }, [tone]);

  useEffect(() => {
    const api = apiRef.current;
    if (!ready || !api) return;
    api.settings.player.enablePlaybackRangeSelection = !loopBars;
    const entireScore =
      loopBars?.start === 0 && loopBars.end === score.masterBars.length - 1;
    if (!loopBars || entireScore) {
      api.playbackRange = null;
      api.isLooping = entireScore;
      setLoopUnavailable(false);
      return;
    }

    // Written bar ticks omit repeats. Use the order that alphaTab actually plays.
    const playback = api.tickCache?.masterBars ?? [];
    const startIndex = playback.findIndex(
      (entry) => entry.masterBar.index === loopBars.start,
    );
    const end = playback.find(
      (entry, index) =>
        index >= startIndex && entry.masterBar.index === loopBars.end,
    );
    const start = playback[startIndex];
    const range =
      start && end && end.end > start.start
        ? { startTick: start.start, endTick: end.end }
        : null;
    api.playbackRange = range;
    api.isLooping = range !== null;
    setLoopUnavailable(!range);
  }, [loopBars, ready, score]);

  return (
    <>
      <div class="transport" ref={transport}>
        <button
          class="button primary play-button"
          type="button"
          disabled={!ready}
          onClick={() => {
            if (counting.current) cancelCountIn();
            else if (countIn && !playing) startCountIn();
            else apiRef.current?.playPause();
          }}
        >
          <span aria-hidden="true">{playing || countingIn ? "Ⅱ" : "▶"}</span>{" "}
          {playing || countingIn ? "Pause" : "Play"}
        </button>
        <button
          class="button stop-button"
          type="button"
          disabled={!ready}
          onClick={() => {
            cancelCountIn();
            apiRef.current?.stop();
          }}
        >
          Stop
        </button>
        <output class="timer" aria-label="Playback position" aria-live="off">
          {clockTime(time.current)} / {clockTime(time.end)}
        </output>
        {children}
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
      {loopUnavailable && (
        <p class="score-alert" role="status">
          This score’s playback order skips a loop boundary. Choose a different
          start or end bar.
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
      {/* alphaTab owns this node, so changing alerts must not replace it. */}
      <div
        key="notation"
        class="notation"
        ref={surface}
        onPointerDownCapture={cancelCountIn}
        aria-label="Guitar score"
        aria-busy={!rendered && !renderDelayed && !error}
      />
    </>
  );
}

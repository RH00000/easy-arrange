import { exporter, model, Settings } from "@coderline/alphatab";

type Meter = { numerator: number; denominator: number };

function findMeter(duration: number): Meter | null {
  const wholeNoteTicks = new model.MasterBar().calculateDuration(false);
  for (const denominator of [1, 2, 4, 8, 16, 32, 64]) {
    const numerator = (duration * denominator) / wholeNoteTicks;
    if (duration && Number.isInteger(numerator))
      return { numerator, denominator };
  }
  return null;
}

/** Copies a short bar with a meter as long as its notes. */
function withMeter(bar: model.MasterBar, { numerator, denominator }: Meter) {
  const ratio = bar.calculateDuration(false) / bar.calculateDuration();
  return Object.assign(new model.MasterBar(), bar, {
    timeSignatureNumerator: numerator,
    timeSignatureDenominator: denominator,
    timeSignatureCommon: false,
    tempoAutomations: bar.tempoAutomations.map((tempo) =>
      Object.assign(new model.Automation(), tempo, {
        ratioPosition: tempo.ratioPosition * ratio,
      }),
    ),
  });
}

/** GP7 can only mark the first bar as a pickup. A later short bar would come back at full length. */
function shortenBar(bar: model.MasterBar) {
  const duration = bar.calculateDuration();
  if (!bar.index || duration === bar.calculateDuration(false)) return bar;
  // shortcut: a length no meter fits, such as one triplet, still becomes a full bar. Pad it with rests if a real file needs it.
  const meter = findMeter(duration);
  return meter ? withMeter(bar, meter) : bar;
}

export function tuxGuitarPickupMeter(score: model.Score, trackIndex: number) {
  const pickup = score.masterBars[0];
  if (!pickup?.isAnacrusis) return null;

  const duration = pickup.calculateDuration();
  const firstStaffDuration =
    score.tracks[trackIndex]?.staves[0]?.bars[0]?.calculateDuration();
  return firstStaffDuration === duration ? findMeter(duration) : null;
}

/** The bar index of each bend or whammy bar move that alphaTab's GP7 exporter silently skips. */
export function lostBendBars(track: model.Track) {
  const maxPoints = 4;
  const beats = track.staves
    .flatMap((staff) => staff.bars)
    .flatMap((bar) => bar.voices)
    .flatMap((voice) => voice.beats);
  return beats
    .flatMap((beat) =>
      [
        beat.hasWhammyBar && beat.whammyBarPoints,
        ...beat.notes.map((note) => note.hasBend && note.bendPoints),
      ]
        .filter((points) => points && points.length > maxPoints)
        .map(() => beat.voice.bar.index),
    )
    .sort((a, b) => a - b);
}

export function exportScore(
  score: model.Score,
  trackIndex: number,
  sourceFileName: string,
  target: string,
  format: "gp7" | "tuxguitar" = "gp7",
) {
  const track = score.tracks[trackIndex];
  if (!track) throw new Error("Choose an arrangement track to export.");

  // Gp7Exporter clones its input and rebuilds track indexes on the copy.
  const selected = Object.assign(new model.Score(), score, {
    tracks: [track],
    backingTrack: undefined,
    masterBars: score.masterBars.map(shortenBar),
  });
  if (format === "tuxguitar") {
    const meter = tuxGuitarPickupMeter(score, trackIndex);
    if (!meter) throw new Error("The pickup needs a standard time signature.");

    // TuxGuitar measures the first bar by its time signature.
    selected.masterBars[0] = withMeter(score.masterBars[0], meter);
  }
  const bytes = new exporter.Gp7Exporter().export(selected, new Settings());
  const title =
    score.title.trim() || sourceFileName.replace(/\.[^.]+$/, "").trim();
  const stem = title.replace(/[<>:"/\\|?*]/g, "-").replace(/[ .]+$/, "");
  return new File(
    [new Uint8Array(bytes)],
    `${stem || "Arrangement"} - ${target}${format === "tuxguitar" ? " - TuxGuitar" : ""}.gp`,
    {
      type: "application/octet-stream",
    },
  );
}

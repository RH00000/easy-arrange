import { exporter, model, Settings } from "@coderline/alphatab";

export function tuxGuitarPickupMeter(score: model.Score, trackIndex: number) {
  const pickup = score.masterBars[0];
  if (!pickup?.isAnacrusis) return null;

  const duration = pickup.calculateDuration();
  const firstStaffDuration =
    score.tracks[trackIndex]?.staves[0]?.bars[0]?.calculateDuration();
  if (!duration || firstStaffDuration !== duration) return null;

  const wholeNoteTicks = new model.MasterBar().calculateDuration(false);
  for (const denominator of [1, 2, 4, 8, 16, 32, 64]) {
    const numerator = (duration * denominator) / wholeNoteTicks;
    if (Number.isInteger(numerator)) return { numerator, denominator };
  }
  return null;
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
  });
  if (format === "tuxguitar") {
    const meter = tuxGuitarPickupMeter(score, trackIndex);
    if (!meter) throw new Error("The pickup needs a standard time signature.");

    // TuxGuitar measures the first bar by its time signature.
    const [pickup, ...remaining] = score.masterBars;
    const ratio = pickup.calculateDuration(false) / pickup.calculateDuration();
    selected.masterBars = [
      Object.assign(new model.MasterBar(), pickup, {
        timeSignatureNumerator: meter.numerator,
        timeSignatureDenominator: meter.denominator,
        timeSignatureCommon: false,
        tempoAutomations: pickup.tempoAutomations.map((tempo) =>
          Object.assign(new model.Automation(), tempo, {
            ratioPosition: tempo.ratioPosition * ratio,
          }),
        ),
      }),
      ...remaining,
    ];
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

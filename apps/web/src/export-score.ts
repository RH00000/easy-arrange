import { exporter, model, Settings } from "@coderline/alphatab";

export function exportScore(
  score: model.Score,
  trackIndex: number,
  sourceFileName: string,
  target: string,
) {
  const track = score.tracks[trackIndex];
  if (!track) throw new Error("Choose an arrangement track to export.");

  // Gp7Exporter clones its input and rebuilds track indexes on the copy.
  const selected = Object.assign(new model.Score(), score, {
    tracks: [track],
    backingTrack: undefined,
  });
  const bytes = new exporter.Gp7Exporter().export(selected, new Settings());
  const title =
    score.title.trim() || sourceFileName.replace(/\.[^.]+$/, "").trim();
  const stem = title.replace(/[<>:"/\\|?*]/g, "-").replace(/[ .]+$/, "");
  return new File(
    [new Uint8Array(bytes)],
    `${stem || "Arrangement"} - ${target}.gp`,
    {
      type: "application/octet-stream",
    },
  );
}

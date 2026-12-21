import { model } from "@coderline/alphatab";
import { trackNotes } from "@easy-arrange/engine";

export const pickingStyles = {
  unspecified: "Unspecified",
  fingerstyle: "Fingerstyle",
  flatpicking: "Flatpicking",
  hybrid: "Hybrid picking",
} as const;

export type PickingStyle = keyof typeof pickingStyles;

export const pickingAdvice: Record<PickingStyle, string> = {
  unspecified: "Choose how you plan to play this track for practice tips.",
  fingerstyle:
    "Use separate fingers for simultaneous notes. Practice the bass and melody separately if their rhythms differ.",
  flatpicking:
    "Practice string changes slowly. A pick sweep staggers simultaneous notes on separated strings.",
  hybrid:
    "Use the pick for one note and a free finger for another. Start slowly before combining speed and string skips.",
};

export function separatedAttackBars(track: model.Track) {
  const attacks = new Map<string, { bar: number; strings: Set<number> }>();
  for (const note of trackNotes(track)) {
    const { beat } = note;
    const { bar } = beat.voice;
    if (
      !bar.staff.isStringed ||
      bar.staff.isPercussion ||
      !note.isStringed ||
      note.isTieDestination ||
      note.isDead ||
      beat.graceType !== model.GraceType.None ||
      beat.brushType !== model.BrushType.None ||
      beat.hasRasgueado
    )
      continue;
    const key = `${bar.staff.index}:${beat.absolutePlaybackStart}`;
    const attack = attacks.get(key) ?? { bar: bar.index, strings: new Set() };
    attack.strings.add(note.string);
    attacks.set(key, attack);
  }

  const bars = new Set<number>();
  for (const { bar, strings } of attacks.values()) {
    if (Math.max(...strings) - Math.min(...strings) + 1 > strings.size)
      bars.add(bar);
  }
  return [...bars].sort((a, b) => a - b);
}

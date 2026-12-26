/** Original exercises, easy to hard, in each style. They must come out in this order. */
import type { Style } from "../src/paths.ts";

type Step = { name: string; tex: string; level: string };

const tex = (tempo: number, bars: string[]) =>
  `\\tempo ${tempo}\n.\n${bars.join(" |\n")}`;
const four = (bar: string) => [bar, bar, bar, bar];

export const ladders: Record<Style, Step[]> = {
  riff: [
    {
      name: "quarters on one string",
      level: "beginner",
      tex: tex(90, four(":4 0.6 3.6 0.6 3.6")),
    },
    {
      name: "power chords in quarters",
      level: "beginner",
      tex: tex(100, four(":4 (0.6 2.5) (0.6 2.5) (3.6 5.5) (3.6 5.5)")),
    },
    {
      name: "moving quavers",
      level: "intermediate",
      tex: tex(115, four(":8 0.6 3.6 5.6 3.6 2.5 5.5 3.6 0.6")),
    },
    {
      name: "fast semiquavers with position shifts",
      level: "advanced",
      tex: tex(
        120,
        four(
          ":16 0.6 3.6 5.6 7.6 9.5 7.5 5.5 3.5 2.4 5.4 7.4 9.4 12.4 9.4 7.4 5.4",
        ),
      ),
    },
  ],
  chords: [
    {
      name: "one open chord per bar",
      level: "beginner",
      tex: tex(80, [
        ":2 (0.1 0.2 0.3 2.4 2.5 0.6) (0.1 0.2 0.3 2.4 2.5 0.6)",
        ":2 (0.1 1.2 2.3 2.4 0.5) (0.1 1.2 2.3 2.4 0.5)",
        ":2 (0.1 0.2 0.3 2.4 2.5 0.6) (0.1 0.2 0.3 2.4 2.5 0.6)",
        ":2 (0.1 1.2 2.3 2.4 0.5) (0.1 1.2 2.3 2.4 0.5)",
      ]),
    },
    {
      name: "open chords, two per bar",
      level: "intermediate",
      tex: tex(
        110,
        four(
          ":4 (0.1 1.2 0.3 2.4 3.5) (0.1 1.2 0.3 2.4 3.5) (3.1 0.2 0.3 0.4 2.5 3.6) (3.1 0.2 0.3 0.4 2.5 3.6)",
        ),
      ),
    },
    {
      name: "barre chords, two per bar, quavers",
      level: "advanced",
      tex: tex(
        120,
        four(
          ":8 (1.1 1.2 2.3 3.4 3.5 1.6) (1.1 1.2 2.3 3.4 3.5 1.6) (1.1 1.2 2.3 3.4 3.5 1.6) (1.1 1.2 2.3 3.4 3.5 1.6) (6.1 6.2 7.3 8.4 8.5 6.6) (6.1 6.2 7.3 8.4 8.5 6.6) (6.1 6.2 7.3 8.4 8.5 6.6) (6.1 6.2 7.3 8.4 8.5 6.6)",
        ),
      ),
    },
    {
      name: "a new barre chord on every beat",
      level: "advanced",
      tex: tex(
        160,
        four(
          ":4 (1.1 1.2 2.3 3.4 3.5 1.6) (6.1 7.2 8.3 8.4 6.5) (3.1 5.2 4.3 5.4 3.5) (8.1 8.2 9.3 10.4 10.5 8.6)",
        ),
      ),
    },
  ],
  solo: [
    {
      name: "slow scale in one position",
      level: "beginner",
      tex: tex(80, four(":4 5.3 7.3 5.2 8.2")),
    },
    {
      name: "quavers in one position",
      level: "beginner",
      tex: tex(80, four(":8 5.3 7.3 5.2 8.2 5.1 8.2 5.2 7.3")),
    },
    {
      name: "tone bends and slurs",
      level: "intermediate",
      tex: tex(95, four(":8 7.3{b (0 4)} 5.2 8.2 5.2{h} 7.2 5.2 7.3 5.3")),
    },
    {
      name: "fast run across the neck",
      level: "advanced",
      tex: tex(
        110,
        four(
          ":16 5.3 7.3 5.2 8.2 5.1 8.1 10.1 12.1 15.1 12.1 10.1 8.1 10.2 8.2 9.3 7.3",
        ),
      ),
    },
    {
      name: "sextuplet shred with skips",
      level: "advanced",
      tex: tex(
        130,
        four(
          ":16 {tu 6} 12.1 15.1 12.2 15.2 12.3 14.3 12.1 17.1 12.3 14.3 12.4 14.4 5.1 8.1 5.2 8.2 5.3 7.3 5.4 7.4 5.5 7.5 5.6 8.6",
        ),
      ),
    },
  ],
  fingerstyle: [
    {
      name: "open bass, one melody note per beat",
      level: "beginner",
      tex: tex(70, four(":4 (0.5 0.1) 1.2 0.2 1.2")),
    },
    {
      name: "arpeggio on a held chord",
      level: "beginner",
      tex: tex(90, four(":8 0.5 2.3 1.2 0.1 1.2 2.3 1.2 2.3")),
    },
    {
      name: "melody over a moving bass",
      level: "intermediate",
      tex: tex(
        84,
        four(":8 (3.5 0.1) 0.3 (2.5 3.2) 0.3 (0.5 1.2) 2.3 (3.6 0.2) 0.3"),
      ),
    },
    {
      name: "fast moving voices with barres high up",
      level: "advanced",
      tex: tex(
        110,
        four(
          ":16 (5.6 5.1) 5.2 5.3 7.4 (7.6 7.1) 7.2 8.3 9.4 (8.6 8.1) 8.2 9.3 10.4 (10.6 10.1) 10.2 11.3 12.4",
        ),
      ),
    },
  ],
};

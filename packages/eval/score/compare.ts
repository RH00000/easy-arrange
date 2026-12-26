/**
 * Before and after, on the cases both runs share.
 * node packages/eval/score/compare.ts <runA> <runB>
 */
import { components, type CaseRecord } from "./cases.ts";
import { groupsOf, readReport, type Row } from "./report.ts";

const [a, b] = process.argv.slice(2);
if (!a || !b) throw new Error("Name two scored runs.");
const [before, after] = [readReport(a), readReport(b)];
if (before.split !== after.split)
  throw new Error("The runs use different splits.");

const key = (c: CaseRecord) => `${c.song}/${c.track}/${c.level}/${c.variant}`;
const change = (from: number | null, to: number | null) =>
  from === null || to === null
    ? "-".padStart(17)
    : `${from.toFixed(1).padStart(5)}→${to.toFixed(1).padStart(5)} ${(to - from >= 0 ? "+" : "") + (to - from).toFixed(1)}`.padEnd(
        17,
      );

function table(from: Record<string, Row>, to: Record<string, Row>) {
  console.log(
    ["".padEnd(42), "total", ...components].map((n) => n.padEnd(17)).join(" "),
  );
  for (const [name, row] of Object.entries(from)) {
    const other = to[name];
    if (!other || name.includes("format:")) continue;
    console.log(
      `${name.padEnd(42)} ${[
        change(row.headline, other.headline),
        ...components.map((c) => change(row.scores[c], other.scores[c])),
      ].join(" ")} hard ${row.hardFailures}→${other.hardFailures}`,
    );
  }
}

if (!before.cases || !after.cases) {
  console.log("Held-out runs: averages only.");
  table(before.groups, after.groups);
} else {
  const old = new Map(before.cases.map((c) => [key(c), c]));
  const pairs = after.cases.flatMap((c) => {
    const match = old.get(key(c));
    return match ? [[match, c] as const] : [];
  });
  console.log(`${a} → ${b}: ${pairs.length} shared cases`);
  table(
    groupsOf(pairs.map(([from]) => from)),
    groupsOf(pairs.map(([, to]) => to)),
  );
  const moves = pairs.map(([from, to]) => ({
    name: key(to),
    total: to.headline - from.headline,
    drops: components.flatMap((c) => {
      const drop = (to.scores[c] ?? 0) - (from.scores[c] ?? 0);
      return from.scores[c] !== null && to.scores[c] !== null && drop < -5
        ? [`${c} ${drop.toFixed(0)}`]
        : [];
    }),
    newHard: to.hard.length && !from.hard.length ? to.hard[0].reason : "",
  }));
  const lost = moves
    .filter((m) => m.total < -5 || m.drops.length || m.newHard)
    .sort((x, y) => x.total - y.total);
  console.log(
    `\nLost more than 5 points in total or in a part: ${lost.length}`,
  );
  for (const m of lost.slice(0, 40))
    console.log(
      `  ${m.name}: ${m.total.toFixed(1)}  ${m.drops.join(", ")} ${m.newHard && `NEW HARD FAILURE: ${m.newHard}`}`,
    );
  if (lost.length > 40) console.log(`  and ${lost.length - 40} more`);
  const won = moves
    .filter((m) => m.total > 5)
    .sort((x, y) => y.total - x.total);
  console.log(`\nGained more than 5 points: ${won.length}`);
  for (const m of won.slice(0, 20))
    console.log(`  ${m.name}: +${m.total.toFixed(1)}`);
}

/**
 * Serves the blind rating page and saves each rating as it is made.
 * node packages/eval/rating/serve.ts [port]
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { data } from "../src/paths.ts";

export type Passage = {
  id: string;
  title: string;
  style: string;
  level: "beginner" | "intermediate";
  /** One-based. */
  startBar: number;
  barCount: number;
  originalFile: string;
  originalTrack: number;
  oldFile: string;
  newFile: string;
  /** Which version is shown as A. Never sent to the page. */
  a: "old" | "new";
  why: string;
};

const folder = path.join(data, "human-check");
const ratingsFile = path.join(folder, "ratings.json");
const alphaTab = path.resolve(
  import.meta.dirname,
  "../node_modules/@coderline/alphatab/dist",
);
const passages: Passage[] = JSON.parse(
  readFileSync(path.join(folder, "passages.json"), "utf8"),
);
const readRatings = (): Record<string, unknown> =>
  existsSync(ratingsFile) ? JSON.parse(readFileSync(ratingsFile, "utf8")) : {};
const scale = (value: unknown) =>
  value === null || [1, 2, 3, 4, 5].includes(value as number);
const fit = (value: unknown) =>
  value === null || ["too easy", "right", "too hard"].includes(value as string);

type Answer = { playability: unknown; recognizable: unknown; level: unknown };
const validAnswer = (value: Answer | undefined) =>
  !!value &&
  scale(value.playability) &&
  scale(value.recognizable) &&
  fit(value.level);

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://localhost");
  const send = (body: string | Buffer, type: string, status = 200) =>
    response
      .writeHead(status, { "content-type": type, "cache-control": "no-store" })
      .end(body);
  const json = (value: unknown, status?: number) =>
    send(JSON.stringify(value), "application/json", status);
  if (url.pathname === "/")
    return send(
      readFileSync(path.join(import.meta.dirname, "index.html")),
      "text/html; charset=utf-8",
    );
  if (url.pathname === "/passages")
    return json({
      passages: passages.map(
        ({ id, title, style, level, startBar, barCount, originalTrack }) => ({
          id,
          title,
          style,
          level,
          startBar,
          barCount,
          originalTrack,
        }),
      ),
      ratings: readRatings(),
    });
  const file = url.pathname.match(/^\/tab\/([\w-]+)\/(original|a|b)$/);
  if (file) {
    const passage = passages.find(({ id }) => id === file[1]);
    if (!passage) return json({ error: "Unknown passage" }, 404);
    const version =
      file[2] === "original"
        ? passage.originalFile
        : (file[2] === "a") === (passage.a === "old")
          ? passage.oldFile
          : passage.newFile;
    return send(
      readFileSync(path.join(data, version)),
      "application/octet-stream",
    );
  }
  if (url.pathname.startsWith("/alphatab/")) {
    const asset = path.join(alphaTab, url.pathname.slice("/alphatab/".length));
    if (!asset.startsWith(alphaTab) || !existsSync(asset))
      return json({ error: "Not found" }, 404);
    return send(
      readFileSync(asset),
      asset.endsWith("js") ? "text/javascript" : "application/octet-stream",
    );
  }
  if (url.pathname === "/ratings" && request.method === "POST") {
    // Another website open in the browser must not be able to post here.
    if (request.headers["content-type"] !== "application/json")
      return json({ error: "Send JSON" }, 415);
    let body = "";
    for await (const chunk of request) body += chunk;
    let rating: { id: string; a: Answer; b: Answer; note: string };
    try {
      rating = JSON.parse(body);
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }
    const passage = passages.find(({ id }) => id === rating.id);
    if (!passage || !validAnswer(rating.a) || !validAnswer(rating.b))
      return json({ error: "Invalid rating" }, 400);
    const { a, b } = rating;
    const ratings = {
      ...readRatings(),
      [passage.id]: {
        a,
        b,
        note: String(rating.note ?? "").slice(0, 2000),
        old: passage.a === "old" ? a : b,
        new: passage.a === "old" ? b : a,
        ratedAt: new Date().toISOString(),
      },
    };
    writeFileSync(`${ratingsFile}.tmp`, JSON.stringify(ratings, null, 2));
    renameSync(`${ratingsFile}.tmp`, ratingsFile);
    return json({ saved: true });
  }
  return json({ error: "Not found" }, 404);
});
const port = Number(process.argv[2] ?? 4180);
server.listen(port, "127.0.0.1", () =>
  console.log(
    `Rate ${passages.length} passages at http://127.0.0.1:${port}\nRatings are saved to ${ratingsFile}`,
  ),
);

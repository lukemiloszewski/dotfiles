import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { Deck } from "./deck.ts";

export type Library = { name: string; file: string; kind: "script" | "style" };
export type Mode = "cdn" | "inline";

export const LIBRARIES: readonly Library[] = [
  { name: "reveal.js", file: "dist/reveal.css", kind: "style" },
  { name: "reveal.js", file: "dist/reveal.js", kind: "script" },
  { name: "reveal.js", file: "dist/plugin/notes.js", kind: "script" },
  { name: "chart.js", file: "dist/chart.umd.min.js", kind: "script" },
];
export const CDN = "https://cdn.jsdelivr.net/npm";
export const ASSETS = path.join(import.meta.dir, "assets");

const require = createRequire(import.meta.url);

/** The deck as one HTML document: libraries from the pinned CDN with SRI, or inlined. */
export function renderPage(deck: Deck, mode: Mode = "cdn"): string {
  const sections = deck.slides
    .map(
      (slide, index) =>
        `<section id="slide-${index}" data-kind="${slide.kind}" data-section="${slide.section}"${slide.kind === "section" || slide.kind === "cover" ? ' data-background-color="var(--slide-bold)"' : ""}><div class="frame">${slide.html}</div>${slide.notes ? `<aside class="notes">${slide.notes}</aside>` : ""}</section>`,
    )
    .join("\n");
  const sectionTitles = JSON.stringify(
    Object.fromEntries(deck.sections.map((entry) => [entry.number, entry.title])),
  ).replace(/</g, "\\u003c");
  return [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="generator" content="ia-dev slides">',
    `<title>${escape(deck.title)}</title>`,
    ...LIBRARIES.filter((library) => library.kind === "style").map((library) => include(library, mode)),
    `<style>${readFileSync(path.join(ASSETS, "theme.css"), "utf8")}</style>`,
    "</head>",
    "<body>",
    '<div class="reveal">',
    '<div class="slides">',
    sections,
    "</div>",
    '<nav class="deck-footer" aria-label="Deck">',
    `<a class="deck-contents" href="#/1">Contents</a>`,
    `<span class="deck-title">${escape(deck.title)}</span>`,
    '<span class="deck-section"></span>',
    '<span class="deck-page"></span>',
    "</nav>",
    "</div>",
    `<script type="application/json" id="deck-sections">${sectionTitles}</script>`,
    ...LIBRARIES.filter((library) => library.kind === "script").map((library) => include(library, mode)),
    `<script>${readFileSync(path.join(ASSETS, "runtime.js"), "utf8")}</script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

/** The CDN URL and SRI hash of a library, both read from the installed, locked package. */
export function pinned(library: Library): { url: string; integrity: string } {
  const root = packageRoot(library.name);
  const version = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version as string;
  const bytes = readFileSync(path.join(root, library.file));
  return {
    url: `${CDN}/${library.name}@${version}/${library.file}`,
    integrity: `sha384-${createHash("sha384").update(bytes).digest("base64")}`,
  };
}

function include(library: Library, mode: Mode): string {
  if (mode === "inline") {
    const text = readFileSync(path.join(packageRoot(library.name), library.file), "utf8");
    return library.kind === "style"
      ? `<style>${text}</style>`
      : `<script>${text.replace(/<\/script/gi, "<\\/script")}</script>`;
  }
  const { url, integrity } = pinned(library);
  return library.kind === "style"
    ? `<link rel="stylesheet" href="${url}" integrity="${integrity}" crossorigin="anonymous">`
    : `<script src="${url}" integrity="${integrity}" crossorigin="anonymous"></script>`;
}

function packageRoot(name: string): string {
  return path.dirname(require.resolve(`${name}/package.json`));
}

function escape(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

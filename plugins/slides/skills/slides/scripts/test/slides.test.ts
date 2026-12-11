import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { findDecks, main } from "../slides.ts";

const DECK = "# Deck\n\n---\n\n# Part\n\n---\n\n## Slide\n\nBody\n";

let root: string;
let source: string;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "slides-"));
  mkdirSync(path.join(root, "docs/slides/demo"), { recursive: true });
  source = path.join(root, "docs/slides/demo/README.md");
  writeFileSync(source, DECK);
  spyOn(console, "log").mockImplementation(() => undefined);
  spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("main", () => {
  test("finds the decks under docs/slides", () => {
    expect(findDecks(root)).toEqual([source]);
  });

  test("builds a page that check then accepts", () => {
    expect(main(["build"], root)).toBe(0);
    expect(main(["check"], root)).toBe(0);
  });

  test("refuses to write the page over the deck's markdown", () => {
    expect(main(["build", source, "--out", source], root)).toBe(2);
    expect(readFileSync(source, "utf8")).toBe(DECK);
  });

  test("fails check when the markdown moved on", () => {
    main(["build"], root);
    writeFileSync(source, DECK.replace("Body", "Changed"));

    expect(main(["check"], root)).toBe(1);
  });

  test("fails check when no page was built", () => {
    expect(main(["check"], root)).toBe(1);
  });

  test("writes nothing for a deck with problems", () => {
    writeFileSync(source, DECK.replace("## Slide", "Slide"));

    expect(main(["build"], root)).toBe(1);
    expect(() => readFileSync(path.join(root, "docs/slides/demo/index.html"))).toThrow();
  });

  test("writes an inlined page elsewhere with --out, which check calls stale", () => {
    const out = path.join(root, "offline.html");

    expect(main(["build", source, "--inline", "--out", out], root)).toBe(0);
    expect(readFileSync(out, "utf8")).not.toContain("cdn.jsdelivr.net");
    expect(main(["check"], root)).toBe(1);
  });

  test("refuses an unknown command or --out with several decks", () => {
    expect(main(["publish"], root)).toBe(2);
    expect(main(["build", source, source, "--out", "x.html"], root)).toBe(2);
    expect(main(["build", "--nope"], root)).toBe(2);
  });
});

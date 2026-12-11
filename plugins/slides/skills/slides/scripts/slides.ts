import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { buildDeck, DeckError } from "./deck.ts";
import { renderPage, type Mode } from "./page.ts";
import { formatProblems, validateHtml } from "./validate.ts";

export type Outcome = { source: string; output: string; html: string | null; problems: string[] };

export const SOURCE = "README.md";
export const OUTPUT = "index.html";
export const DECKS = "docs/slides";
export const USAGE = [
  "usage: bun slides.ts build [<deck.md>...] [--inline] [--out <page.html>]",
  "       bun slides.ts check [<deck.md>...]",
  `A deck defaults to every ${DECKS}/*/${SOURCE}, and its page is the ${OUTPUT} beside it.`,
  "--inline puts the libraries in the page, for offline viewing; --out writes one deck elsewhere.",
  "check builds each deck in memory and fails if it has problems or its committed page differs.",
].join("\n");

/** Build one deck's page from its markdown and validate it; problems leave the page unwritten. */
export function compile(source: string, mode: Mode, output?: string): Outcome {
  const target = output ?? path.join(path.dirname(source), OUTPUT);
  try {
    const html = renderPage(buildDeck(readFileSync(source, "utf8")), mode);
    const found = validateHtml(html, { baseDir: path.dirname(source), page: OUTPUT });
    return {
      source,
      output: target,
      html,
      problems: found.length > 0 ? formatProblems(found).split("\n") : [],
    };
  } catch (error) {
    if (error instanceof DeckError) {
      return { source, output: target, html: null, problems: error.problems };
    }
    throw error;
  }
}

/** Run `build` or `check` and return the exit code: 0 clean, 1 problems or a stale page, 2 usage. */
export function main(argv: string[], root: string = repositoryRoot()): number {
  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse(argv);
  } catch (error) {
    console.error(`${(error as Error).message}\n${USAGE}`);
    return 2;
  }
  const { command, inline, out, named } = parsed;
  const sources = named.length > 0 ? named.map((name) => path.resolve(name)) : findDecks(root);
  const usable =
    (command === "build" || command === "check") &&
    sources.length > 0 &&
    (out === undefined || (command === "build" && sources.length === 1));
  if (!usable) {
    console.error(USAGE);
    return 2;
  }
  const target = out === undefined ? undefined : path.resolve(out);
  if (target !== undefined && sources.some((source) => sameFile(source, target))) {
    console.error(`--out ${out} is the deck's markdown; write the page somewhere else`);
    return 2;
  }
  const mode: Mode = command === "build" && inline ? "inline" : "cdn";
  let failed = false;
  for (const source of sources) {
    const outcome = compile(source, mode, target);
    const name = path.relative(root, source);
    if (outcome.problems.length > 0 || outcome.html === null) {
      failed = true;
      console.error(`${name}: ${outcome.problems.length} problems\n  ${outcome.problems.join("\n  ")}`);
      continue;
    }
    if (command === "build") {
      writeFileSync(outcome.output, outcome.html);
      console.log(`${name}: built ${path.relative(root, outcome.output)}`);
      continue;
    }
    const current = existsSync(outcome.output) ? readFileSync(outcome.output, "utf8") : null;
    if (current !== outcome.html) {
      failed = true;
      console.error(`${name}: ${path.relative(root, outcome.output)} is stale; run make slides`);
      continue;
    }
    console.log(`${name}: ok`);
  }
  return failed ? 1 : 0;
}

/** Every deck under docs/slides: a folder holding a README.md. */
export function findDecks(root: string): string[] {
  const folder = path.join(root, DECKS);
  if (!existsSync(folder)) {
    return [];
  }
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(folder, entry.name, SOURCE)))
    .map((entry) => path.join(folder, entry.name, SOURCE))
    .sort();
}

function sameFile(first: string, second: string): boolean {
  const real = (name: string) => (existsSync(name) ? realpathSync(name) : path.resolve(name));
  return real(first) === real(second);
}

function parse(argv: string[]): { command: string; inline: boolean; out?: string; named: string[] } {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { inline: { type: "boolean", default: false }, out: { type: "string" } },
  });
  const [command = "", ...named] = positionals;
  return { command, inline: values.inline ?? false, out: values.out, named };
}

function repositoryRoot(): string {
  return path.resolve(import.meta.dir, "../../../../..");
}

if (import.meta.main) {
  process.exit(main(process.argv.slice(2)));
}

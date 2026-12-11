import { existsSync } from "node:fs";
import path from "node:path";
import { load, type Cheerio, type CheerioAPI } from "cheerio";
import type { Element } from "domhandler";
import { parse } from "parse5";
import { readChart } from "./chart.ts";

export type Problem = { slide: number | null; message: string };
export type Budget = {
  words: number;
  captionWords: number;
  items: number;
  codeLines: number;
  tableRows: number;
  referenceRows: number;
};
export type Options = { baseDir?: string | null; page?: string | null; budget?: Budget };

export const BUDGET: Budget = { words: 70, captionWords: 30, items: 6, codeLines: 16, tableRows: 7, referenceRows: 16 };
export const KINDS = ["cover", "contents", "section", "content"];

const LEFTOVER_MARKDOWN = /\*\*|```|\$\$|^\s*#{1,6}\s|\]\(|^\s*\|.*\|\s*$/m;
const IGNORED_PARSE_ERRORS = new Set(["missing-doctype"]);
const RAW_TEXT = /<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>/gi;
const TAG = /<(\/?)([a-zA-Z][\w:-]*)\b[^>]*>/g;
const VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

/** Every problem in a built deck: HTML parse errors, then structure, links, charts, diagrams, code and size. */
export function validateHtml(
  html: string,
  { baseDir = null, page = null, budget = BUDGET }: Options = {},
): Problem[] {
  const problems: Problem[] = [...parseErrors(html), ...unbalancedTags(html)];
  const $ = load(html);
  const slides = $(".reveal > .slides > section");
  if ($(".reveal > .slides").length !== 1) {
    problems.push({ slide: null, message: "the page needs exactly one .reveal > .slides" });
  }
  if (slides.length === 0) {
    problems.push({ slide: null, message: "the deck has no slides" });
  }
  problems.push(...checkAssets($));
  slides.each((index, element) => {
    const slide = $(element);
    const at = (message: string): Problem => ({ slide: index, message });
    problems.push(...checkStructure(slide, index).map(at));
    problems.push(...checkLinks($, slide, slides.length, baseDir, page).map(at));
    problems.push(...checkCharts($, slide).map(at));
    problems.push(...checkDiagrams($, slide).map(at));
    problems.push(...checkCode($, slide).map(at));
    if (slide.attr("data-kind") === "content") {
      problems.push(...checkBudget($, slide, budget).map(at));
    }
  });
  return problems;
}

/** One line per problem, naming the slide as the browser's `#/N` hash does. */
export function formatProblems(problems: Problem[]): string {
  return problems
    .map((problem) => (problem.slide === null ? problem.message : `#/${problem.slide}: ${problem.message}`))
    .join("\n");
}

function parseErrors(html: string): Problem[] {
  const errors: Problem[] = [];
  parse(html, {
    sourceCodeLocationInfo: true,
    onParseError: (error) => {
      if (!IGNORED_PARSE_ERRORS.has(error.code)) {
        errors.push({ slide: null, message: `HTML parse error ${error.code} at line ${error.startLine}, column ${error.startCol}` });
      }
    },
  });
  return errors;
}

function unbalancedTags(html: string): Problem[] {
  const problems: Problem[] = [];
  const stack: { name: string; line: number }[] = [];
  const text = html.replace(RAW_TEXT, (match) => match.replace(/[^\n]/g, " "));
  for (const match of text.matchAll(TAG)) {
    const [whole, closing, raw] = match;
    const name = raw!.toLowerCase();
    const line = text.slice(0, match.index).split("\n").length;
    if (VOID_ELEMENTS.has(name) || whole.endsWith("/>")) {
      continue;
    }
    if (!closing) {
      stack.push({ name, line });
      continue;
    }
    const open = stack.pop();
    if (open?.name !== name) {
      problems.push({
        slide: null,
        message: `HTML </${name}> at line ${line} closes ${open ? `<${open.name}> from line ${open.line}` : "nothing"}`,
      });
      return problems;
    }
  }
  for (const open of stack) {
    problems.push({ slide: null, message: `HTML <${open.name}> at line ${open.line} is never closed` });
  }
  return problems;
}

function checkAssets($: CheerioAPI): Problem[] {
  const problems: Problem[] = [];
  $("script[src], link[rel=stylesheet][href]").each((_, element) => {
    const node = $(element);
    const url = node.attr("src") ?? node.attr("href") ?? "";
    if (!/^https:\/\//.test(url)) {
      problems.push({ slide: null, message: `asset ${url} is not served over https` });
    }
    if (!/^sha(256|384|512)-/.test(node.attr("integrity") ?? "")) {
      problems.push({ slide: null, message: `asset ${url} has no integrity hash` });
    }
    if (node.attr("crossorigin") !== "anonymous") {
      problems.push({ slide: null, message: `asset ${url} needs crossorigin="anonymous" for its integrity check` });
    }
  });
  return problems;
}

function checkStructure(slide: Cheerio<Element>, index: number): string[] {
  const problems: string[] = [];
  const kind = slide.attr("data-kind") ?? "";
  if (!KINDS.includes(kind)) {
    problems.push(`unknown slide kind "${kind}"`);
  }
  if (slide.attr("id") !== `slide-${index}`) {
    problems.push(`the slide's id is "${slide.attr("id")}", not slide-${index}`);
  }
  const headings = slide.find("h2").length;
  if ((kind === "content" || kind === "contents") && headings !== 1) {
    problems.push(`a ${kind} slide has one h2 title; it has ${headings}`);
  }
  if ((kind === "cover" || kind === "section") && slide.find("h1").length !== 1) {
    problems.push(`a ${kind} slide has one h1`);
  }
  if (slide.find("section").length > 0) {
    problems.push("vertical slides are not used; keep the deck flat and navigate by the contents");
  }
  const text = slide.clone().find("pre, code, script, svg, aside, math").remove().end().text();
  if (LEFTOVER_MARKDOWN.test(text)) {
    problems.push(`markdown was left unrendered: "${LEFTOVER_MARKDOWN.exec(text)?.[0].trim()}"`);
  }
  if (slide.find("aside.notes aside").length > 0) {
    problems.push("speaker notes are nested");
  }
  return problems;
}

function checkLinks(
  $: CheerioAPI,
  slide: Cheerio<Element>,
  total: number,
  baseDir: string | null,
  page: string | null,
): string[] {
  const own = baseDir !== null && page !== null ? path.resolve(baseDir, page) : null;
  const problems: string[] = [];
  slide.find("a[href]").each((_, element) => {
    const href = $(element).attr("href") ?? "";
    const internal = /^#\/(\d+)$/.exec(href);
    if (internal) {
      const target = Number(internal[1]);
      if (target >= total) {
        problems.push(`link ${href} points past the last slide (#/${total - 1})`);
      }
      return;
    }
    if (href.startsWith("#")) {
      problems.push(`link ${href} is not a slide link; use #/N`);
      return;
    }
    if (!/^(https?:|mailto:)/.test(href) && baseDir !== null) {
      const file = localFile(baseDir, href);
      if (file === null) {
        problems.push(`link ${href} has a malformed escape`);
      } else if (file !== own && !existsSync(file)) {
        problems.push(`link ${href} names a file that does not exist`);
      }
    }
  });
  slide.find("img").each((_, element) => {
    const source = $(element).attr("src") ?? "";
    if (!$(element).attr("alt")) {
      problems.push(`image ${source} has no alt text`);
    }
    if (baseDir !== null && !/^(https?:|data:)/.test(source)) {
      const file = localFile(baseDir, source);
      if (file === null) {
        problems.push(`image ${source} has a malformed escape`);
      } else if (!existsSync(file)) {
        problems.push(`image ${source} does not exist`);
      }
    }
  });
  return problems;
}

function checkCharts($: CheerioAPI, slide: Cheerio<Element>): string[] {
  const problems: string[] = [];
  slide.find("figure.chart").each((_, element) => {
    const figure = $(element);
    if (figure.find("canvas").length !== 1) {
      problems.push("a chart needs one canvas");
    }
    try {
      readChart(figure.find('script[type="application/json"]').text());
    } catch (error) {
      problems.push((error as Error).message);
    }
  });
  if (slide.find("figure.chart").length > 1) {
    problems.push("one chart per slide; split the rest onto their own slides");
  }
  return problems;
}

function checkDiagrams($: CheerioAPI, slide: Cheerio<Element>): string[] {
  const problems: string[] = [];
  slide.find("svg.pele").each((_, element) => {
    const svg = $(element);
    const box = (svg.attr("viewBox") ?? "").split(/\s+/).map(Number);
    if (box.length !== 4 || box.some((value) => !Number.isFinite(value)) || box[2]! <= 0 || box[3]! <= 0) {
      problems.push(`a diagram has a bad viewBox "${svg.attr("viewBox")}"`);
    }
    if (/="[^"]*\b(?:NaN|undefined|Infinity)\b/.test($.html(svg))) {
      problems.push("a diagram has a coordinate that is not a number");
    }
  });
  return problems;
}

function checkCode($: CheerioAPI, slide: Cheerio<Element>): string[] {
  const problems: string[] = [];
  slide.find(".code-block").each((_, element) => {
    const block = $(element);
    const lines = block.find(".line").length;
    const raw = block.attr("data-steps");
    if (raw === undefined) {
      return;
    }
    let steps: number[][];
    try {
      steps = JSON.parse(raw);
    } catch {
      problems.push("a code block's steps do not parse");
      return;
    }
    if (block.find(".code-step.fragment").length !== steps.length) {
      problems.push("a code block has a different number of step fragments and steps");
    }
    if (steps.flat().some((line) => line < 1 || line > lines)) {
      problems.push(`a code step names a line outside the block's ${lines} lines`);
    }
  });
  return problems;
}

function checkBudget($: CheerioAPI, slide: Cheerio<Element>, budget: Budget): string[] {
  const problems: string[] = [];
  const body = slide.find(".slide-body").clone();
  body.find("pre, script, svg, table, aside, figure, .captions, .math-display").remove();
  body.find(".math-inline").replaceWith(" formula ");
  body.find("br").replaceWith(" ");
  body.find("p, li, h3, h4, div, blockquote").append(" ");
  const words = countWords(body.text());
  if (words > budget.words) {
    problems.push(`${words} words of prose; keep a slide under ${budget.words}, move detail to the notes`);
  }
  if (slide.find(".slide-body .captions").length > 1) {
    problems.push("one captioned code block per slide; their steps would share one sequence");
  }
  slide.find(".slide-body .captions > li").each((index, element) => {
    const caption = countWords($(element).text());
    if (caption > budget.captionWords) {
      problems.push(`caption ${index + 1} has ${caption} words; keep each under ${budget.captionWords}`);
    }
  });
  slide.find(".slide-body ul, .slide-body ol").each((_, element) => {
    const items = $(element).children("li").length;
    if (items > budget.items) {
      problems.push(`a list of ${items} items; keep it to ${budget.items}`);
    }
  });
  slide.find(".slide-body .code-block").each((_, element) => {
    const lines = $(element).find(".line").length;
    if (lines > budget.codeLines) {
      problems.push(`a code block of ${lines} lines; show at most ${budget.codeLines}`);
    }
  });
  const tableRows = slide.find(".slide-body.reference").length > 0 ? budget.referenceRows : budget.tableRows;
  slide.find(".slide-body table").each((_, element) => {
    const rows = $(element).find("tbody tr").length;
    if (rows > tableRows) {
      problems.push(`a table of ${rows} rows; keep it to ${tableRows}`);
    }
  });
  return problems;
}

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

function localFile(baseDir: string, url: string): string | null {
  try {
    return path.resolve(baseDir, decodeURI(url.split(/[?#]/)[0] ?? ""));
  } catch {
    return null;
  }
}

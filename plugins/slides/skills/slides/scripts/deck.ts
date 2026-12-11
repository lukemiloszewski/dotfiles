import { Marked, type Token, type Tokens } from "marked";
import { readChart } from "./chart.ts";
import { highlightCode, parseInfo } from "./code.ts";
import { renderDiagram } from "./diagram.ts";
import { mathExtension } from "./math.ts";
import { BUDGET } from "./validate.ts";

export type Kind = "cover" | "contents" | "section" | "content";
export type Slide = {
  kind: Kind;
  title: string;
  section: number;
  html: string;
  notes: string;
  source: number;
};
export type Section = { number: number; title: string; lede: string; index: number; count: number };
export type Deck = { title: string; subtitle: string; slides: Slide[]; sections: Section[] };

export class DeckError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(problems.join("\n"));
    this.problems = problems;
  }
}

export const SLIDE_BREAK = /^-{3,}\s*$/;
export const COLUMN_BREAK = /^\*{3,}\s*$/;
export const NOTE = /^Note:\s*/;
export const STAT = /^\*\*[~<>≈$£€+-]?\d[^*]*\*\*/;

/** Turn deck markdown into slides: `---` between slides, `# ` opens a section, `## ` titles a slide. */
export function buildDeck(markdown: string): Deck {
  const lexed = new Marked(mathExtension()).lexer(markdown);
  const problems: string[] = [];
  const groups = splitSlides(lexed, problems);
  const renderer = createRenderer();
  const slides: Slide[] = [];
  const sections: Section[] = [];
  let section = 0;
  groups.forEach((tokens, position) => {
    const source = position + 1;
    try {
      const first = tokens[0];
      if (position === 0) {
        slides.push(cover(tokens, source, renderer, lexed.links));
        return;
      }
      if (first?.type === "heading" && (first as Tokens.Heading).depth === 1) {
        section += 1;
        const built = sectionSlide(tokens, source, section, renderer, lexed.links);
        sections.push({
          number: section,
          title: built.title,
          lede: built.lede,
          index: 0,
          count: 0,
        });
        slides.push(built.slide);
        return;
      }
      slides.push(content(tokens, source, section, sections, renderer, lexed.links));
    } catch (error) {
      problems.push(`markdown slide ${source}: ${(error as Error).message}`);
    }
  });
  if (problems.length > 0) {
    throw new DeckError(problems);
  }
  if (sections.length === 0) {
    throw new DeckError(["the deck has no sections; open each part with a `# Heading` slide"]);
  }
  const [title, ...rest] = slides;
  const ordered = [title!, contents(sections), ...rest];
  for (const entry of sections) {
    entry.index = ordered.findIndex((slide) => slide.kind === "section" && slide.section === entry.number);
    entry.count = ordered.filter((slide) => slide.section === entry.number).length;
  }
  ordered[1] = contents(sections);
  return {
    title: plainText(title!.title),
    subtitle: plainText(subtitleOf(groups[0] ?? [])),
    slides: ordered,
    sections,
  };
}

function splitSlides(tokens: Token[], problems: string[]): Token[][] {
  const groups: Token[][] = [[]];
  for (const token of tokens) {
    if (token.type === "hr" && SLIDE_BREAK.test(token.raw.trim())) {
      groups.push([]);
      continue;
    }
    if (token.type === "heading" && /\n\s*(-{2,}|={2,})\s*$/.test(token.raw)) {
      problems.push(
        `"${(token as Tokens.Heading).text}" became a heading because a --- or === sits right under it; put a blank line before ---`,
      );
    }
    if (token.type !== "space") {
      groups.at(-1)!.push(token);
    }
  }
  return groups.filter((group, index) => group.length > 0 || index === 0);
}

function cover(tokens: Token[], source: number, renderer: Marked, links: Links): Slide {
  const [heading, ...rest] = tokens;
  if (heading?.type !== "heading" || (heading as Tokens.Heading).depth !== 1) {
    throw new Error("the first slide is the cover and opens with a `# Title`");
  }
  const { body, notes } = splitNotes(rest);
  const [subtitle, ...meta] = body;
  const subtitleHtml =
    subtitle?.type === "paragraph"
      ? `<p class="subtitle">${renderer.parseInline((subtitle as Tokens.Paragraph).text)}</p>`
      : "";
  const remaining = subtitle?.type === "paragraph" ? meta : body;
  const title = (heading as Tokens.Heading).text;
  return {
    kind: "cover",
    title,
    section: 0,
    source,
    notes: render(renderer, notes, links),
    html: [
      `<div class="cover">`,
      `<h1>${renderer.parseInline(title)}</h1>`,
      subtitleHtml,
      remaining.length > 0 ? `<div class="cover-meta">${render(renderer, remaining, links)}</div>` : "",
      `</div>`,
    ].join(""),
  };
}

function subtitleOf(tokens: Token[]): string {
  const paragraph = tokens.find((token) => token.type === "paragraph") as Tokens.Paragraph | undefined;
  return paragraph?.text ?? "";
}

function sectionSlide(
  tokens: Token[],
  source: number,
  number: number,
  renderer: Marked,
  links: Links,
): { slide: Slide; title: string; lede: string } {
  const [heading, ...rest] = tokens;
  const title = (heading as Tokens.Heading).text;
  const { body, notes } = splitNotes(rest);
  const lede = body.find((token) => token.type === "paragraph") as Tokens.Paragraph | undefined;
  return {
    title: plainText(title),
    lede: lede?.text ?? "",
    slide: {
      kind: "section",
      title,
      section: number,
      source,
      notes: render(renderer, notes, links),
      html: [
        `<div class="section-slide">`,
        `<span class="section-number">${pad(number)}</span>`,
        `<h1>${renderer.parseInline(title)}</h1>`,
        body.length > 0 ? `<div class="lede">${render(renderer, body, links)}</div>` : "",
        `</div>`,
      ].join(""),
    },
  };
}

function content(
  tokens: Token[],
  source: number,
  section: number,
  sections: Section[],
  renderer: Marked,
  links: Links,
): Slide {
  const [heading, ...rest] = tokens;
  if (heading?.type !== "heading" || (heading as Tokens.Heading).depth !== 2) {
    throw new Error("a content slide opens with a `## Title`");
  }
  const title = (heading as Tokens.Heading).text;
  const { body, notes } = splitNotes(rest);
  const columns = splitColumns(body);
  const reference = isReference(body);
  const owner = sections.find((entry) => entry.number === section);
  const kicker = owner ? `<span>${pad(owner.number)}</span> ${escape(owner.title)}` : "";
  const inner =
    columns.length > 1
      ? `<div class="columns columns-${columns.length}">${columns
          .map((column) => `<div class="column">${render(renderer, column, links)}</div>`)
          .join("")}</div>`
      : render(renderer, body, links);
  return {
    kind: "content",
    title,
    section,
    source,
    notes: render(renderer, notes, links),
    html: [
      `<header class="slide-header">`,
      kicker ? `<p class="kicker">${kicker}</p>` : "",
      `<h2>${renderer.parseInline(title)}</h2>`,
      `</header>`,
      `<div class="slide-body${reference ? " reference" : ""}">${inner}</div>`,
    ].join(""),
  };
}

function isReference(body: Token[]): boolean {
  const shown = body.filter((token) => token.type !== "space");
  const [only] = shown;
  return shown.length === 1 && only?.type === "table" && (only as Tokens.Table).rows.length > BUDGET.tableRows;
}

function contents(sections: Section[]): Slide {
  const cards = sections
    .map(
      (entry) =>
        `<li><a href="#/${entry.index}"><span class="toc-number">${pad(entry.number)}</span><span class="toc-title">${escape(entry.title)}</span><span class="toc-count">${entry.count} slides</span></a></li>`,
    )
    .join("");
  return {
    kind: "contents",
    title: "Contents",
    section: 0,
    source: 0,
    notes: "",
    html: `<header class="slide-header"><h2>Contents</h2></header><ol class="toc">${cards}</ol>`,
  };
}

function splitNotes(tokens: Token[]): { body: Token[]; notes: Token[] } {
  const at = tokens.findIndex((token) => token.type === "paragraph" && NOTE.test((token as Tokens.Paragraph).text));
  if (at < 0) {
    return { body: tokens, notes: [] };
  }
  const first = tokens[at] as Tokens.Paragraph;
  const text = first.text.replace(NOTE, "");
  const stripped: Tokens.Paragraph = {
    ...first,
    text,
    raw: text,
    tokens: lexInline(text),
  };
  return { body: tokens.slice(0, at), notes: [stripped, ...tokens.slice(at + 1)] };
}

function splitColumns(tokens: Token[]): Token[][] {
  const columns: Token[][] = [[]];
  for (const token of tokens) {
    if (token.type === "hr" && COLUMN_BREAK.test(token.raw.trim())) {
      columns.push([]);
    } else {
      columns.at(-1)!.push(token);
    }
  }
  return columns.filter((column) => column.length > 0);
}

type Links = Tokens.Generic["links"] | Record<string, { href: string | null; title: string | null }>;
type Captioned = { captioned?: boolean };

function render(renderer: Marked, tokens: Token[], links: Links): string {
  if (tokens.length === 0) {
    return "";
  }
  return renderer.parser(Object.assign(captionSteps(tokens), { links }) as unknown as Token[]);
}

function captionSteps(tokens: Token[]): Token[] {
  const marked = [...tokens];
  marked.forEach((token, at) => {
    const info = ((token as Tokens.Code).lang ?? "").trim();
    if (token.type !== "code" || info === "chart" || info === "mermaid") {
      return;
    }
    const lines = (token as Tokens.Code).text.replace(/\n+$/, "").split("\n").length;
    const steps = parseInfo(info, lines).steps.length;
    const next = marked.slice(at + 1).findIndex((other) => other.type !== "space") + at + 1;
    const list = marked[next];
    if (steps === 0 || list?.type !== "list" || !list.raw.trimStart().startsWith("+")) {
      return;
    }
    const items = (list as Tokens.List).items.length;
    if (items !== steps) {
      throw new Error(`a \`+\` list after stepped code captions its steps: ${steps} steps, ${items} captions`);
    }
    marked[at] = { ...token, captioned: true } as Token;
    marked[next] = { ...list, captioned: true } as Token;
  });
  return marked;
}

function createRenderer(): Marked {
  let diagrams = 0;
  return new Marked({
    gfm: true,
    renderer: {
      code({ text, lang, captioned }: Tokens.Code & Captioned): string {
        const info = (lang ?? "").trim();
        if (info === "chart") {
          const spec = readChart(text);
          const json = JSON.stringify(spec).replace(/</g, "\\u003c");
          return `<figure class="chart"><canvas role="img" aria-label="${escape(chartLabel(spec))}"></canvas><script type="application/json">${json}</script></figure>`;
        }
        if (info === "mermaid") {
          diagrams += 1;
          return `<figure class="diagram-figure">${renderDiagram(text, `d${diagrams}`)}</figure>`;
        }
        const { html, steps } = highlightCode(text, info);
        const language = info.split(/[\s[]/)[0] || "text";
        const fragments = steps
          .map(
            (_, index) =>
              `<span class="fragment code-step" data-step="${index}"${captioned ? ` data-fragment-index="${index}"` : ""}></span>`,
          )
          .join("");
        const stepped = steps.length > 0 ? ` data-steps="${escape(JSON.stringify(steps))}"` : "";
        return `<div class="code-block"${stepped}><pre><code class="hljs language-${escape(language)}">${html}</code></pre>${fragments}</div>`;
      },
      list(token: Tokens.List & Captioned): string {
        if (token.captioned) {
          const captions = token.items
            .map(
              (item, index) =>
                `<li class="fragment current-visible" data-fragment-index="${index}">${this.parser.parse(item.tokens, false)}</li>`,
            )
            .join("");
          return `<ol class="captions">${captions}</ol>`;
        }
        const stepped = token.raw.trimStart().startsWith("+");
        const stats = token.items.every((item) => STAT.test(item.text.trim()));
        const tag = token.ordered ? "ol" : "ul";
        const classes = [stats ? "stats" : "", stepped ? "stepped" : ""].filter(Boolean).join(" ");
        const items = token.items
          .map((item) => {
            const body = this.parser.parse(item.tokens, Boolean(item.loose));
            return `<li${stepped ? ' class="fragment"' : ""}>${body}</li>`;
          })
          .join("");
        return `<${tag}${classes ? ` class="${classes}"` : ""}>${items}</${tag}>`;
      },
      blockquote({ tokens }: Tokens.Blockquote): string {
        return `<blockquote class="callout">${this.parser.parse(tokens)}</blockquote>`;
      },
      link({ href, title, tokens }: Tokens.Link): string {
        const text = this.parser.parseInline(tokens);
        const external = /^https?:/.test(href);
        const titled = title ? ` title="${escape(title)}"` : "";
        const target = external ? ' target="_blank" rel="noopener"' : "";
        return `<a href="${escape(href)}"${titled}${target}>${text}</a>`;
      },
    },
  }).use(mathExtension());
}

function chartLabel(spec: ReturnType<typeof readChart>): string {
  const series = spec.data.datasets.map((dataset) => dataset.label).filter(Boolean);
  return `${spec.type} chart${series.length > 0 ? ` of ${series.join(", ")}` : ""}`;
}

function plainText(markdown: string): string {
  const collect = (tokens: Token[]): string =>
    tokens
      .map((token) =>
        "tokens" in token && token.tokens ? collect(token.tokens) : "text" in token ? String(token.text) : "",
      )
      .join("");
  return collect(lexInline(markdown));
}

function lexInline(markdown: string): Token[] {
  const reader = new Marked(mathExtension());
  return reader.Lexer.lexInline(markdown, reader.defaults);
}

function pad(number: number): string {
  return String(number).padStart(2, "0");
}

function escape(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

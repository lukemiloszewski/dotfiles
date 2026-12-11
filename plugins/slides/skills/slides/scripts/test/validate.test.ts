import { describe, expect, test } from "bun:test";
import { buildDeck } from "../deck.ts";
import { renderPage } from "../page.ts";
import { formatProblems, validateHtml } from "../validate.ts";

const DECK = `# Deck

---

# Part

---

## Slide

\`\`\`chart
{"type": "bar", "data": {"labels": ["a"], "datasets": [{"label": "n", "data": [1]}]}}
\`\`\`

---

## Diagram

\`\`\`mermaid
stateDiagram-v2
  [*] --> a
  a --> [*]
\`\`\`
`;

const page = (markdown: string = DECK) => renderPage(buildDeck(markdown));
const messages = (html: string) => validateHtml(html).map((problem) => problem.message);

describe("validateHtml", () => {
  test("passes a built deck with pinned assets", () => {
    expect(formatProblems(validateHtml(page()))).toBe("");
  });

  test("passes an inlined deck", () => {
    expect(formatProblems(validateHtml(renderPage(buildDeck(DECK), "inline")))).toBe("");
  });

  test("reports a closing tag that does not match the open one", () => {
    const broken = page().replace("<h2>Slide</h2>", "<h2>Slide</h3>");

    expect(messages(broken).some((message) => message.startsWith("HTML </h3> at line"))).toBe(true);
  });

  test("reports an asset without its integrity hash", () => {
    const broken = page().replace(/ integrity="[^"]+"/, "");

    expect(messages(broken).some((message) => message.endsWith("has no integrity hash"))).toBe(true);
  });

  test("reports a contents link past the last slide", () => {
    const broken = page().replace('href="#/2"', 'href="#/40"');

    expect(validateHtml(broken)).toContainEqual({
      slide: 1,
      message: "link #/40 points past the last slide (#/4)",
    });
  });

  test("reports markdown the build left unrendered", () => {
    const broken = page().replace("<h2>Slide</h2>", "<h2>Slide</h2><p>a **bold** claim</p>");

    expect(messages(broken)).toContain('markdown was left unrendered: "**"');
  });

  test("reports a chart whose JSON was edited into nonsense", () => {
    const broken = page().replace('"data":[1]', '"data":[1,2]');

    expect(messages(broken)).toContain("dataset 1 has 2 values for 1 labels");
  });

  test("reports a slide over its word, list and code budgets", () => {
    const words = Array.from({ length: 80 }, (_, index) => `word${index}`).join(" ");
    const items = Array.from({ length: 8 }, (_, index) => `- item ${index}`).join("\n");
    const code = Array.from({ length: 20 }, (_, index) => `line ${index}`).join("\n");
    const crowded = DECK.replace("## Slide\n", `## Slide\n\n${words}\n\n${items}\n\n\`\`\`text\n${code}\n\`\`\`\n`);
    const found = messages(page(crowded));

    expect(found.some((message) => message.includes("words of prose"))).toBe(true);
    expect(found).toContain("a list of 8 items; keep it to 6");
    expect(found).toContain("a code block of 20 lines; show at most 16");
  });

  test("lets a reference slide hold 16 table rows and no more", () => {
    const table = (rows: number) =>
      ["| a | b |", "|---|---|", ...Array.from({ length: rows }, (_, index) => `| ${index} | x |`)].join("\n");
    const slide = (body: string) => messages(page(`${DECK}\n---\n\n## Reference\n\n${body}\n`));
    const reference = (rows: number) => slide(table(rows));
    const mixed = slide(`${table(9)}\n\nwords`);

    expect(reference(16)).toEqual([]);
    expect(reference(17)).toContain("a table of 17 rows; keep it to 16");
    expect(mixed).toContain("a table of 9 rows; keep it to 7");
  });

  test("holds each step caption to its own budget, apart from the slide's prose", () => {
    const long = Array.from({ length: 40 }, (_, index) => `word${index}`).join(" ");
    const captioned = DECK.replace("## Slide\n", `## Slide\n\n\`\`\`py [1|2]\na = 1\nb = 2\n\`\`\`\n\n+ short\n+ ${long}\n`);
    const found = messages(page(captioned));

    expect(found).toContain("caption 2 has 40 words; keep each under 30");
    expect(found.some((message) => message.includes("words of prose"))).toBe(false);
  });

  test("counts a formula as one word of prose and display math as none", () => {
    const words = Array.from({ length: 60 }, (_, index) => `word${index}`).join(" ");
    const formula = "\\sum_{i=1}^{n} \\alpha_i \\beta_i \\gamma_i \\delta_i \\epsilon_i \\zeta_i \\eta_i \\theta_i";
    const dense = DECK.replace("## Slide\n", () => `## Slide\n\n${words} $${formula}$\n\n$$\n${formula}\n$$\n`);

    expect(messages(page(dense)).some((message) => message.includes("words of prose"))).toBe(false);
  });

  test("lets a diagram label say undefined", () => {
    const labelled = DECK.replace("a --> [*]", "a --> b : undefined\n  b --> [*]");

    expect(validateHtml(page(labelled))).toEqual([]);
  });

  test("allows one captioned code block per slide", () => {
    const block = "```py [1|2]\na = 1\nb = 2\n```\n\n+ one\n+ two\n";
    const twice = DECK.replace("## Slide\n", `## Slide\n\n${block}\n***\n\n${block}\n`);

    expect(messages(page(twice))).toContain("one captioned code block per slide; their steps would share one sequence");
  });

  test("reports a diagram with broken geometry", () => {
    const broken = page().replace(/viewBox="0 0 [\d.]+ /, 'viewBox="0 0 NaN ');

    expect(messages(broken).some((message) => message.startsWith("a diagram has a bad viewBox"))).toBe(true);
  });
});

describe("validateHtml links", () => {
  const linked = (href: string) => page(DECK.replace("# Deck\n", `# Deck\n\n[open](${href})\n`));

  test("lets a deck link to its own page before the page exists", () => {
    const found = validateHtml(linked("index.html"), { baseDir: "/nowhere", page: "index.html" });

    expect(formatProblems(found)).toBe("");
  });

  test("reports a malformed escape instead of crashing", () => {
    const found = validateHtml(linked("notes%zz.md"), { baseDir: "/nowhere", page: "index.html" });

    expect(formatProblems(found)).toMatch(/has a malformed escape/);
  });

  test("reports a link to a file that does not exist", () => {
    const found = validateHtml(linked("missing.md"), { baseDir: "/nowhere", page: "index.html" });

    expect(formatProblems(found)).toBe("#/0: link missing.md names a file that does not exist");
  });
});

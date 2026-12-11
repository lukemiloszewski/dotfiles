import { describe, expect, test } from "bun:test";
import { buildDeck, DeckError } from "../deck.ts";

const DECK = `# The deck

A subtitle

---

# First part

Why it matters

---

## A slide

+ one
+ two

Note: say this out loud

---

## Two columns

left

***

right

---

# Second part

---

## Last
`;

describe("buildDeck", () => {
  test("puts the contents second and links each section to its slide", () => {
    const deck = buildDeck(DECK);

    expect(deck.slides.map((slide) => slide.kind)).toEqual([
      "cover",
      "contents",
      "section",
      "content",
      "content",
      "section",
      "content",
    ]);
    expect(deck.sections.map(({ title, index, count }) => ({ title, index, count }))).toEqual([
      { title: "First part", index: 2, count: 3 },
      { title: "Second part", index: 5, count: 2 },
    ]);
    expect(deck.slides[1]!.html).toContain('href="#/2"');
    expect(deck.slides[1]!.html).toContain('href="#/5"');
  });

  test("reads the cover's title and subtitle", () => {
    const deck = buildDeck(DECK);

    expect(deck.title).toBe("The deck");
    expect(deck.subtitle).toBe("A subtitle");
  });

  test("steps a + list one item at a time and leaves a - list whole", () => {
    const stepped = buildDeck(DECK).slides[3]!.html;
    const whole = buildDeck(DECK.replace("+ one\n+ two", "- one\n- two")).slides[3]!.html;

    expect(stepped).toContain('<ul class="stepped"><li class="fragment">');
    expect(whole).toContain("<ul><li>");
  });

  test("moves everything after Note: into the speaker notes", () => {
    const slide = buildDeck(DECK).slides[3]!;

    expect(slide.notes).toContain("say this out loud");
    expect(slide.notes).not.toContain("Note:");
    expect(slide.html).not.toContain("say this");
  });

  test("splits a slide into columns at ***", () => {
    const html = buildDeck(DECK).slides[4]!.html;

    expect(html).toContain('<div class="columns columns-2"><div class="column"><p>left</p>');
    expect(html).toContain('<div class="column"><p>right</p>');
  });

  test("marks a slide that is one long table and nothing else as a reference", () => {
    const table = (rows: number) =>
      ["| a | b |", "|---|---|", ...Array.from({ length: rows }, (_, index) => `| ${index} | x |`)].join("\n");
    const slide = (body: string) => buildDeck(DECK.replace("+ one\n+ two", body)).slides[3]!.html;

    expect(slide(table(8))).toContain('<div class="slide-body reference">');
    expect(slide(table(7))).toContain('<div class="slide-body">');
    expect(slide(`${table(8)}\n\nwords`)).toContain('<div class="slide-body">');
  });

  test("names the section in each content slide's kicker", () => {
    expect(buildDeck(DECK).slides[6]!.html).toContain('<p class="kicker"><span>02</span> Second part</p>');
  });

  test("turns a list of bold leads into stat tiles", () => {
    const deck = buildDeck(DECK.replace("+ one\n+ two", "- **6** bugs\n- **20** checks"));

    expect(deck.slides[3]!.html).toContain('<ul class="stats">');
  });

  test("keeps a list of bold words a list", () => {
    const deck = buildDeck(DECK.replace("+ one\n+ two", "- **Init**: where it starts\n- **Next**: every step"));

    expect(deck.slides[3]!.html).toContain("<ul><li>");
  });

  test("captions each code step with the + list after it, showing one caption per step", () => {
    const captioned = DECK.replace("+ one\n+ two", "```py [1|2]\na = 1\nb = 2\n```\n\n+ sets a\n+ sets b");
    const html = buildDeck(captioned).slides[3]!.html;

    expect(html).toContain('<span class="fragment code-step" data-step="1" data-fragment-index="1"></span>');
    expect(html).toContain(
      '<ol class="captions"><li class="fragment current-visible" data-fragment-index="0">sets a</li>',
    );
    expect(html).not.toContain('class="stepped"');
  });

  test("refuses captions that do not match the code's steps", () => {
    const broken = DECK.replace("+ one\n+ two", "```py [1|2]\na = 1\nb = 2\n```\n\n+ sets a");

    expect(() => buildDeck(broken)).toThrow(/markdown slide 3: .*2 steps, 1 captions/);
  });

  test("lists a formatted section title as plain text", () => {
    const deck = buildDeck(DECK.replace("# First part", "# **First** `part`"));

    expect(deck.sections[0]!.title).toBe("First part");
    expect(deck.slides[1]!.html).toContain('<span class="toc-title">First part</span>');
    expect(deck.slides[2]!.html).toContain("<h1><strong>First</strong> <code>part</code></h1>");
  });

  test("lays the contents out as one list", () => {
    expect(buildDeck(DECK).slides[1]!.html).toContain('<ol class="toc"><li>');
  });

  test("refuses a --- that turned the line above it into a heading", () => {
    const broken = DECK.replace("Why it matters\n\n---", "Why it matters\n---");

    expect(() => buildDeck(broken)).toThrow(DeckError);
    expect(() => buildDeck(broken)).toThrow(/put a blank line before ---/);
  });

  test("refuses a content slide without a ## title and names the slide", () => {
    const broken = DECK.replace("## Last", "just text");

    expect(() => buildDeck(broken)).toThrow(/markdown slide 6: a content slide opens with a `## Title`/);
  });

  test("refuses a deck with no sections", () => {
    expect(() => buildDeck("# Only a cover\n\n---\n\n## One slide\n")).toThrow(/no sections/);
  });

  test("renders $inline$ and $$display$$ math", () => {
    const deck = buildDeck(DECK.replace("+ one\n+ two", () => "The mean $\\bar{x}$ of\n\n$$\n\\bar{x} = \\frac{1}{n}\\sum_i x_i\n$$"));
    const html = deck.slides[3]!.html;

    expect(html).toContain('<span class="math math-inline">');
    expect(html).toContain('<div class="math math-display">');
    expect(html).not.toContain("$");
  });

  test("leaves prices and escaped dollars as text", () => {
    const deck = buildDeck(DECK.replace("+ one\n+ two", () => "from $5 to $10, and \\$x\\$"));
    const html = deck.slides[3]!.html;

    expect(html).toContain("from $5 to $10, and $x$");
    expect(html).not.toContain("<math");
  });

  test("reports math that does not parse against its slide", () => {
    const broken = DECK.replace("## Last", () => "## Last\n\n$$\n\\frac{1}{\n$$");

    expect(() => buildDeck(broken)).toThrow(/markdown slide 6: math does not parse/);
  });

  test("reports a bad chart against its slide", () => {
    const broken = DECK.replace("## Last", '## Last\n\n```chart\n{"type": "bar"}\n```');

    expect(() => buildDeck(broken)).toThrow(/markdown slide 6: chart data needs at least one dataset/);
  });
});

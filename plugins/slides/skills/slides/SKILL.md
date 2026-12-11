---
name: slides
description: Write a slide deck as markdown and build it into a reveal.js page with charts, diagrams, math, stepped code and a contents slide, then validate the HTML. Use when asked for slides, a deck, a presentation, a walkthrough or a visual explainer of a topic or of code changes (a PR, a stack, a new subsystem); when a README should carry a visual explanation; or when touching docs/slides.
---

# Slides

A deck is one markdown file, `docs/slides/<topic>/README.md`. GitHub renders it as a document; the
build turns it into `index.html` beside it. Commit both; `make slides-check` fails on a stale page.

Nobody narrates a deck. People open it from a link and read it alone, so every slide must explain
itself.

## Workflow

1. **Write the titles first.** One line per slide, each a full claim. Read them top to bottom: if
   they do not tell the whole story on their own, the deck will not either.
2. **Fill each slide** with the one piece of evidence that proves its title.
3. **Build**: `bun ${CLAUDE_PLUGIN_ROOT}/skills/slides/scripts/slides.ts build docs/slides/<topic>/README.md`.
   The build refuses a broken or overloaded slide and names it.
4. **Look at every slide** (see [Look at it](#look-at-it)). The validator cannot see layout.

## Shape

About a dozen content slides in three sections, each opened by a section slide:

1. **The problem**: a small concrete case, what it costs, what we want instead.
2. **The idea**: the parts and how they fit, then one worked example, told in words before code.
3. **Our use**: where it lives, a real case end to end, and what the reader does next.

The cover names the topic and makes a one-line promise. No PR numbers, branches or dates. End on
the reader's next step, never on a slogan.

## Principles

**One slide, one claim**

- The title states the finding ("Retries double the load"), never the topic ("Retries").
- Why before how: what the old way costs, then what the new way buys.
- Describe a problem before showing the code that solves it.
- Detail a reader can skip goes in `Note:`; anything needed to follow the slide stays on it.

**Show the evidence**

- Answer "compared to what?": a number beside its baseline, before beside after, ours beside the
  alternative.
- Show the mechanism, not only the outcome: why the number moved.
- Real data only. Run the thing and quote its output, and say where each number came from.
- A few numbers are a stat row or a table; a chart earns its place with a shape to see.
- Carry one small example through the whole deck, so each new idea lands on something familiar.

**Every mark carries information**

- If removing an element loses nothing, remove it: no decorative icons, borders or emphasis.
- Colour encodes meaning (bad, good, focus); everything else stays neutral.
- Primary content dominates; supporting content recedes (`:::muted`, lighter text).
- Label the thing itself: a word on the line or node beats a legend or a key.
- Put the words beside the picture they explain, not on another slide.
- Compare like with like: same scale, same layout, same order, side by side.
- A bar's length is its value, so bars start at zero. Show change around a level with a line.

**Pick the form by what it shows**

| To show | Use |
|---|---|
| a process, structure or states | a diagram |
| a trend, distribution or comparison | a chart |
| a few headline numbers | a stat row |
| who did what, in order | a numbered table, one column per actor |
| how code works | an excerpt of at most 16 lines, stepped with captions |
| a precise relationship | a formula, with its symbols named in words |
| a setting or config | words, unless its shape is the point |

**Movement must explain.** Step code when its lines need explaining in order; otherwise show lists
and diagrams whole.

## Markdown

| Write | Get |
|---|---|
| a blank line, `---`, a blank line | the next slide |
| first slide: `# Title`, then a paragraph | the cover and its subtitle |
| `# Heading` opening a slide | a section slide, listed on the generated contents slide |
| `## Heading` opening a slide | a content slide; every other slide opens this way |
| `***` inside a slide | a column break (two or three columns) |
| a slide that is one table of 8 or more rows and nothing else | a reference: smaller type, up to 16 rows |
| `+ item` list | items appear one at a time |
| `- **42** label` (every item a bold number) | a stat row |
| `> text` | a callout |
| `$x^2$` / `$$` on its own lines around TeX | inline / display math |
| `Note:` paragraph | it and everything after it become speaker notes |
| ```` ```py [1-3\|5] ```` | code that lights lines 1-3, then 5 |
| a `+ item` list right after stepped code | one caption per step, shown with it |
| ```` ```chart ```` | a Chart.js chart from JSON |
| ```` ```mermaid ```` | a diagram rendered at build time |

Never write a contents slide; it is generated after the cover with each section's link and size.

**Math** is TeX rendered at build time to MathML, so the page loads no math library and GitHub shows
the same formulas in the README. A `$` before a digit stays a price; write `\$` for a literal one.
TeX that does not parse fails the build.

**Charts** take a Chart.js config without functions: `type`, `data.labels`, `data.datasets`, optional
`options`. The theme supplies colours, fonts and grid; set a colour only when it means something. A
log axis (`"type": "logarithmic"`, `"min": 1`) gets ticks at powers of ten.

**Diagrams** are mermaid (flowchart, state, sequence, class, ER), rendered to inline SVG in the
theme's colours. Mark nodes with `:::accent`, `:::warm` (bad), `:::cool` (good), `:::muted` or
`:::ink`; highlight edges with `linkStyle 0,3 stroke:#f47230,stroke-width:4px`. Keep to about eight
nodes; `TB` beside text, `LR` across a full slide.

**Code** is an excerpt of real code with no comments. An unknown language fails the build; the list
is in `scripts/code.ts`.

## Navigating a deck

| Key | Does |
|---|---|
| → / Space | next step, then next slide |
| ↓ / ↑ | next / previous slide, from its first step, for skimming |
| T | the contents slide |
| G | jump to a slide by number |
| O | overview of every slide |
| S | speaker view with notes |
| ? | every shortcut |

The footer names the current section and links back to the contents.

## What the build refuses

The build parses its own output and writes nothing if a slide breaks a rule:

- **Budget** per content slide: 70 words of prose, 6 list items, 16 code lines, 7 table rows
  (16 on a reference slide),
  one chart, one stepped code block, 30 words per step caption. A formula counts as one word.
- **Charts**: unknown type, values that do not match the labels, an unlabelled series beside
  another, more than 8 series, a second value axis, bars that do not start at zero.
- **Structure**: a slide without its one title, markdown left unrendered, bad TeX or mermaid,
  step captions that do not match the steps.
- **Page**: invalid HTML, a link or image that does not exist, a library without https and an
  SRI hash from the locked package.

A problem names the slide as the browser hash does (`#/12: ...`), or the markdown slide counted
from 1.

## Commands

```bash
make slides
make slides-check
make slides-test
bun ${CLAUDE_PLUGIN_ROOT}/skills/slides/scripts/slides.ts build docs/slides/<topic>/README.md --inline --out /tmp/deck.html
```

`make slides` builds every deck; `make slides-check` (run in CI) fails on a problem or a stale page;
`make slides-test` runs the tool's tests. `--inline` puts the libraries in the page for offline
use; never commit an inline page.

## Look at it

Open `index.html` and step through every slide and fragment. Where no browser runs, screenshot an
inline build in a container:

```bash
podman run --rm -v "$PWD/shots":/work:Z --entrypoint chromium-browser \
  ninetyone.jfrog.io/docker-hub/zenika/alpine-chrome:latest --headless --no-sandbox \
  --window-size=1280,720 --virtual-time-budget=4000 \
  --screenshot=/work/s7.png "file:///work/deck.html#/7/0/2"
```

`#/7/0/2` is slide 7 with its first three fragments shown; `shots/` must be writable by the
container user. Look for overflow, clipped labels, and anything that draws the eye but says
nothing.

To point at a deck from another README, link its folder; never paste the deck.

## Files

- `scripts/slides.ts`: the CLI; `scripts/deck.ts`: markdown to slides; `scripts/page.ts`: the page.
- `scripts/chart.ts`, `scripts/diagram.ts`, `scripts/code.ts`, `scripts/math.ts`: the block types.
- `scripts/validate.ts`: the checks; `scripts/assets/`: the theme and browser runtime.

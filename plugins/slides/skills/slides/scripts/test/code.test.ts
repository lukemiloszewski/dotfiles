import { describe, expect, test } from "bun:test";
import { highlightCode, parseInfo, parseSteps, splitLines } from "../code.ts";

describe("parseInfo", () => {
  test("reads the language, an alias and its line steps", () => {
    expect(parseInfo("py [1-3|5,7]")).toEqual({ language: "python", steps: [[1, 2, 3], [5, 7]] });
    expect(parseInfo("")).toEqual({ language: "text", steps: [] });
  });

  test("refuses a language it cannot highlight", () => {
    expect(() => parseInfo("cobol")).toThrow(/unknown code language "cobol"/);
  });
});

describe("parseSteps", () => {
  test("refuses a backwards range", () => {
    expect(() => parseSteps("5-2")).toThrow(/runs backwards/);
  });
});

describe("splitLines", () => {
  test("closes and reopens a span that crosses a newline", () => {
    expect(splitLines('<span class="c">a\nb</span>c')).toEqual([
      '<span class="c">a</span>',
      '<span class="c">b</span>c',
    ]);
  });
});

describe("highlightCode", () => {
  test("wraps each line and keeps the steps", () => {
    const { html, lines, steps } = highlightCode("x = 1\ny = 2\n", "python [2]");

    expect(lines).toBe(2);
    expect(steps).toEqual([[2]]);
    expect(html.match(/<span class="line"/g)).toHaveLength(2);
    expect(html).not.toContain("\n");
    expect(html).toContain('<span class="line" data-line="2">');
  });

  test("highlights TLA+ keywords and operators", () => {
    const { html } = highlightCode("Next == /\\ x' = x + 1\n  /\\ UNCHANGED y", "tla");

    expect(html).toContain('<span class="hljs-keyword">UNCHANGED</span>');
    expect(html).toContain('<span class="hljs-title function_">Next</span>');
    expect(html).toContain('<span class="hljs-operator">/\\</span>');
  });

  test("refuses a step past the last line", () => {
    expect(() => highlightCode("a\nb", "text [3]")).toThrow(/outside the block's 2 lines/);
  });

  test("refuses a huge range before expanding it", () => {
    expect(() => highlightCode("a\nb", "text [1-100000000]")).toThrow(/outside the block's 2 lines/);
  });
});

import { describe, expect, test } from "bun:test";
import { renderDiagram } from "../diagram.ts";

describe("renderDiagram", () => {
  test("renders a state diagram to an SVG carrying the theme classes", () => {
    const svg = renderDiagram(
      `stateDiagram-v2
        direction LR
        [*] --> ready
        ready --> claimed : claim
        claimed --> done:::cool : complete
        done --> [*]`,
      "d1",
    );

    expect(svg).toStartWith('<svg xmlns="http://www.w3.org/2000/svg" class="pele pele-state"');
    expect(svg).toContain("claim");
    expect(svg).toMatch(/class="pele-node[^"]* cool"/);
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
  });

  test("renders a flowchart with shapes and classes", () => {
    const svg = renderDiagram(
      `flowchart LR
        code[State type]:::accent -->|checked by| model([TLA+ model]):::warm`,
      "d2",
    );

    expect(svg).toContain('class="pele pele-flowchart"');
    expect(svg).toMatch(/pele-shape-stadium warm/);
  });

  test("prefixes ids so two diagrams on one page do not clash", () => {
    const first = renderDiagram("stateDiagram-v2\n  [*] --> a", "d1");
    const second = renderDiagram("stateDiagram-v2\n  [*] --> a", "d2");
    const ids = (svg: string) => [...svg.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);

    expect(ids(first).filter((id) => ids(second).includes(id))).toEqual([]);
  });

  test("reports a syntax error with its line", () => {
    expect(() => renderDiagram("flowchart LR\n  a -->", "d1")).toThrow(/mermaid diagram: Parse error on line 2/);
  });

  test("reports text that is no diagram", () => {
    expect(() => renderDiagram("nonsense", "d1")).toThrow(/mermaid diagram: No diagram type detected/);
  });
});

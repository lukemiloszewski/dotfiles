import { describe, expect, test } from "bun:test";
import { renderMath } from "../math.ts";

describe("renderMath", () => {
  test("renders TeX as MathML that needs no script or font", () => {
    const html = renderMath("x_i^2", false);

    expect(html).toContain("<math");
    expect(html).toContain("<msubsup>");
    expect(html).not.toContain("<script");
  });

  test("marks display math as a block", () => {
    expect(renderMath("\\sum_i x_i", true)).toContain('class="math math-display"');
    expect(renderMath("x", false)).toContain('class="math math-inline"');
  });

  test("refuses TeX that does not parse", () => {
    expect(() => renderMath("\\frac{1}{", false)).toThrow(/math does not parse/);
  });
});

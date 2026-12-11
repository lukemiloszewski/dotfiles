import { PeleError, render } from "pele";

export const FONT_SIZE = 20;

/** Render a mermaid diagram to themeable SVG at build time, prefixing its ids so diagrams can share a page. */
export function renderDiagram(source: string, prefix: string): string {
  try {
    return render(source, { idPrefix: prefix, fontSize: FONT_SIZE }).svg;
  } catch (error) {
    if (error instanceof PeleError) {
      throw new Error(`mermaid diagram: ${error.message}`);
    }
    throw error;
  }
}

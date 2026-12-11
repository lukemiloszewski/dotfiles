import katex from "katex";
import type { MarkedExtension, Tokens } from "marked";

type MathToken = Tokens.Generic & { tex: string };

const DISPLAY = /^\$\$([\s\S]+?)\$\$[ \t]*(?:\n+|$)/;
const INLINE = /^\$(?![\s$])((?:\\.|[^\\$\n])+?)(?<!\s)\$(?!\d)/;

/** TeX as MathML, so the page needs no math script or font; TeX that does not parse fails the build. */
export function renderMath(tex: string, display: boolean): string {
  try {
    const html = katex.renderToString(tex.trim(), { output: "mathml", displayMode: display, throwOnError: true });
    return display ? `<div class="math math-display">${html}</div>` : `<span class="math math-inline">${html}</span>`;
  } catch (error) {
    throw new Error(`math does not parse: ${(error as Error).message}`);
  }
}

/** `$inline$` and `$$display$$` math, read as GitHub reads it so the README shows the same formulas. */
export function mathExtension(): MarkedExtension {
  return {
    extensions: [
      {
        name: "mathDisplay",
        level: "block",
        start: (source: string) => source.match(/^\$\$/m)?.index,
        tokenizer(source: string): MathToken | undefined {
          const match = DISPLAY.exec(source);
          return match ? { type: "mathDisplay", raw: match[0], text: match[1]!, tex: match[1]! } : undefined;
        },
        renderer: (token: Tokens.Generic) => renderMath((token as MathToken).tex, true),
      },
      {
        name: "mathInline",
        level: "inline",
        start: (source: string) => unescapedDollar(source),
        tokenizer(source: string): MathToken | undefined {
          const match = INLINE.exec(source);
          return match ? { type: "mathInline", raw: match[0], text: match[1]!, tex: match[1]! } : undefined;
        },
        renderer: (token: Tokens.Generic) => renderMath((token as MathToken).tex, false),
      },
    ],
  };
}

function unescapedDollar(source: string): number | undefined {
  const at = source.search(/(?<!\\)\$/);
  return at < 0 ? undefined : at;
}

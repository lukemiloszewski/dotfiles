import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import diff from "highlight.js/lib/languages/diff";
import ini from "highlight.js/lib/languages/ini";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import makefile from "highlight.js/lib/languages/makefile";
import plaintext from "highlight.js/lib/languages/plaintext";
import python from "highlight.js/lib/languages/python";
import shell from "highlight.js/lib/languages/shell";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import type { HLJSApi, Language } from "highlight.js";

export type Highlighted = { html: string; lines: number; steps: number[][] };

export const LANGUAGES: Readonly<Record<string, (api: HLJSApi) => Language>> = {
  bash,
  cfg: tlcConfig,
  diff,
  ini,
  javascript,
  json,
  makefile,
  python,
  shell,
  sql,
  text: plaintext,
  tla,
  typescript,
  xml,
  yaml,
};

export const ALIASES: Readonly<Record<string, string>> = {
  js: "javascript",
  ts: "typescript",
  py: "python",
  sh: "bash",
  yml: "yaml",
  html: "xml",
  toml: "ini",
  plaintext: "text",
  "": "text",
};

/** Highlight a fenced block whose info string is a language and optional steps, as in `py [1-2|4]`. */
export function highlightCode(source: string, info: string): Highlighted {
  const text = source.replace(/\n+$/, "");
  const lines = text.split("\n").length;
  const { language, steps } = parseInfo(info, lines);
  const marked = hljs.highlight(text, { language, ignoreIllegals: true }).value;
  const html = splitLines(marked)
    .map((line, index) => `<span class="line" data-line="${index + 1}">${line || " "}</span>`)
    .join("");
  return { html, lines, steps };
}

/** The language and line steps an info string names; an unknown language or a step past `limit` throws. */
export function parseInfo(info: string, limit: number = Number.POSITIVE_INFINITY): { language: string; steps: number[][] } {
  const match = /^\s*([\w+-]*)\s*(?:\[([^\]]*)\])?\s*$/.exec(info);
  if (!match) {
    throw new Error(`cannot read the code info string "${info}"`);
  }
  const named = (match[1] ?? "").toLowerCase();
  const language = ALIASES[named] ?? named;
  if (!(language in LANGUAGES)) {
    throw new Error(
      `unknown code language "${named}"; use one of ${Object.keys(LANGUAGES).join(", ")}`,
    );
  }
  return { language, steps: match[2] ? parseSteps(match[2], limit) : [] };
}

/** Line groups from `1-3|5,7`: each `|` is one step, each `,` or range adds lines to it; no step may pass `limit`. */
export function parseSteps(spec: string, limit: number = Number.POSITIVE_INFINITY): number[][] {
  return spec.split("|").map((step) =>
    step.split(",").flatMap((part) => {
      const range = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part);
      if (!range) {
        throw new Error(`cannot read the line step "${part}"`);
      }
      const start = Number(range[1]);
      const end = Number(range[2] ?? range[1]);
      if (end < start) {
        throw new Error(`the line step "${part}" runs backwards`);
      }
      if (start < 1 || end > limit) {
        throw new Error(`the line step "${part}" is outside the block's ${limit} lines`);
      }
      return Array.from({ length: end - start + 1 }, (_, offset) => start + offset);
    }),
  );
}

/** Highlighted HTML cut at newlines, closing and reopening any span left open across a line. */
export function splitLines(html: string): string[] {
  const open: string[] = [];
  return html.split("\n").map((line) => {
    const prefix = open.join("");
    for (const tag of line.match(/<span[^>]*>|<\/span>/g) ?? []) {
      if (tag === "</span>") {
        open.pop();
      } else {
        open.push(tag);
      }
    }
    return prefix + line + "</span>".repeat(open.length);
  });
}

function tla(api: HLJSApi): Language {
  return {
    name: "TLA+",
    keywords: {
      keyword:
        "MODULE EXTENDS CONSTANT CONSTANTS VARIABLE VARIABLES ASSUME THEOREM LOCAL INSTANCE WITH " +
        "LET IN IF THEN ELSE CASE OTHER CHOOSE EXCEPT UNCHANGED ENABLED DOMAIN SUBSET UNION",
      literal: "TRUE FALSE BOOLEAN",
      built_in: "Nat Int Seq Len Append Head Tail Cardinality",
    },
    contains: [
      api.COMMENT(/\\\*/, /$/),
      api.COMMENT(/\(\*/, /\*\)/),
      api.QUOTE_STRING_MODE,
      api.C_NUMBER_MODE,
      { scope: "meta", begin: /-{4,}|={4,}/ },
      { scope: "operator", begin: /\/\\|\\\/|=>|<=>|~|\[\]|<>|'|\\in|\\notin|\\E|\\A|#|==/ },
      { scope: "title.function", begin: /^[A-Z][A-Za-z0-9_]*(?=(\([^)]*\))?\s*==)/ },
    ],
  };
}

function tlcConfig(api: HLJSApi): Language {
  return {
    name: "TLC config",
    keywords: {
      keyword:
        "SPECIFICATION INIT NEXT CONSTANT CONSTANTS INVARIANT INVARIANTS PROPERTY PROPERTIES " +
        "CHECK_DEADLOCK SYMMETRY VIEW CONSTRAINT CONSTRAINTS ACTION_CONSTRAINT ALIAS POSTCONDITION",
      literal: "TRUE FALSE",
    },
    contains: [
      api.COMMENT(/\\\*/, /$/),
      api.C_NUMBER_MODE,
      { scope: "operator", begin: /<-|=/ },
    ],
  };
}

for (const [name, language] of Object.entries(LANGUAGES)) {
  hljs.registerLanguage(name, language);
}

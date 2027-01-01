/*
 * OpenGeo — Open dynamic geometry application
 * Copyright (C) 2026 Jan Willemson
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

/**
 * LaTeX-style Greek names: `\alpha` → α and friends, so labels and angle
 * expressions can be typed the way they are written in geometry. Only
 * `\name` tokens are converted (matched case-insensitively); anything
 * else passes through untouched.
 */
const LATEX_GREEK: Record<string, string> = {
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  iota: 'ι',
  kappa: 'κ',
  lambda: 'λ',
  mu: 'μ',
  nu: 'ν',
  xi: 'ξ',
  pi: 'π',
  rho: 'ρ',
  sigma: 'σ',
  tau: 'τ',
  upsilon: 'υ',
  phi: 'φ',
  chi: 'χ',
  psi: 'ψ',
  omega: 'ω',
};

/**
 * Replace every LaTeX-style Greek name in `text` with its letter:
 * `2 * \alpha + 10` → `2 * α + 10`, `\theta` → `θ`. Unknown names and all
 * other text pass through unchanged (the kernel reports them if invalid).
 * Used by the slider's name field.
 */
export function resolveLatexGreeks(text: string): string {
  return text.replace(/\\([a-zA-Z]+)/g, (match, name: string) => {
    const greek = LATEX_GREEK[name.toLowerCase()];
    return greek ?? match;
  });
}

/**
 * LaTeX sugar → kernel expression, for the formula boxes and
 * the rotate and homothety tools: the friendly
 * subset `\frac{|AB|}{|CD|}`, `\sqrt{2}`, `x^{2}`, `\cdot`, `\times`,
 * `\div` and `\left`/`\right` expands to the expression language the
 * kernel parses (Greek names resolve first: `\alpha` → α). Anything else
 * fails loudly — the kernel remains the single expression authority, and
 * the box stores the expanded expression.
 */
export function latexToExpression(input: string): string {
  // `\pi` is the LaTeX constant — mathjs spells it `pi` (it does not know
  // the unicode π). Resolve it before the Greek-name pass turns it into π.
  const pre = input.replace(/\\pi\b/gi, 'pi');
  return stripPowerBraces(expandLatexCommands(resolveLatexGreeks(pre)));
}

/** `\commands the formula box understands (after Greek resolution). */
const LATEX_COMMAND_ALIASES: Record<string, string> = {
  cdot: '*',
  times: '*',
  div: '/',
  left: '',
  right: '',
};

/** Expand `\frac{a}{b}` → `a/b`, `\sqrt{a}` → `sqrt(a)` and the aliases. */
function expandLatexCommands(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch !== '\\') {
      out += ch;
      i++;
      continue;
    }
    const match = /^\\([a-zA-Z]+)\s*/.exec(text.slice(i));
    if (!match) {
      // A lone backslash: pass it through — the kernel reports it.
      out += ch;
      i++;
      continue;
    }
    const name = match[1].toLowerCase();
    const after = i + match[0].length;
    if (name === 'frac' || name === 'sqrt') {
      const first = readGroup(text, after);
      if (!first) throw new Error(`\\${name} expects a {group}`);
      const inner = expandLatexCommands(first.content);
      if (inner.trim().length === 0) throw new Error(`\\${name} expects a non-empty {group}`);
      if (name === 'sqrt') {
        out += `sqrt(${inner})`;
        i = first.end;
        continue;
      }
      const second = readGroup(text, first.end);
      if (!second) throw new Error('\\frac expects two {groups}');
      const denominator = expandLatexCommands(second.content);
      if (denominator.trim().length === 0) {
        throw new Error('\\frac expects a non-empty {group}');
      }
      // Parentheses only when needed (a + or - inside) — the common
      // `|AB|/|CD|` stays clean.
      out += `${wrapIfComplex(inner)}/${wrapIfComplex(denominator)}`;
      i = second.end;
      continue;
    }
    const alias = LATEX_COMMAND_ALIASES[name];
    if (alias !== undefined) {
      out += alias;
      i = after;
      continue;
    }
    throw new Error(
      `Unsupported LaTeX command: \\${name} — the formula box understands \\frac, \\sqrt, \\cdot, \\times, \\div, \\pi and Greek names (\\alpha, …)`,
    );
  }
  return out;
}

/** Wrap in parentheses when the content holds a + or - (safe over-approximation). */
function wrapIfComplex(content: string): string {
  return /[+-]/.test(content) ? `(${content})` : content;
}

/** Read a `{…}` group (brace counting, so groups nest); null when absent or unbalanced. */
function readGroup(text: string, from: number): { content: string; end: number } | null {
  let i = from;
  while (i < text.length && /\s/.test(text[i])) i++;
  if (text[i] !== '{') return null;
  let depth = 1;
  let content = '';
  i++;
  while (i < text.length && depth > 0) {
    const ch = text[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) break;
    }
    content += ch;
    i++;
  }
  if (depth !== 0) return null;
  return { content, end: i + 1 };
}

/** `x^{2}` → `x^2`, `x^{2+1}` → `x^(2+1)`, `A_{1}` → `A_1` — mathjs has no brace syntax. */
function stripPowerBraces(text: string): string {
  return text.replace(/([\^_])\s*\{([^{}]*)\}/g, (_match, op: string, content: string) => {
    const inner = content.trim();
    // Subscripts are part of a label, not an operation.
    if (op === '_') return `_${inner}`;
    if (inner.length === 0) return op;
    return inner.length === 1 ? `${op}${inner}` : `${op}(${inner})`;
  });
}
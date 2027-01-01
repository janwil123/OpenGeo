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
 * Labels in the user's own words (`2α`, `β_1`, `π/2`, `90° − α`), for the
 * canvas and the tkz-euclide export. They are typed by hand, so they may
 * contain anything, and the LaTeX must compile all the same.
 */

import { GREEK_COMMANDS, greekToLatex } from './latex.js';

/** A piece of a label: on the line, a subscript or superscript, or a fraction. */
export interface LabelRun {
  text: string;
  script?: 'sub' | 'sup';
  /** Stacked; `text` is then the same on one line (`π/3`). */
  fraction?: { over: LabelRun[]; under: LabelRun[] };
}

/** Names that may be typed, with or without a backslash. */
const GREEK_LETTERS = new Map([
  ...Object.entries(GREEK_COMMANDS).map(([letter, name]): [string, string] => [name, letter]),
  ['epsilon', 'ε'],
  ['phi', 'φ'],
]);
const COMMANDS = new Map([
  ...GREEK_LETTERS,
  ['circ', '°'],
  ['degree', '°'],
  ['textdegree', '°'],
  ['cdot', '·'],
  ['times', '×'],
  ['pm', '±'],
]);

const SUBSCRIPT_DIGITS = '₀₁₂₃₄₅₆₇₈₉';
const SUPERSCRIPT_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/** What `\frac` is followed by: `{…}`, or without braces a single thing. */
const ARGUMENT = String.raw`\s*(?:\{((?:[^{}]|\{[^{}]*\})*)\}|(\\[A-Za-z]+|[^\s{}\\]))`;
const FRACTION = String.raw`\\[dt]?frac${ARGUMENT}${ARGUMENT}`;

/** Write fractions on one line, where stacked ones would be too small. */
function flattenFractions(typed: string): string {
  return typed.replace(
    new RegExp(FRACTION, 'g'),
    (_, a?: string, a1?: string, b?: string, b1?: string) => `${a ?? a1}/${b ?? b1}`,
  );
}

/** Split a typed label into text, subscripts, superscripts and fractions. */
export function labelRuns(typed: string): LabelRun[] {
  const text = typed
    .replaceAll('$', '')
    .replace(new RegExp(String.raw`[_^]\{[^{}]*${FRACTION}`, 'g'), flattenFractions);
  const runs: LabelRun[] = [];
  let end = 0;
  for (const match of text.matchAll(new RegExp(FRACTION, 'g'))) {
    runs.push(...lineRuns(text.slice(end, match.index)));
    const over = lineRuns(flattenFractions(match[1] ?? match[2]));
    const under = lineRuns(flattenFractions(match[3] ?? match[4]));
    runs.push({ text: `${plainText(over)}/${plainText(under)}`, fraction: { over, under } });
    end = match.index + match[0].length;
  }
  runs.push(...lineRuns(text.slice(end)));
  return runs;
}

/** A label's text without its structure. */
export function plainText(runs: LabelRun[]): string {
  return runs.map((run) => run.text).join('');
}

/** The pieces of a label, or a part of one, that has no fractions. */
function lineRuns(typed: string): LabelRun[] {
  const plainDigits = (digits: string, from: string): string =>
    Array.from(digits, (digit) => from.indexOf(digit)).join('');
  const text = typed
    .replace(/\\([A-Za-z]+)\s?/g, (_, name: string) => COMMANDS.get(name) ?? name)
    .replace(/[A-Za-z]+/g, (word) => GREEK_LETTERS.get(word) ?? word)
    .replace(/\^\s*(?:°|\{\s*°\s*\})/g, '°')
    .replace(/[₀-₉]+/g, (digits) => `_{${plainDigits(digits, SUBSCRIPT_DIGITS)}}`)
    .replace(/[⁰¹²³⁴-⁹]+/g, (digits) => `^{${plainDigits(digits, SUPERSCRIPT_DIGITS)}}`)
    .replaceAll('-', '−');
  const runs: LabelRun[] = [];
  const add = (piece: string, script?: 'sub' | 'sup') => {
    // Braces and backslashes that mean nothing here.
    const clean = piece.replace(/[{}\\]/g, '');
    if (clean) runs.push(script ? { text: clean, script } : { text: clean });
  };
  let end = 0;
  for (const match of text.matchAll(/([_^])(?:\{([^{}]*)\}|([A-Za-z0-9Α-Ωα-ω]+))/g)) {
    add(text.slice(end, match.index));
    add(match[2] ?? match[3], match[1] === '_' ? 'sub' : 'sup');
    end = match.index + match[0].length;
  }
  add(text.slice(end));
  return runs;
}

/** Characters that math mode needs a command for, or would space wrongly. */
const MATH_COMMANDS: Record<string, string> = {
  '−': '-',
  '·': '\\cdot ',
  '×': '\\times ',
  '÷': '\\div ',
  '±': '\\pm ',
  '≤': '\\leq ',
  '≥': '\\geq ',
  '≠': '\\neq ',
  '≈': '\\approx ',
  '∞': '\\infty ',
  '∠': '\\angle ',
  '⊥': '\\perp ',
  '∥': '\\parallel ',
  '√': '\\surd ',
  '~': '\\sim ',
  ',': '{,}',
  ':': '{:}',
  ' ': '\\ ',
  '%': '\\%',
  '#': '\\#',
  '&': '\\&',
  _: '\\_',
  '^': '\\mbox{\\textasciicircum}',
};

/** One character, or one word, as LaTeX math. */
function pieceToLatex(piece: string): string {
  if (/^[A-Za-z]+$/.test(piece)) {
    // Points and variables are italic (`x`, `AB`, `ABC`), words upright.
    const isSymbol = piece.length <= 2 || piece === piece.toUpperCase();
    return isSymbol ? piece : `\\mathrm{${piece}}`;
  }
  if (/^[Α-Ωα-ω]$/.test(piece)) return greekToLatex(piece);
  if (MATH_COMMANDS[piece]) return MATH_COMMANDS[piece];
  return /^[\x21-\x7e]$/.test(piece) ? piece : `\\mbox{${piece}}`;
}

/** A typed label as LaTeX math, without the `$`: `90° - α` → `90^{\circ}-\alpha`. */
export function labelTextToLatex(typed: string): string {
  return runsToLatex(labelRuns(typed));
}

function runsToLatex(runs: LabelRun[]): string {
  let latex = '';
  // Scripts on the current base: a second superscript would be an error.
  const taken = new Set<'sub' | 'sup'>();
  const addScript = (script: 'sub' | 'sup', content: string) => {
    latex = latex.trimEnd();
    if (taken.has(script) || latex === '' || latex.endsWith('\\')) {
      latex += ' {}';
      taken.clear();
    }
    taken.add(script);
    const isSingle = /^[A-Za-z0-9]$/.test(content);
    latex += `${script === 'sub' ? '_' : '^'}${isSingle ? content : `{${content}}`}`;
  };
  for (const { text, script, fraction } of runs) {
    if (fraction) {
      latex += `\\frac{${runsToLatex(fraction.over)}}{${runsToLatex(fraction.under)}}`;
      taken.clear();
      continue;
    }
    if (script) {
      addScript(script, runsToLatex([{ text }]));
      continue;
    }
    // Math mode does its own spacing around operators.
    const spaced = text.replace(/\s*([+−=<>·×÷±≤≥≠≈])\s*/g, '$1');
    for (const [piece] of spaced.matchAll(/\p{Script=Latin}+|[^]/gu)) {
      if (piece === '°') {
        addScript('sup', '\\circ');
      } else if (/^['’′]$/.test(piece)) {
        addScript('sup', '\\prime');
      } else {
        latex += pieceToLatex(piece);
        taken.clear();
      }
    }
  }
  // Not just `trim`: a space is `\ `, and would leave its backslash.
  return latex.replace(/^(?:\\ |\s)+|(?:\\ |\s)+$/g, '');
}

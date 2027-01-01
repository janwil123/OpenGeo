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
 * Numbers in the tkz-euclide export: sliders become TeX macros, so that the
 * exported drawing can still be changed by editing one `\def`.
 */

import { parse } from 'mathjs';
import { greekToLatex } from './latex.js';

/** A number in the export: its current value, and how to write it. */
export interface TexNumber {
  value: number;
  /** An expression for `\fpeval`. */
  tex: string;
  /** It contains a slider's macro, so `value` is only its value for now. */
  isParametric: boolean;
}

/** The mathjs AST node shape read here (loosely typed). */
interface Node {
  type: string;
  value?: unknown;
  name?: string;
  op?: string;
  implicit?: boolean;
  content?: Node;
  fn?: Node | string;
  args?: Node[];
}

const BINARY: Record<string, (a: number, b: number) => number> = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => a / b,
  '^': (a, b) => a ** b,
};

/** Functions that mathjs and `\fpeval` have under the same name. */
const FUNCTIONS: Record<string, (x: number) => number> = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  exp: Math.exp,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
};

/**
 * Read a number's expression, with `lookup` for the names in it. Null when it
 * contains something that has no counterpart in TeX, such as a distance.
 */
export function readNumber(
  expression: string,
  lookup: (name: string) => TexNumber | null,
): TexNumber | null {
  let root: Node;
  try {
    root = parse(expression) as unknown as Node;
  } catch {
    return null;
  }
  const number = convert(root, lookup);
  return number && Number.isFinite(number.value) ? number : null;
}

function convert(node: Node, lookup: (name: string) => TexNumber | null): TexNumber | null {
  switch (node.type) {
    case 'ConstantNode':
      return typeof node.value === 'number'
        ? { value: node.value, tex: String(node.value), isParametric: false }
        : null;
    case 'SymbolNode':
      return (
        lookup(node.name ?? '') ??
        (node.name === 'pi' ? { value: Math.PI, tex: 'pi', isParametric: false } : null)
      );
    case 'ParenthesisNode': {
      const inner = node.content && convert(node.content, lookup);
      return inner ? { ...inner, tex: `(${inner.tex})` } : null;
    }
    case 'FunctionNode': {
      const name = typeof node.fn === 'object' ? node.fn.name : node.fn;
      const call = name !== undefined && Object.hasOwn(FUNCTIONS, name) ? FUNCTIONS[name] : null;
      if (!call || node.args?.length !== 1) return null;
      const argument = convert(node.args[0], lookup);
      return argument && { ...argument, value: call(argument.value), tex: `${name}(${argument.tex})` };
    }
    case 'OperatorNode': {
      const args = (node.args ?? []).map((arg) => convert(arg, lookup));
      const [a, b] = args;
      if (!a) return null;
      if (args.length === 1 && node.op === '-') {
        return { ...a, value: -a.value, tex: `(-${a.tex})` };
      }
      const apply = BINARY[node.op ?? ''];
      if (args.length !== 2 || !b || !apply) return null;
      // A macro is replaced by its text, and -3^2 is -9.
      const base = node.op === '^' && a.tex.startsWith('\\') ? `(${a.tex})` : a.tex;
      const tex = `${base}${node.op}${b.tex}`;
      return {
        value: apply(a.value, b.value),
        // `a / 2k` is a / (2k).
        tex: node.implicit ? `(${tex})` : tex,
        isParametric: a.isParametric || b.isParametric,
      };
    }
    default:
      return null;
  }
}

const DIGITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/**
 * The macro for a slider: `k` → `\sliderk`, `α_1` → `\slideralphaone`. Not
 * just `\k` or `\alpha`: those are taken, and labels may need them.
 */
export function sliderMacro(label: string, taken: ReadonlySet<string>): string {
  const letters = greekToLatex(label.replace(/\d/g, (digit) => DIGITS[Number(digit)])).replace(
    /[^A-Za-z]/g,
    '',
  );
  let macro = `\\slider${letters}`;
  while (taken.has(macro)) macro += 'x';
  return macro;
}

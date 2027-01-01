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
 * Expression → LaTeX rendering for the canvas formula boxes: maps a kernel
 * expression to a LaTeX string that KaTeX renders. Pipe notation comes
 * back as itself (`Distance(A, B)` → `|AB|`), division becomes a real
 * fraction (`\frac{}{}`), and `sqrt`, `Angle` and the trig functions get
 * their LaTeX forms. Unmapped constructs fall back to the node's source
 * text, so rendering never fails on an expression the kernel accepted.
 */

import { parse } from 'mathjs';
import { desugarPipes, formatNumber } from 'kernel';

/** mathjs function names → their LaTeX command. */
const FUNCTION_LATEX: Record<string, string> = {
  sin: '\\sin',
  cos: '\\cos',
  tan: '\\tan',
  cot: '\\cot',
  sec: '\\sec',
  csc: '\\csc',
  asin: '\\arcsin',
  acos: '\\arccos',
  atan: '\\arctan',
  sinh: '\\sinh',
  cosh: '\\cosh',
  tanh: '\\tanh',
  ln: '\\ln',
  log: '\\log',
  log10: '\\log_{10}',
  exp: '\\exp',
};

/** Symbol names that read better as LaTeX symbols. */
const SYMBOL_LATEX: Record<string, string> = {
  pi: '\\pi',
};

/**
 * Render a kernel expression as LaTeX for KaTeX. The expression may still
 * contain pipe notation (`|AB|`) — it is desugared first, and `Distance`
 * calls are mapped back to the pipes, so the notation the user typed is
 * what shows on the canvas.
 */
export function expressionToLatex(expression: string): string {
  return mapNode(parse(desugarPipes(expression)));
}

/** The mathjs AST node shape this mapper reads (loosely typed). */
interface MathNode {
  type: string;
  name?: string;
  value?: unknown;
  content?: unknown;
  op?: string;
  fn?: { name?: string };
  args?: unknown[];
  toString(): string;
}

function mapNode(node: unknown): string {
  const n = node as MathNode;
  switch (n.type) {
    case 'SymbolNode':
      return mapSymbol(n.name ?? '');
    case 'ConstantNode':
      return typeof n.value === 'number' ? formatNumber(n.value) : String(n.value);
    case 'ParenthesisNode':
      return `\\left(${mapNode(n.content)}\\right)`;
    case 'FunctionNode':
      return mapFunction(n);
    case 'OperatorNode':
      return mapOperator(n);
    default:
      return n.toString();
  }
}

function mapSymbol(name: string): string {
  if (SYMBOL_LATEX[name]) return SYMBOL_LATEX[name];
  // Labels may contain underscores — LaTeX reads `_` as a subscript.
  return name.replace(/_/g, '\\_');
}

function mapFunction(node: MathNode): string {
  const name = node.fn?.name ?? '';
  const args = (node.args ?? []).map(mapNode);
  if (name === 'Distance') {
    // Pipe notation back: |AB| for one or two point labels. The renderer
    // has no type information, so any symbol-argument Distance renders
    // with pipes (including a point-line distance).
    const raw = node.args ?? [];
    if (
      (args.length === 1 || args.length === 2) &&
      raw.every((a) => (a as MathNode).type === 'SymbolNode')
    ) {
      return `|${args.join('')}|`;
    }
  }
  if (name === 'sqrt' && args.length === 1) return `\\sqrt{${args[0]}}`;
  if (name === 'Angle' && args.length === 3) {
    return `\\angle\\left(${args.join(', ')}\\right)`;
  }
  const command = FUNCTION_LATEX[name];
  if (command) return `${command}\\left(${args.join(', ')}\\right)`;
  return `\\mathrm{${name}}\\left(${args.join(', ')}\\right)`;
}

function mapOperator(node: MathNode): string {
  const op = node.op ?? '';
  const args = node.args ?? [];
  if (args.length === 1) {
    // Unary plus/minus.
    return op === '-' ? `-${mapNode(args[0])}` : `+${mapNode(args[0])}`;
  }
  switch (op) {
    case '/':
      return `\\frac{${mapNode(args[0])}}{${mapNode(args[1])}}`;
    case '*':
      return `${mapNode(args[0])} \\cdot ${mapNode(args[1])}`;
    case '^':
      return `${mapNode(args[0])}^{${mapNode(args[1])}}`;
    case '+':
      return `${mapNode(args[0])} + ${mapNode(args[1])}`;
    case '-':
      return `${mapNode(args[0])} - ${mapNode(args[1])}`;
    default:
      return node.toString();
  }
}

/** LaTeX's names of the Greek letters; the others look like Latin ones. */
export const GREEK_COMMANDS: Record<string, string> = {
  α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'varepsilon', ζ: 'zeta', η: 'eta',
  θ: 'theta', ι: 'iota', κ: 'kappa', λ: 'lambda', μ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi',
  ρ: 'rho', ς: 'varsigma', σ: 'sigma', τ: 'tau', υ: 'upsilon', φ: 'varphi', χ: 'chi',
  ψ: 'psi', ω: 'omega', Γ: 'Gamma', Δ: 'Delta', Θ: 'Theta', Λ: 'Lambda', Ξ: 'Xi', Π: 'Pi',
  Σ: 'Sigma', Υ: 'Upsilon', Φ: 'Phi', Ψ: 'Psi', Ω: 'Omega',
};
const LATIN_LOOKALIKES: Record<string, string> = {
  ο: 'o', Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O',
  Ρ: 'P', Τ: 'T', Χ: 'X',
};

/** Greek letters as the commands (each with a space after it) for math mode. */
export function greekToLatex(text: string): string {
  return text.replace(/[Α-Ωα-ω]/g, (letter) =>
    GREEK_COMMANDS[letter] ? `\\${GREEK_COMMANDS[letter]} ` : (LATIN_LOOKALIKES[letter] ?? letter),
  );
}

/**
 * An object's label as LaTeX math: Greek letters as commands, and what
 * follows the first underscore as the subscript (`α_12` → `\alpha_{12}`).
 */
export function labelToLatex(label: string): string {
  const convert = (text: string): string => greekToLatex(text).replaceAll('_', '\\_').trim();
  const split = label.indexOf('_', 1);
  if (split < 0 || split === label.length - 1) return convert(label);
  const subscript = convert(label.slice(split + 1));
  return `${convert(label.slice(0, split))}_${subscript.length === 1 ? subscript : `{${subscript}}`}`;
}

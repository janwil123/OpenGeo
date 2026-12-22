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
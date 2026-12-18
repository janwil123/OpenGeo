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
 * Type shim for algebrite (ships no TypeScript declarations).
 * Only the handful of functions the kernel uses are typed.
 */
declare module 'algebrite' {
  interface AlgebriteResult {
    toString(): string;
  }

  interface Algebrite {
    derivative(expression: string, variable: string): AlgebriteResult;
    integral(expression: string, variable: string): AlgebriteResult;
    simplify(expression: string): AlgebriteResult;
    expand(expression: string): AlgebriteResult;
    factor(expression: string): AlgebriteResult;
    [key: string]: unknown;
  }

  const algebrite: Algebrite;
  export default algebrite;
}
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
 * Used by the slider's name field and the rotate tool's angle field.
 */
export function resolveLatexGreeks(text: string): string {
  return text.replace(/\\([a-zA-Z]+)/g, (match, name: string) => {
    const greek = LATEX_GREEK[name.toLowerCase()];
    return greek ?? match;
  });
}
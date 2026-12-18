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
 * The mathematical kernel for OpenGeo.
 *
 * Headless, DOM-free engine: object model, dependency graph (DAG),
 * algebraic parser and reactive updates. See docs/architecture.md.
 */

export * from './numeric.js';
export * from './types.js';
export * from './geometry.js';
export * from './graph.js';
export * from './parser.js';
export * from './cas.js';
export * from './format.js';
export * from './serialize.js';
export * from './kernel.js';
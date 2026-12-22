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
 * UI-level formatting wrappers that use the user's settings.
 * 
 * These wrap the kernel's format functions with configurable precision,
 * keeping the kernel pure and independent from UI settings.
 */

import { formatDisplay as kernelFormatDisplay, formatValue as kernelFormatValue, formatMeasurement as kernelFormatMeasurement, type GeoObject } from 'kernel';
import { settingsStore } from './settingsStore';

/**
 * Format a number for display using the user's precision setting.
 * 
 * This is a drop-in replacement for kernel's formatDisplay that respects
 * the display precision setting.
 */
export function formatDisplay(value: number): string {
  const precision = settingsStore.getSettings().displayPrecision;
  return kernelFormatDisplay(value, precision);
}

/**
 * Format a kernel object value for display, using user's precision.
 * 
 * This is a drop-in replacement for kernel's formatValue that respects
 * the display precision setting.
 */
export function formatValue(value: unknown, label?: string): string {
  const precision = settingsStore.getSettings().displayPrecision;
  return kernelFormatValue(value, label, precision);
}

/**
 * Format a measurement (length or angle) using user's precision.
 * 
 * Wraps kernel's formatMeasurement with configurable precision.
 */
export function formatMeasurement(object: GeoObject): string {
  const precision = settingsStore.getSettings().displayPrecision;
  return kernelFormatMeasurement(object, precision);
}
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
 * User-configurable display settings.
 *
 * Display precision and the right-angle mark; designed to be extensible with more
 * settings later. Stored in localStorage for persistence across sessions.
 */

import type { RightAngleStyle } from 'renderer';

export interface Settings {
  /** Number of decimal places for displayed numbers (default: 2). */
  displayPrecision: number;
  /** How right angles are marked (default: a small square). */
  rightAngleStyle: RightAngleStyle;
}

const STORAGE_KEY = 'opengeo-settings';

const DEFAULT_SETTINGS: Settings = {
  displayPrecision: 2,
  rightAngleStyle: 'square',
};

/**
 * Load settings from localStorage, or return defaults if none exist.
 */
export function loadSettings(): Settings {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      return { ...DEFAULT_SETTINGS, ...parsed };
    }
  } catch (err) {
    // Silently ignore parse errors — fall back to defaults
    console.warn('Failed to load settings from localStorage:', err);
  }
  return { ...DEFAULT_SETTINGS };
}

/**
 * Save settings to localStorage.
 */
export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (err) {
    console.warn('Failed to save settings to localStorage:', err);
  }
}

/**
 * Settings store with React integration.
 * 
 * Simple pub/sub pattern with useSyncExternalStore for React.
 */
class SettingsStore {
  private settings: Settings = loadSettings();
  private listeners: Set<() => void> = new Set();

  // Use arrow functions to ensure proper 'this' binding when passed to useSyncExternalStore
  getSettings = (): Settings => {
    return this.settings;
  };

  setSettings(updates: Partial<Settings>): void {
    this.settings = { ...this.settings, ...updates };
    saveSettings(this.settings);
    this.notifyListeners();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private notifyListeners(): void {
    this.listeners.forEach((listener) => listener());
  }
}

export const settingsStore = new SettingsStore();
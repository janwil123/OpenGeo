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

import { useSyncExternalStore, useEffect, useRef } from 'react';
import { settingsStore } from '../settingsStore';
import './SettingsMenu.css';

interface SettingsMenuProps {
  onClose: () => void;
}

/**
 * Settings dropdown menu — opened by the gear icon in the header.
 * 
 * Shows precision options and can be extended with more settings in the future.
 */
export function SettingsMenu({ onClose }: SettingsMenuProps) {
  const settings = useSyncExternalStore(settingsStore.subscribe, settingsStore.getSettings);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    // Delay adding the listener to avoid closing immediately
    const timer = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
    }, 0);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [onClose]);

  // Close on Escape key
  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [onClose]);

  const handlePrecisionSelect = (precision: number) => {
    settingsStore.setSettings({ displayPrecision: precision });
    onClose();
  };

  const precisionOptions = [0, 1, 2, 3, 4, 5];

  return (
    <div ref={menuRef} className="settings-menu">
      <div className="settings-menu-header">
        <h3>Settings</h3>
      </div>
      
      <div className="settings-menu-content">
        <div className="settings-section">
          <div className="settings-section-title">Display Precision</div>
          <div className="settings-precision-options">
            {precisionOptions.map((precision) => (
              <button
                key={precision}
                type="button"
                className={`settings-precision-option${settings.displayPrecision === precision ? ' active' : ''}`}
                onClick={() => handlePrecisionSelect(precision)}
              >
                {precision}
              </button>
            ))}
          </div>
          <div className="settings-description">
            Decimal places for displayed numbers
          </div>
        </div>
      </div>
    </div>
  );
}
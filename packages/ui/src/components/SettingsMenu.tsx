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

import { useSyncExternalStore, useEffect, useRef, type ReactNode } from 'react';
import type { RightAngleStyle } from 'renderer';
import { settingsStore } from '../settingsStore';
import './SettingsMenu.css';

interface SettingsMenuProps {
  onClose: () => void;
}

/**
 * Settings dropdown menu — opened by the gear icon in the header.
 * 
 * Shows the precision and right-angle mark options and can be extended with more settings in the future.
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

  const handleRightAngleSelect = (style: RightAngleStyle) => {
    settingsStore.setSettings({ rightAngleStyle: style });
    onClose();
  };

  const rightAngleOptions: { style: RightAngleStyle; name: string; icon: ReactNode }[] = [
    { style: 'square', name: 'Square', icon: <path d="M4 3v17h17M4 12h8v8" /> },
    {
      style: 'arc-dot',
      name: 'Arc and dot',
      icon: (
        <>
          <path d="M4 3v17h17M4 9a11 11 0 0 1 11 11" />
          <circle cx="8" cy="16" r="1" fill="currentColor" />
        </>
      ),
    },
  ];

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
        <div className="settings-section">
          <div className="settings-section-title">Right Angle Mark</div>
          <div className="settings-precision-options">
            {rightAngleOptions.map(({ style, name, icon }) => (
              <button
                key={style}
                type="button"
                className={`settings-precision-option${settings.rightAngleStyle === style ? ' active' : ''}`}
                onClick={() => handleRightAngleSelect(style)}
              >
                <svg
                  className="settings-option-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  aria-hidden="true"
                >
                  {icon}
                </svg>
                {name}
              </button>
            ))}
          </div>
          <div className="settings-description">
            How measured 90° angles are drawn, on the canvas and in the tkz export
          </div>
        </div>
      </div>
    </div>
  );
}
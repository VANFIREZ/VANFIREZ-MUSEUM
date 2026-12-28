import { useEffect, useState } from 'react';

export type ThemeId = 'navy' | 'light' | 'ivory' | 'obsidian';

export interface ThemeOption {
  id: ThemeId;
  label: string;
  description: string;
  swatches: [string, string, string];
  metaColor: string;
  isDark: boolean;
}

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'navy',
    label: 'Royal Navy',
    description: 'Deep navy, gold & cobalt',
    swatches: ['#0B1C36', '#D4AF5A', '#3B7DD8'],
    metaColor: '#0b1c36',
    isDark: true,
  },
  {
    id: 'light',
    label: 'Gallery Light',
    description: 'Crisp porcelain & navy',
    swatches: ['#F4F7FB', '#0B1C36', '#2563EB'],
    metaColor: '#f4f7fb',
    isDark: false,
  },
  {
    id: 'ivory',
    label: 'Warm Ivory',
    description: 'Museum alabaster & brass',
    swatches: ['#F7F3EA', '#171C26', '#9A7320'],
    metaColor: '#f7f3ea',
    isDark: false,
  },
  {
    id: 'obsidian',
    label: 'Obsidian Gold',
    description: 'Jet black & champagne',
    swatches: ['#0C0F14', '#D8B45E', '#79A9EC'],
    metaColor: '#0c0f14',
    isDark: true,
  },
];

const STORAGE_KEY = 'vanfirez_museum_theme_v1';

function isThemeId(value: string | null): value is ThemeId {
  return value === 'navy' || value === 'light' || value === 'ivory' || value === 'obsidian';
}

export function getInitialTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isThemeId(saved)) return saved;
  } catch {
    // Ignore storage errors
  }
  return 'navy';
}

export function useTheme() {
  const [theme, setTheme] = useState<ThemeId>(getInitialTheme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = THEME_OPTIONS.find((opt) => opt.id === theme);
    if (meta) {
      const themeMetaTag = document.querySelector('meta[name="theme-color"]');
      if (themeMetaTag) {
        themeMetaTag.setAttribute('content', meta.metaColor);
      }
    }
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  return { theme, setTheme, options: THEME_OPTIONS };
}

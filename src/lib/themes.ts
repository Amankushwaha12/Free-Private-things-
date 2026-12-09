export type ThemeId =
  | 'daylight'
  | 'paper'
  | 'sage'
  | 'midnight'
  | 'graphite'
  | 'forest';

export type PatternId =
  | 'none'
  | 'dots'
  | 'grid'
  | 'diagonal'
  | 'isometric'
  | 'hexagons'
  | 'waves'
  | 'crosses';

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  polarity: 'light' | 'dark';
  themeColor: string;
}

export interface PatternDefinition {
  id: PatternId;
  name: string;
  description: string;
}

export const THEMES: ThemeDefinition[] = [
  {id: 'daylight', name: 'Daylight', polarity: 'light', themeColor: '#2563EB'},
  {id: 'paper', name: 'Warm Paper', polarity: 'light', themeColor: '#D97706'},
  {id: 'sage', name: 'Sage Mist', polarity: 'light', themeColor: '#059669'},
  {id: 'midnight', name: 'Midnight', polarity: 'dark', themeColor: '#0B1120'},
  {id: 'graphite', name: 'Graphite', polarity: 'dark', themeColor: '#121316'},
  {id: 'forest', name: 'Deep Pine', polarity: 'dark', themeColor: '#091512'},
];

export const PATTERNS: PatternDefinition[] = [
  {id: 'none', name: 'Solid', description: 'Clean flat canvas'},
  {id: 'dots', name: 'Dot Matrix', description: 'Minimal dot grid'},
  {id: 'grid', name: 'Blueprint', description: 'Architectural graph paper'},
  {id: 'diagonal', name: 'Hatch', description: 'Fine 45° drafting lines'},
  {id: 'crosses', name: 'Marks', description: 'Swiss registration pluses'},
  {id: 'waves', name: 'Topography', description: 'Calm undulating contours'},
  {id: 'hexagons', name: 'Honeycomb', description: 'Geometric hex lattice'},
  {id: 'isometric', name: 'Isometric', description: 'Architectural cube grid'},
];

const THEME_STORAGE_KEY = 'pagely-theme';
const LEGACY_THEME_STORAGE_KEY = 'folio-theme';
const PATTERN_STORAGE_KEY = 'pagely-pattern';

const VALID_THEMES = new Set<string>(THEMES.map((t) => t.id));
const VALID_PATTERNS = new Set<string>(PATTERNS.map((p) => p.id));

export function getThemeDefinition(id: ThemeId): ThemeDefinition {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

export function getPatternDefinition(id: PatternId): PatternDefinition {
  return PATTERNS.find((p) => p.id === id) ?? PATTERNS[0];
}

export function loadSavedTheme(): ThemeId {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved && VALID_THEMES.has(saved)) {
      return saved as ThemeId;
    }
    const legacy = window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    if (legacy === 'dark') return 'midnight';
    if (legacy === 'light') return 'daylight';
  } catch {
    // Ignore storage access restrictions on file:// or private browsing
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches
    ? 'midnight'
    : 'daylight';
}

export function loadSavedPattern(): PatternId {
  try {
    const saved = window.localStorage.getItem(PATTERN_STORAGE_KEY);
    if (saved && VALID_PATTERNS.has(saved)) {
      return saved as PatternId;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return 'dots';
}

export function applyThemeAndPattern(themeId: ThemeId, patternId: PatternId): void {
  const theme = getThemeDefinition(themeId);
  const root = document.documentElement;
  const isDark = theme.polarity === 'dark';

  root.dataset.theme = theme.id;
  root.dataset.pattern = patternId;

  if (isDark) {
    root.classList.add('dark');
    root.style.colorScheme = 'dark';
  } else {
    root.classList.remove('dark');
    root.style.colorScheme = 'light';
  }

  const metaTheme = document.head.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (metaTheme) {
    metaTheme.setAttribute('content', theme.themeColor);
  }

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme.id);
    window.localStorage.setItem(PATTERN_STORAGE_KEY, patternId);
    window.localStorage.setItem(LEGACY_THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
  } catch {
    // Ignore
  }
}

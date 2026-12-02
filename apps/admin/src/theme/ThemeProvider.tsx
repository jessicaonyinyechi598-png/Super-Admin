import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { accessibleTextShade, mix, normalizeHex, readableOn } from './color';

export type ColourMode = 'light' | 'dark' | 'system';

export const DEFAULT_ACCENT = '#267A68';

export const ACCENT_PRESETS = [
  { name: 'Emerald', hex: '#267A68' },
  { name: 'Blue', hex: '#2563EB' },
  { name: 'Orange', hex: '#EA580C' },
  { name: 'Purple', hex: '#7C3AED' },
  { name: 'Burgundy', hex: '#8C1D40' },
  { name: 'Charcoal', hex: '#374151' },
] as const;

// Page backgrounds per mode; keep in sync with --bg in styles.css.
const BACKGROUNDS = { light: '#FFFFFF', dark: '#0E0F11' } as const;

const STORAGE_KEY = 'platform.admin.theme.v1';

interface Prefs {
  mode: ColourMode;
  accent: string;
}

const DEFAULTS: Prefs = { mode: 'system', accent: DEFAULT_ACCENT };

function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<Prefs>;
    const mode: ColourMode =
      parsed.mode === 'light' || parsed.mode === 'dark' || parsed.mode === 'system'
        ? parsed.mode
        : DEFAULTS.mode;
    const accent = (parsed.accent && normalizeHex(parsed.accent)) || DEFAULTS.accent;
    return { mode, accent };
  } catch {
    return DEFAULTS;
  }
}

function systemPrefersDark(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
}

interface ThemeContextValue {
  mode: ColourMode;
  resolved: 'light' | 'dark';
  accent: string;
  /** True when links/small accent text use an adjusted shade for contrast. */
  textAdjusted: boolean;
  setMode: (mode: ColourMode) => void;
  setAccent: (hex: string) => void;
  reset: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [systemDark, setSystemDark] = useState<boolean>(systemPrefersDark);

  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolved: 'light' | 'dark' =
    prefs.mode === 'system' ? (systemDark ? 'dark' : 'light') : prefs.mode;

  const derived = useMemo(() => {
    const bg = BACKGROUNDS[resolved];
    const text = accessibleTextShade(prefs.accent, bg);
    return {
      contrastOnAccent: readableOn(prefs.accent),
      text: text.hex,
      adjusted: text.adjusted,
      soft: mix(bg, prefs.accent, resolved === 'dark' ? 0.2 : 0.1),
    };
  }, [prefs.accent, resolved]);

  // Push the tokens onto <html>; every component reads CSS variables only.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', resolved);
    root.style.setProperty('--accent', prefs.accent);
    root.style.setProperty('--accent-contrast', derived.contrastOnAccent);
    root.style.setProperty('--accent-text', derived.text);
    root.style.setProperty('--accent-soft', derived.soft);
  }, [prefs.accent, resolved, derived]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Storage can be unavailable (private mode); the theme still works for this session.
    }
  }, [prefs]);

  const setMode = useCallback((mode: ColourMode) => setPrefs((p) => ({ ...p, mode })), []);
  const setAccent = useCallback((hex: string) => {
    const normalized = normalizeHex(hex);
    if (normalized) setPrefs((p) => ({ ...p, accent: normalized }));
  }, []);
  const reset = useCallback(() => setPrefs(DEFAULTS), []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode: prefs.mode,
      resolved,
      accent: prefs.accent,
      textAdjusted: derived.adjusted,
      setMode,
      setAccent,
      reset,
    }),
    [prefs, resolved, derived.adjusted, setMode, setAccent, reset],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}

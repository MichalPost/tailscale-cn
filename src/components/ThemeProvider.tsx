import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getStoredColorTheme, setStoredColorTheme } from "@/lib/desktop";
import {
  COLOR_THEMES,
  COLOR_THEME_STORAGE_KEY,
  ColorThemeContext,
  UI_DENSITY_STORAGE_KEY,
  UI_RADIUS_STORAGE_KEY,
  isValidColorTheme,
  isValidUiDensity,
  isValidUiRadius,
  type ColorThemeId,
  type UiDensity,
  type UiRadius,
} from "@/lib/theme";

function readInitialColorTheme(): ColorThemeId {
  if (typeof window === "undefined") return "teal";
  try {
    const attr = document.documentElement.dataset.colorTheme;
    if (isValidColorTheme(attr)) return attr;
    const stored = localStorage.getItem(COLOR_THEME_STORAGE_KEY);
    if (isValidColorTheme(stored)) return stored;
  } catch {
    /* ignore */
  }
  return "teal";
}

function readInitialDensity(): UiDensity {
  if (typeof window === "undefined") return "default";
  try {
    const attr = document.documentElement.dataset.density;
    if (isValidUiDensity(attr)) return attr;
    const stored = localStorage.getItem(UI_DENSITY_STORAGE_KEY);
    if (isValidUiDensity(stored)) return stored;
  } catch {
    /* ignore */
  }
  return "default";
}

function readInitialRadius(): UiRadius {
  if (typeof window === "undefined") return "default";
  try {
    const attr = document.documentElement.dataset.radius;
    if (isValidUiRadius(attr)) return attr;
    const stored = localStorage.getItem(UI_RADIUS_STORAGE_KEY);
    if (isValidUiRadius(stored)) return stored;
  } catch {
    /* ignore */
  }
  return "default";
}

function ColorThemeBridge({ children }: { children: ReactNode }) {
  const [colorTheme, setColorThemeState] = useState<ColorThemeId>(
    readInitialColorTheme,
  );
  const [density, setDensityState] = useState<UiDensity>(readInitialDensity);
  const [radius, setRadiusState] = useState<UiRadius>(readInitialRadius);

  useEffect(() => {
    document.documentElement.dataset.colorTheme = colorTheme;
  }, [colorTheme]);

  useEffect(() => {
    document.documentElement.dataset.density = density;
  }, [density]);

  useEffect(() => {
    document.documentElement.dataset.radius = radius;
  }, [radius]);

  useEffect(() => {
    void getStoredColorTheme().then((saved) => {
      if (saved && saved !== colorTheme) {
        setColorThemeState(saved);
        document.documentElement.dataset.colorTheme = saved;
      }
    });
  }, []);

  // 主窗口与现代托盘浮窗之间通过 storage 事件秒级同步主题色、紧凑度与圆角
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === COLOR_THEME_STORAGE_KEY && isValidColorTheme(e.newValue)) {
        setColorThemeState(e.newValue);
      } else if (
        e.key === UI_DENSITY_STORAGE_KEY &&
        isValidUiDensity(e.newValue)
      ) {
        setDensityState(e.newValue);
      } else if (
        e.key === UI_RADIUS_STORAGE_KEY &&
        isValidUiRadius(e.newValue)
      ) {
        setRadiusState(e.newValue);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setColorTheme = useCallback((next: ColorThemeId) => {
    setColorThemeState(next);
    document.documentElement.dataset.colorTheme = next;
    try {
      localStorage.setItem(COLOR_THEME_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
    void setStoredColorTheme(next);
  }, []);

  const setDensity = useCallback((next: UiDensity) => {
    setDensityState(next);
    document.documentElement.dataset.density = next;
    try {
      localStorage.setItem(UI_DENSITY_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const setRadius = useCallback((next: UiRadius) => {
    setRadiusState(next);
    document.documentElement.dataset.radius = next;
    try {
      localStorage.setItem(UI_RADIUS_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }, []);

  const ctx = useMemo(
    () => ({
      colorTheme,
      setColorTheme,
      density,
      setDensity,
      radius,
      setRadius,
      themes: COLOR_THEMES,
    }),
    [colorTheme, setColorTheme, density, setDensity, radius, setRadius],
  );

  return (
    <ColorThemeContext.Provider value={ctx}>
      <TooltipProvider delayDuration={180}>{children}</TooltipProvider>
    </ColorThemeContext.Provider>
  );
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey="tailcn-theme"
    >
      <ColorThemeBridge>{children}</ColorThemeBridge>
    </NextThemesProvider>
  );
}

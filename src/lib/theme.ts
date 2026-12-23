import { createContext, useContext } from "react";

export type ColorThemeId =
  | "teal"
  | "cobalt"
  | "emerald"
  | "amber"
  | "rose"
  | "violet"
  | "sky"
  | "mono";

export type UiDensity = "compact" | "default" | "comfortable";
export type UiRadius = "sharp" | "default" | "round";

export interface ColorThemeMeta {
  id: ColorThemeId;
  name: string;
  subtitle: string;
  primarySwatch: string;
  accentSwatch: string;
  surfaceSwatch: string;
}

export const COLOR_THEMES: ReadonlyArray<ColorThemeMeta> = [
  {
    id: "teal",
    name: "极昼青碧",
    subtitle: "工业石板灰与青碧主色",
    primarySwatch: "oklch(0.55 0.115 196)",
    accentSwatch: "oklch(0.86 0.05 196)",
    surfaceSwatch: "oklch(0.22 0.018 230)",
  },
  {
    id: "cobalt",
    name: "深海靛蓝",
    subtitle: "云原生深海蓝灰与皇家钴蓝",
    primarySwatch: "oklch(0.56 0.165 256)",
    accentSwatch: "oklch(0.86 0.06 256)",
    surfaceSwatch: "oklch(0.21 0.024 258)",
  },
  {
    id: "emerald",
    name: "苍松翡翠",
    subtitle: "温润玄武岩与护眼苍松绿",
    primarySwatch: "oklch(0.55 0.13 162)",
    accentSwatch: "oklch(0.86 0.055 162)",
    surfaceSwatch: "oklch(0.21 0.016 168)",
  },
  {
    id: "amber",
    name: "曜石琥珀",
    subtitle: "暖砂黑曜石与锻造铜琥珀",
    primarySwatch: "oklch(0.62 0.142 64)",
    accentSwatch: "oklch(0.88 0.065 68)",
    surfaceSwatch: "oklch(0.21 0.014 58)",
  },
  {
    id: "rose",
    name: "朱砂岩灰",
    subtitle: "瑞士冷碳灰与朱砂信号红",
    primarySwatch: "oklch(0.58 0.175 16)",
    accentSwatch: "oklch(0.87 0.055 16)",
    surfaceSwatch: "oklch(0.21 0.012 16)",
  },
  {
    id: "violet",
    name: "星云紫罗兰",
    subtitle: "后量子紫电与深空星云灰",
    primarySwatch: "oklch(0.58 0.185 288)",
    accentSwatch: "oklch(0.87 0.06 288)",
    surfaceSwatch: "oklch(0.2 0.024 292)",
  },
  {
    id: "sky",
    name: "极光晴空",
    subtitle: "高透清朗天青与极光冰蓝",
    primarySwatch: "oklch(0.58 0.135 232)",
    accentSwatch: "oklch(0.88 0.052 232)",
    surfaceSwatch: "oklch(0.2 0.02 234)",
  },
  {
    id: "mono",
    name: "水墨曜黑",
    subtitle: "纯粹建筑黑灰阶与极简留白",
    primarySwatch: "oklch(0.32 0 0)",
    accentSwatch: "oklch(0.82 0 0)",
    surfaceSwatch: "oklch(0.16 0 0)",
  },
];

export const COLOR_THEME_STORAGE_KEY = "tailcn-color-theme";
export const UI_DENSITY_STORAGE_KEY = "tailcn-ui-density";
export const UI_RADIUS_STORAGE_KEY = "tailcn-ui-radius";

export function isValidColorTheme(v: unknown): v is ColorThemeId {
  return typeof v === "string" && COLOR_THEMES.some((item) => item.id === v);
}

export function isValidUiDensity(v: unknown): v is UiDensity {
  return v === "compact" || v === "default" || v === "comfortable";
}

export function isValidUiRadius(v: unknown): v is UiRadius {
  return v === "sharp" || v === "default" || v === "round";
}

export interface ColorThemeContextValue {
  colorTheme: ColorThemeId;
  setColorTheme: (next: ColorThemeId) => void;
  density: UiDensity;
  setDensity: (next: UiDensity) => void;
  radius: UiRadius;
  setRadius: (next: UiRadius) => void;
  themes: ReadonlyArray<ColorThemeMeta>;
}

export const ColorThemeContext = createContext<ColorThemeContextValue>({
  colorTheme: "teal",
  setColorTheme: () => {},
  density: "default",
  setDensity: () => {},
  radius: "default",
  setRadius: () => {},
  themes: COLOR_THEMES,
});

export function useColorTheme(): ColorThemeContextValue {
  return useContext(ColorThemeContext);
}

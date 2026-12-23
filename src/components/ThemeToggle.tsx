import { useEffect, useState } from "react";
import { Check, Monitor, Moon, Palette, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { SegmentedControl } from "@/components/console/SegmentedControl";
import { Button, PrimitiveButton } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Hint } from "@/components/ui/tooltip";
import {
  useColorTheme,
  type ColorThemeId,
  type UiDensity,
  type UiRadius,
} from "@/lib/theme";
import { cn } from "@/lib/utils";

type AppearanceMode = "light" | "dark" | "system";

const MODE_OPTIONS: ReadonlyArray<{
  value: AppearanceMode;
  label: React.ReactNode;
}> = [
  {
    value: "light",
    label: (
      <span className="inline-flex items-center gap-1">
        <Sun className="size-3" />
        浅色
      </span>
    ),
  },
  {
    value: "dark",
    label: (
      <span className="inline-flex items-center gap-1">
        <Moon className="size-3" />
        深色
      </span>
    ),
  },
  {
    value: "system",
    label: (
      <span className="inline-flex items-center gap-1">
        <Monitor className="size-3" />
        系统
      </span>
    ),
  },
];

const DENSITY_OPTIONS: ReadonlyArray<{ value: UiDensity; label: string }> = [
  { value: "compact", label: "紧凑" },
  { value: "default", label: "标准" },
  { value: "comfortable", label: "舒展" },
];

const RADIUS_OPTIONS: ReadonlyArray<{ value: UiRadius; label: string }> = [
  { value: "sharp", label: "利落" },
  { value: "default", label: "均衡" },
  { value: "round", label: "温润" },
];

export function ThemePaletteGrid({ compact = false }: { compact?: boolean }) {
  const { colorTheme, setColorTheme, themes } = useColorTheme();

  return (
    <div
      className={cn(
        "grid gap-1.5",
        compact ? "grid-cols-2" : "grid-cols-2 @md/page:grid-cols-4",
      )}
    >
      {themes.map((t) => {
        const active = colorTheme === t.id;
        return (
          <PrimitiveButton
            key={t.id}
            aria-pressed={active}
            onClick={() => setColorTheme(t.id as ColorThemeId)}
            className={cn(
              "flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left transition-all",
              active
                ? "border-primary bg-accent/65 text-accent-foreground shadow-2xs"
                : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-muted/45",
            )}
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5">
                <span
                  className="size-3 shrink-0 rounded-full border border-foreground/15"
                  style={{ background: t.primarySwatch }}
                  aria-hidden
                />
                <span className="truncate text-xs leading-snug font-semibold">
                  {t.name}
                </span>
              </div>
              {!compact ? (
                <p className="truncate text-[11px] leading-snug text-muted-foreground">
                  {t.subtitle}
                </p>
              ) : null}
            </div>

            {active ? (
              <Check className="size-3.5 shrink-0 text-primary" />
            ) : (
              <span className="flex shrink-0 items-center -space-x-1" aria-hidden>
                <span
                  className="size-2.5 rounded-full border border-background"
                  style={{ background: t.accentSwatch }}
                />
                <span
                  className="size-2.5 rounded-full border border-background"
                  style={{ background: t.surfaceSwatch }}
                />
              </span>
            )}
          </PrimitiveButton>
        );
      })}
    </div>
  );
}

export function ThemeLayoutControls() {
  const { density, setDensity, radius, setRadius } = useColorTheme();
  return (
    <div className="grid gap-2.5 @sm/page:grid-cols-2">
      <div className="space-y-1">
        <span className="text-xs font-medium text-muted-foreground">
          界面排版密度
        </span>
        <SegmentedControl
          ariaLabel="界面排版密度"
          value={density}
          options={DENSITY_OPTIONS}
          onChange={setDensity}
          className="w-full justify-between"
        />
      </div>
      <div className="space-y-1">
        <span className="text-xs font-medium text-muted-foreground">
          卡片圆角风格
        </span>
        <SegmentedControl
          ariaLabel="卡片圆角风格"
          value={radius}
          options={RADIUS_OPTIONS}
          onChange={setRadius}
          className="w-full justify-between"
        />
      </div>
    </div>
  );
}

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const { colorTheme, density, setDensity, radius, setRadius, themes } =
    useColorTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const currentMode: AppearanceMode =
    mounted && (theme === "light" || theme === "dark" || theme === "system")
      ? theme
      : "system";

  const activePalette = themes.find((t) => t.id === colorTheme);

  return (
    <Popover>
      <Hint content={`外观与色彩工作台（当前：${activePalette?.name || "极昼青碧"}）`}>
        <PopoverTrigger asChild>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="外观与色彩主题设置"
            className="relative"
          >
            <Palette className="size-3.5" />
            <span
              className="absolute right-1 bottom-1 size-1.5 rounded-full ring-1 ring-sidebar"
              style={{ background: activePalette?.primarySwatch }}
              aria-hidden
            />
          </Button>
        </PopoverTrigger>
      </Hint>

      <PopoverContent align="start" className="w-80 space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">
              明暗外观
            </span>
            <span className="text-[11px] text-muted-foreground">
              零闪烁实时切换
            </span>
          </div>
          <SegmentedControl
            ariaLabel="明暗外观模式"
            value={currentMode}
            options={MODE_OPTIONS}
            onChange={(m: AppearanceMode) => setTheme(m)}
            className="w-full justify-between"
          />
        </div>

        <div className="space-y-1.5 border-t border-border/70 pt-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">
              色彩主题 (8 款)
            </span>
            <span className="truncate text-[11px] text-muted-foreground">
              {activePalette?.subtitle}
            </span>
          </div>
          <ThemePaletteGrid compact />
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-border/70 pt-2.5">
          <div className="space-y-1">
            <span className="text-[11px] font-medium text-muted-foreground">
              排版密度
            </span>
            <SegmentedControl
              ariaLabel="排版密度"
              value={density}
              options={DENSITY_OPTIONS}
              onChange={setDensity}
              className="w-full justify-between"
            />
          </div>
          <div className="space-y-1">
            <span className="text-[11px] font-medium text-muted-foreground">
              圆角风格
            </span>
            <SegmentedControl
              ariaLabel="圆角风格"
              value={radius}
              options={RADIUS_OPTIONS}
              onChange={setRadius}
              className="w-full justify-between"
            />
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

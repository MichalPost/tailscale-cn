import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <Button type="button" size="icon-sm" variant="ghost" aria-label="切换主题" disabled>
        <Sun className="size-3.5" />
      </Button>
    );
  }

  const dark = resolvedTheme === "dark";
  return (
    <Button
      type="button"
      size="icon-sm"
      variant="ghost"
      aria-label={dark ? "切换到浅色" : "切换到深色"}
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      {dark ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
    </Button>
  );
}

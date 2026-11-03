import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NavItemIcon } from "@/components/nav-icons";
import { Button } from "@/components/ui/button";
import type { PageId } from "@/lib/pages";
import { cn } from "@/lib/utils";

export type { PageId };

const NAV: Array<{ id: PageId; label: string }> = [
  { id: "overview", label: "总览" },
  { id: "devices", label: "设备" },
  { id: "exit", label: "出口节点" },
  { id: "network", label: "网络" },
  { id: "prefs", label: "偏好" },
  { id: "files", label: "发文件" },
  { id: "drive", label: "共享文件夹" },
  { id: "serve", label: "端口映射" },
  { id: "tools", label: "诊断与中继" },
  { id: "profiles", label: "账号切换" },
  { id: "cloud", label: "云端 API" },
  { id: "account", label: "账号" },
  { id: "about", label: "关于" },
];

export function AppShell({
  page,
  onPage,
  pending,
  footer,
  children,
}: {
  page: PageId;
  onPage: (p: PageId) => void;
  pending?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="@container/app flex min-h-dvh app-surface">
      <aside className="sticky top-0 flex h-dvh w-56 shrink-0 flex-col border-r border-border/70 bg-card/80 px-3 py-4 backdrop-blur-md supports-backdrop-filter:bg-card/70">
        <div className="mb-5 flex items-start justify-between gap-2 px-2">
          <div>
            <div className="text-[1.15rem] font-semibold tracking-tight">TailCN</div>
            <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
              Tailscale 中文工作台
            </p>
          </div>
          <ThemeToggle />
        </div>
        <nav
          className="flex flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain"
          aria-label="主导航"
        >
          {NAV.map((item) => {
            const active = page === item.id;
            return (
              <Button
                key={item.id}
                type="button"
                variant={active ? "secondary" : "ghost"}
                aria-current={active ? "page" : undefined}
                onClick={() => onPage(item.id)}
                className={cn(
                  "h-auto w-full justify-start gap-2.5 px-2 py-1.5 font-normal motion-safe:active:scale-[0.98]",
                  active
                    ? "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground shadow-sm"
                    : "text-foreground/85",
                )}
              >
                <NavItemIcon id={item.id} active={active} />
                {item.label}
              </Button>
            );
          })}
        </nav>
        <div className="mt-3 space-y-2 border-t border-border/60 px-2 pt-3">
          {footer}
          <p className="text-[10px] leading-relaxed text-muted-foreground">
            关闭窗口后仍在托盘运行
          </p>
        </div>
      </aside>
      <main
        className={cn(
          "min-w-0 flex-1 overflow-auto p-5 @md/app:p-6 @3xl/app:p-8",
          pending && "opacity-80 transition-opacity",
        )}
        aria-busy={pending || undefined}
      >
        <div key={page} className="motion-safe:animate-slide-up">
          {children}
        </div>
      </main>
    </div>
  );
}

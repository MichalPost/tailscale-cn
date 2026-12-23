import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NavItemIcon } from "@/components/nav-icons";
import type { PageId } from "@/lib/pages";
import { cn } from "@/lib/utils";

export type { PageId };

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ id: PageId; label: string; badge?: string }>;
}> = [
  {
    title: "核心组网",
    items: [
      { id: "overview", label: "总览" },
      { id: "devices", label: "设备" },
      { id: "exit", label: "出口节点" },
      { id: "network", label: "网络" },
    ],
  },
  {
    title: "传输与服务",
    items: [
      { id: "files", label: "文件传输" },
      { id: "drive", label: "共享文件夹" },
      { id: "serve", label: "服务分享" },
      { id: "tools", label: "诊断与中继" },
    ],
  },
  {
    title: "身份与云端",
    items: [
      { id: "cloud", label: "云端管理" },
      { id: "account", label: "账号" },
      { id: "profiles", label: "账号切换" },
    ],
  },
  {
    title: "系统",
    items: [
      { id: "prefs", label: "偏好设置" },
      { id: "about", label: "关于" },
    ],
  },
];

export function AppShell({
  page,
  onPage,
  onPrefetch,
  pending,
  footer,
  children,
}: {
  page: PageId;
  onPage: (p: PageId) => void;
  onPrefetch?: (p: PageId) => void;
  pending?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="@container/app flex min-h-dvh app-surface">
      <aside className="sticky top-0 flex h-dvh w-52 shrink-0 flex-col border-r border-border bg-sidebar px-2.5 py-3.5 text-sidebar-foreground">
        <div className="mb-3.5 flex items-center justify-between gap-2 px-2">
          <div className="flex items-center gap-2">
            <span
              className="flex size-6 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground shadow-2xs"
              aria-hidden
            >
              T
            </span>
            <div>
              <div className="text-sm leading-none font-semibold tracking-tight text-foreground">
                TailCN
              </div>
              <p className="mt-1 text-[11px] leading-none text-muted-foreground">
                中文组网控制台
              </p>
            </div>
          </div>
          <ThemeToggle />
        </div>

        <nav
          className="flex flex-1 flex-col gap-3 overflow-y-auto overscroll-contain pr-0.5"
          aria-label="主导航"
        >
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-0.5">
              <div className="px-2 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground/85">
                {group.title}
              </div>
              {group.items.map((item) => {
                const active = page === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onMouseEnter={() => onPrefetch?.(item.id)}
                    onFocus={() => onPrefetch?.(item.id)}
                    onClick={() => onPage(item.id)}
                    className={cn(
                      "group/nav relative flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-left text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                      active
                        ? "bg-accent font-semibold text-accent-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-primary"
                        : "font-medium text-foreground/80 hover:bg-muted/70 hover:text-foreground",
                    )}
                  >
                    <NavItemIcon id={item.id} active={active} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="mt-2.5 space-y-1.5 border-t border-border/80 px-2 pt-2.5">
          {footer}
          <p className="text-[11px] leading-snug text-muted-foreground">
            关窗后驻留系统托盘运行
          </p>
        </div>
      </aside>

      <main
        className={cn(
          "min-w-0 flex-1 overflow-y-auto px-5 py-5 @md/app:px-7 @3xl/app:px-9",
          pending && "opacity-85 transition-opacity",
        )}
        aria-busy={pending || undefined}
      >
        {children}
      </main>
    </div>
  );
}

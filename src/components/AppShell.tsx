import { useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
} from "lucide-react";
import { SurfaceAction } from "@/components/console/ActionPrimitives";
import { NavItemIcon } from "@/components/nav-icons";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Hint } from "@/components/ui/tooltip";
import type { PageId } from "@/lib/pages";
import { formatRateBps } from "@/lib/telemetry";
import { cn } from "@/lib/utils";

export type { PageId };

export const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ id: PageId; label: string }>;
}> = [
  {
    title: "核心组网",
    items: [
      { id: "overview", label: "总览仪表盘" },
      { id: "topology", label: "拓扑雷达" },
      { id: "devices", label: "网络设备" },
      { id: "exit", label: "出口节点" },
      { id: "network", label: "网络与 DNS" },
    ],
  },
  {
    title: "传输与服务",
    items: [
      { id: "files", label: "文件快传" },
      { id: "drive", label: "共享网盘" },
      { id: "serve", label: "服务暴露" },
      { id: "tools", label: "网络体检医生" },
    ],
  },
  {
    title: "身份与云端",
    items: [
      { id: "cloud", label: "云端管理" },
      { id: "account", label: "账号与验证" },
      { id: "profiles", label: "多账号切换" },
    ],
  },
  {
    title: "系统",
    items: [
      { id: "prefs", label: "偏好与主题" },
      { id: "about", label: "关于 TailCN" },
    ],
  },
];

function findPageLabel(page: PageId): string {
  for (const g of NAV_GROUPS) {
    const hit = g.items.find((i) => i.id === page);
    if (hit) return hit.label;
  }
  return "总览仪表盘";
}

function SidebarNavList({
  page,
  collapsed,
  waitingFilesCount = 0,
  healthAlertsCount = 0,
  onPage,
  onPrefetch,
}: {
  page: PageId;
  collapsed: boolean;
  waitingFilesCount?: number;
  healthAlertsCount?: number;
  onPage: (p: PageId) => void;
  onPrefetch?: (p: PageId) => void;
}) {
  return (
    <nav className="flex flex-col gap-3 py-0.5" aria-label="主导航">
      {NAV_GROUPS.map((group) => (
        <div key={group.title} className="space-y-0.5">
          {!collapsed ? (
            <div className="px-2.5 pb-1 text-[11px] leading-snug font-medium tracking-wide text-muted-foreground/85">
              {group.title}
            </div>
          ) : null}
          {group.items.map((item) => {
            const active = page === item.id;
            const badgeNum =
              item.id === "files" && waitingFilesCount > 0
                ? waitingFilesCount
                : item.id === "tools" && healthAlertsCount > 0
                  ? healthAlertsCount
                  : 0;
            const btn = (
              <SurfaceAction
                key={item.id}
                aria-current={active ? "page" : undefined}
                aria-label={collapsed ? item.label : undefined}
                onMouseEnter={() => onPrefetch?.(item.id)}
                onFocus={() => onPrefetch?.(item.id)}
                onClick={() => onPage(item.id)}
                className={cn(
                  "group/nav relative flex min-h-8.5 w-full items-center rounded-md text-left text-xs leading-snug transition-colors",
                  collapsed
                    ? "justify-center px-1.5 py-2"
                    : "justify-between gap-2 px-2.5 py-1.5",
                  active
                    ? "bg-accent font-semibold text-accent-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-primary"
                    : "font-medium text-foreground/85 hover:bg-muted/70 hover:text-foreground",
                )}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <NavItemIcon id={item.id} active={active} />
                  {!collapsed ? (
                    <span className="truncate">{item.label}</span>
                  ) : null}
                </span>
                {!collapsed && badgeNum > 0 ? (
                  <Badge
                    variant={item.id === "tools" ? "warning" : "info"}
                    className="px-1.5 py-0 text-[10px]"
                  >
                    {badgeNum}
                  </Badge>
                ) : null}
                {collapsed && badgeNum > 0 ? (
                  <span
                    className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-warning"
                    aria-hidden
                  />
                ) : null}
              </SurfaceAction>
            );

            return collapsed ? (
              <Hint key={item.id} side="right" content={item.label}>
                {btn}
              </Hint>
            ) : (
              btn
            );
          })}
        </div>
      ))}
    </nav>
  );
}

export function AppShell({
  page,
  onPage,
  onPrefetch,
  onOpenCommand,
  pending,
  rxBps = 0,
  txBps = 0,
  waitingFilesCount = 0,
  healthAlertsCount = 0,
  footer,
  children,
}: {
  page: PageId;
  onPage: (p: PageId) => void;
  onPrefetch?: (p: PageId) => void;
  onOpenCommand?: () => void;
  pending?: boolean;
  rxBps?: number;
  txBps?: number;
  waitingFilesCount?: number;
  healthAlertsCount?: number;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (next: PageId) => {
    setMobileOpen(false);
    onPage(next);
  };

  return (
    <div className="@container/app flex h-dvh w-full flex-col overflow-hidden app-surface md:flex-row">
      {/* 窄屏顶部响应式工具栏 (<768px) */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border bg-sidebar px-3 text-sidebar-foreground md:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="打开导航菜单"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="size-4" />
          </Button>
          <span
            className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground"
            aria-hidden
          >
            T
          </span>
          <span className="truncate text-xs font-semibold text-foreground">
            TailCN · {findPageLabel(page)}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {onOpenCommand ? (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="打开快捷搜索"
              onClick={onOpenCommand}
            >
              <Search className="size-3.5" />
            </Button>
          ) : null}
          <ThemeToggle />
        </div>
      </header>

      {/* 窄屏侧滑抽屉导航 */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="flex flex-col p-3">
          <SheetHeader className="px-2 pt-1 pb-2">
            <SheetTitle className="flex items-center gap-2">
              <span className="flex size-6 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
                T
              </span>
              TailCN 中文组网控制台
            </SheetTitle>
            <SheetDescription>快速切换核心组网与云端管理模块</SheetDescription>
          </SheetHeader>
          <ScrollArea className="min-h-0 flex-1 pr-1">
            <SidebarNavList
              page={page}
              collapsed={false}
              waitingFilesCount={waitingFilesCount}
              healthAlertsCount={healthAlertsCount}
              onPage={handleNav}
              onPrefetch={onPrefetch}
            />
          </ScrollArea>
          {footer ? (
            <div className="border-t border-border/80 px-2 pt-2.5">{footer}</div>
          ) : null}
        </SheetContent>
      </Sheet>

      {/* 桌面端可折叠侧边栏 (≥768px) */}
      <aside
        className={cn(
          "hidden h-dvh shrink-0 flex-col border-r border-border bg-sidebar py-3 text-sidebar-foreground transition-[width] duration-150 md:flex",
          collapsed ? "w-15 px-2" : "w-56 px-2.5",
        )}
      >
        <div
          className={cn(
            "mb-2.5 flex items-center gap-1.5",
            collapsed ? "flex-col justify-center" : "justify-between px-1.5",
          )}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground shadow-2xs"
              aria-hidden
            >
              T
            </span>
            {!collapsed ? (
              <div className="min-w-0">
                <div className="truncate text-sm leading-snug font-semibold tracking-tight text-foreground">
                  TailCN
                </div>
                <p className="truncate text-[11px] leading-snug text-muted-foreground">
                  中文零信任控制台
                </p>
              </div>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <ThemeToggle />
            <Hint
              side="right"
              content={collapsed ? "展开侧边导航栏" : "收起为紧凑图标栏"}
            >
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={collapsed ? "展开侧边导航栏" : "收起侧边导航栏"}
                onClick={() => setCollapsed((v) => !v)}
              >
                {collapsed ? (
                  <PanelLeftOpen className="size-3.5" />
                ) : (
                  <PanelLeftClose className="size-3.5" />
                )}
              </Button>
            </Hint>
          </div>
        </div>

        {onOpenCommand ? (
          <div className={cn("mb-2.5", collapsed ? "px-0.5" : "px-1")}>
            {collapsed ? (
              <Hint side="right" content="快捷搜索与指令 (Ctrl + K)">
                <Button
                  size="icon-sm"
                  variant="outline"
                  className="w-full"
                  aria-label="打开快捷命令面板"
                  onClick={onOpenCommand}
                >
                  <Search className="size-3.5" />
                </Button>
              </Hint>
            ) : (
              <SurfaceAction
                hint="打开全局快捷命令与节点直连面板 (Ctrl + K)"
                onClick={onOpenCommand}
                className="flex min-h-8 w-full items-center justify-between gap-1.5 rounded-md border border-border/80 bg-card/85 px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <Search className="size-3.5 shrink-0" />
                  <span className="truncate">搜索页面 / 设备…</span>
                </span>
                <Kbd>Ctrl K</Kbd>
              </SurfaceAction>
            )}
          </div>
        ) : null}

        <ScrollArea className="min-h-0 flex-1 pr-0.5">
          <SidebarNavList
            page={page}
            collapsed={collapsed}
            waitingFilesCount={waitingFilesCount}
            healthAlertsCount={healthAlertsCount}
            onPage={handleNav}
            onPrefetch={onPrefetch}
          />
        </ScrollArea>

        <div
          className={cn(
            "mt-2 shrink-0 space-y-1.5 border-t border-border/80 pt-2.5",
            collapsed ? "px-0.5 text-center" : "px-2",
          )}
        >
          {!collapsed ? (
            <>
              <div className="flex items-center justify-between rounded-md bg-muted/60 px-2 py-1 text-[11px] tabular-nums">
                <span className="inline-flex items-center gap-1 text-success">
                  <ArrowDown className="size-3" />
                  {formatRateBps(rxBps)}
                </span>
                <span className="inline-flex items-center gap-1 text-info">
                  <ArrowUp className="size-3" />
                  {formatRateBps(txBps)}
                </span>
              </div>
              {footer}
              <p className="text-[11px] leading-snug text-muted-foreground">
                关窗后驻留系统托盘运行
              </p>
            </>
          ) : (
            <Hint side="right" content={`↓ ${formatRateBps(rxBps)} / ↑ ${formatRateBps(txBps)}`}>
              <div className="mx-auto size-2.5 rounded-full bg-success" />
            </Hint>
          )}
        </div>
      </aside>

      {/* 独立滚动的主工作区（带 min-h-0 min-w-0 杜绝任何 Flex 挤压重叠） */}
      <main
        className={cn(
          "min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 lg:px-8",
          pending && "opacity-85 transition-opacity",
        )}
        aria-busy={pending || undefined}
      >
        {children}
      </main>
    </div>
  );
}

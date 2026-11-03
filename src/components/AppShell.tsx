import type { ReactNode } from "react";
import {
  CircleUserRound,
  Cloud,
  FolderKanban,
  FolderOpen,
  Globe2,
  Info,
  Network,
  RadioTower,
  Route,
  Server,
  Settings2,
  Shield,
  UsersRound,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { cn } from "@/lib/utils";

export type PageId =
  | "overview"
  | "devices"
  | "exit"
  | "network"
  | "prefs"
  | "files"
  | "drive"
  | "serve"
  | "tools"
  | "profiles"
  | "cloud"
  | "account"
  | "about";

const NAV: Array<{ id: PageId; label: string; icon: typeof Network }> = [
  { id: "overview", label: "总览", icon: Shield },
  { id: "devices", label: "设备", icon: Network },
  { id: "exit", label: "出口节点", icon: Globe2 },
  { id: "network", label: "网络", icon: Route },
  { id: "prefs", label: "偏好", icon: Settings2 },
  { id: "files", label: "文件传输", icon: FolderOpen },
  { id: "drive", label: "文件夹共享", icon: FolderKanban },
  { id: "serve", label: "服务分享", icon: Server },
  { id: "tools", label: "诊断与中继", icon: RadioTower },
  { id: "profiles", label: "账号切换", icon: UsersRound },
  { id: "cloud", label: "云端管理", icon: Cloud },
  { id: "account", label: "账号", icon: CircleUserRound },
  { id: "about", label: "关于", icon: Info },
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
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => onPage(item.id)}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors motion-safe:transition-transform motion-safe:active:scale-[0.98]",
                  active
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-foreground/90 hover:bg-muted",
                )}
              >
                <Icon className="size-4 opacity-90" />
                {item.label}
              </button>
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

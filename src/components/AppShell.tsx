import {
  CircleUserRound,
  FolderOpen,
  Globe2,
  Info,
  Network,
  RadioTower,
  Route,
  Server,
  Settings2,
  Shield,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type PageId =
  | "overview"
  | "devices"
  | "exit"
  | "network"
  | "prefs"
  | "files"
  | "serve"
  | "tools"
  | "account"
  | "about";

const NAV: Array<{ id: PageId; label: string; icon: typeof Network }> = [
  { id: "overview", label: "总览", icon: Shield },
  { id: "devices", label: "设备", icon: Network },
  { id: "exit", label: "出口节点", icon: Globe2 },
  { id: "network", label: "网络", icon: Route },
  { id: "prefs", label: "偏好", icon: Settings2 },
  { id: "files", label: "文件传输", icon: FolderOpen },
  { id: "serve", label: "Serve / Funnel", icon: Server },
  { id: "tools", label: "诊断 / 中继", icon: RadioTower },
  { id: "account", label: "账号", icon: CircleUserRound },
  { id: "about", label: "关于", icon: Info },
];

export function AppShell({
  page,
  onPage,
  footer,
  children,
}: {
  page: PageId;
  onPage: (p: PageId) => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen bg-[radial-gradient(900px_480px_at_0%_0%,oklch(0.94_0.035_195/0.9),transparent_55%),linear-gradient(165deg,oklch(0.985_0.008_200),oklch(0.965_0.012_210))]">
      <aside className="flex w-56 shrink-0 flex-col border-r border-border/70 bg-card/75 px-3 py-4 backdrop-blur-md">
        <div className="mb-5 px-2">
          <div className="text-[1.15rem] font-semibold tracking-tight">TailCN</div>
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
            Tailscale 中文工作台
          </p>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onPage(item.id)}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors",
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
            官方内核 + 开源中文壳 · 关窗缩到托盘
          </p>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-auto p-5 md:p-6">{children}</main>
    </div>
  );
}

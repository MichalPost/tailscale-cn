import { memo, useEffect, useMemo } from "react";
import { Command } from "cmdk";
import {
  Copy,
  Monitor,
  Moon,
  Palette,
  Power,
  RefreshCw,
  Search,
  Stethoscope,
  Sun,
  Terminal,
  Zap,
} from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { NavItemIcon } from "@/components/nav-icons";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import type { PageId } from "@/lib/pages";
import { primaryPeerIp, tsApi, type PeerView } from "@/lib/tailscale";
import { useColorTheme } from "@/lib/theme";

const PAGE_ITEMS: ReadonlyArray<{
  id: PageId;
  label: string;
  keywords: string[];
}> = [
  { id: "overview", label: "总览仪表盘", keywords: ["overview", "home", "总览", "首页", "吞吐"] },
  { id: "direct", label: "直连攻坚（直连检测 & 一键切换直连）", keywords: ["direct", "derp", "punch", "nat", "直连", "中继", "打洞", "对称"] },
  { id: "topology", label: "组网拓扑雷达", keywords: ["topology", "radar", "mesh", "拓扑", "雷达", "后量子", "derp"] },
  { id: "devices", label: "网络设备与快捷直连", keywords: ["devices", "peers", "设备", "节点", "rdp", "ssh", "ping"] },
  { id: "exit", label: "出口节点", keywords: ["exit", "node", "出口", "互联网流量"] },
  { id: "network", label: "网络与组网 DNS", keywords: ["network", "dns", "magicdns", "route", "子网路由", "shields"] },
  { id: "files", label: "文件快传 (Taildrop)", keywords: ["files", "taildrop", "快传", "拖拽", "发送", "收件箱", "zip"] },
  { id: "drive", label: "共享网盘与盘符挂载 (Taildrive)", keywords: ["drive", "webdav", "共享网盘", "挂载", "盘符", "webclient"] },
  { id: "serve", label: "组网服务分享与公网暴露 (Serve / Funnel)", keywords: ["serve", "funnel", "服务分享", "端口扫描", "二维码", "公网暴露"] },
  { id: "tools", label: "网络体检医生 & Tailnet Lock", keywords: ["tools", "doctor", "netcheck", "whois", "lock", "体检", "诊断", "clash"] },
  { id: "cloud", label: "云端管理与访问控制策略工作台", keywords: ["cloud", "acl", "hujson", "api", "oauth", "云端", "访问控制策略", "模拟器"] },
  { id: "account", label: "账号与 Headscale 验证", keywords: ["account", "login", "headscale", "账号", "登录"] },
  { id: "profiles", label: "多账号档案切换", keywords: ["profiles", "switch", "多账号", "档案"] },
  { id: "prefs", label: "偏好设置与外观工作台", keywords: ["prefs", "settings", "theme", "偏好", "快捷键", "服务", "密度"] },
  { id: "about", label: "关于 TailCN", keywords: ["about", "version", "license", "关于", "更新", "版本"] },
];

function cjkAwareFilter(value: string, search: string, keywords?: string[]): number {
  const q = search.trim().toLowerCase();
  if (!q) return 1;
  const hay = `${value} ${(keywords || []).join(" ")}`.toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    if (!hay.includes(tok)) return 0;
  }
  return value.toLowerCase().startsWith(q) ? 1 : 0.85;
}

export const CommandPalette = memo(function CommandPalette({
  open,
  onOpenChange,
  running,
  peers = [],
  onNavigate,
  onInspectPeer,
  onRefresh,
  onToggleConnect,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  running: boolean;
  peers?: ReadonlyArray<PeerView>;
  onNavigate: (page: PageId) => void;
  onInspectPeer?: (peer: PeerView) => void;
  onRefresh: () => void;
  onToggleConnect: () => void;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const { colorTheme, setColorTheme, themes } = useColorTheme();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  // 面板关闭时零节点过滤与零 VNode 构造开销
  const onlinePeers = useMemo(
    () => (open ? peers.filter((p) => p.online).slice(0, 25) : []),
    [open, peers],
  );

  const runAndClose = (fn: () => void) => {
    fn();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent hideClose className="max-w-lg gap-0 overflow-hidden p-0">
        <DialogHeader className="sr-only">
          <DialogTitle>全局快捷命令与节点直连面板</DialogTitle>
          <DialogDescription>
            使用上下方向键与回车快速跳转页面、打洞切直连、连接节点或切换主题
          </DialogDescription>
        </DialogHeader>

        {open ? (
          <Command
            label="全局快捷命令面板"
            loop
            filter={cjkAwareFilter}
            className="flex w-full flex-col overflow-hidden bg-popover text-popover-foreground"
          >
            <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
              <Search className="size-4 shrink-0 text-muted-foreground" />
              <Command.Input
                autoFocus
                placeholder="搜索页面、打洞切直连、在线设备 IP、RDP/SSH 或色彩主题…"
                className="h-7 w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground outline-none"
              />
              <Kbd>ESC</Kbd>
            </div>

            <Command.List className="max-h-92 overflow-x-hidden overflow-y-auto p-2 outline-none">
              <Command.Empty className="py-8 text-center text-xs text-muted-foreground">
                未找到匹配的页面、设备或指令
              </Command.Empty>

              <Command.Group
                heading="快捷控制"
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground"
              >
                <Command.Item
                  value={running ? "断开本机组网连接" : "立即连接到组网"}
                  keywords={["connect", "disconnect", "连接", "断开", "开关"]}
                  onSelect={() => runAndClose(onToggleConnect)}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs select-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
                >
                  <span className="flex items-center gap-2.5 font-medium">
                    <Power className="size-3.5 text-primary" />
                    {running ? "断开本机组网连接" : "立即连接到组网"}
                  </span>
                  <Badge variant={running ? "success" : "neutral"}>
                    {running ? "运行中" : "未连接"}
                  </Badge>
                </Command.Item>

                <Command.Item
                  value="一键全网打洞切换直连"
                  keywords={["direct", "derp", "punch", "直连", "打洞", "中继"]}
                  onSelect={() =>
                    runAndClose(() => {
                      onNavigate("direct");
                      toast.message("正在对全部中继节点执行并发 Disco 打洞升级…");
                      tsApi
                        .batchUpgradeDirect()
                        .then((rep) => {
                          toast.success(
                            `批量打洞完成：尝试 ${rep.totalAttempted} 台，成功直连 ${rep.upgradedCount} 台`,
                          );
                          onRefresh();
                        })
                        .catch((e) =>
                          toast.error(e instanceof Error ? e.message : String(e)),
                        );
                    })
                  }
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs select-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
                >
                  <span className="flex items-center gap-2.5 font-medium">
                    <Zap className="size-3.5 text-warning" />
                    一键全网打洞切换直连（消除 DERP 中继高延迟）
                  </span>
                  <Badge variant="warning">直连攻坚</Badge>
                </Command.Item>

                <Command.Item
                  value="立即刷新组网状态与吞吐遥测"
                  keywords={["refresh", "reload", "刷新", "状态"]}
                  onSelect={() => runAndClose(onRefresh)}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs select-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
                >
                  <span className="flex items-center gap-2.5 font-medium">
                    <RefreshCw className="size-3.5 text-primary" />
                    立即刷新组网状态与吞吐遥测
                  </span>
                </Command.Item>

                <Command.Item
                  value="运行 9 项系统与网络冲突体检"
                  keywords={["doctor", "体检", "诊断", "clash", "fake-ip"]}
                  onSelect={() => runAndClose(() => onNavigate("tools"))}
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs select-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
                >
                  <span className="flex items-center gap-2.5 font-medium">
                    <Stethoscope className="size-3.5 text-primary" />
                    运行 9 项系统与网络冲突体检 (Doctor)
                  </span>
                  <Badge variant="info">诊断</Badge>
                </Command.Item>
              </Command.Group>

              {onlinePeers.length > 0 ? (
                <>
                  <Command.Separator className="my-1.5 h-px bg-border/70" />
                  <Command.Group
                    heading={`在线节点快捷操作 (${onlinePeers.length})`}
                    className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground"
                  >
                    {onlinePeers.map((peer) => {
                      const ip = primaryPeerIp(peer);
                      const name = peer.hostname || peer.dnsName || ip;
                      const isWin = peer.os.toLowerCase().includes("windows");
                      return (
                        <div key={peer.id}>
                          <Command.Item
                            value={`节点透视 ${name} ${ip}`}
                            keywords={[name, ip, peer.os, "peer", "节点", "复制"]}
                            onSelect={() =>
                              runAndClose(() => {
                                if (onInspectPeer) {
                                  onInspectPeer(peer);
                                } else if (ip) {
                                  void navigator.clipboard.writeText(ip);
                                  toast.success(`已复制 ${name} 的组网 IP：${ip}`);
                                }
                              })
                            }
                            className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs select-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <Copy className="size-3.5 shrink-0 text-success" />
                              <span className="truncate font-medium">{name}</span>
                              <span className="font-mono text-[11px] text-muted-foreground">
                                {ip}
                              </span>
                            </span>
                            <Badge variant="outline">{peer.os || "在线"}</Badge>
                          </Command.Item>

                          {ip && isWin ? (
                            <Command.Item
                              value={`RDP 远程桌面连接 ${name} ${ip}`}
                              keywords={["rdp", "mstsc", "远程桌面", name, ip]}
                              onSelect={() =>
                                runAndClose(() => {
                                  tsApi
                                    .quickConnect("rdp", ip)
                                    .then((m) => toast.success(m))
                                    .catch((e) =>
                                      toast.error(
                                        e instanceof Error ? e.message : String(e),
                                      ),
                                    );
                                })
                              }
                              className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs select-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
                            >
                              <span className="flex items-center gap-2">
                                <Monitor className="size-3.5 text-info" />
                                <span>RDP 远程桌面直连：{name}</span>
                              </span>
                              <span className="font-mono text-[11px] text-muted-foreground">
                                mstsc /v:{ip}
                              </span>
                            </Command.Item>
                          ) : null}

                          {ip && (peer.sshEnabled || !isWin) ? (
                            <Command.Item
                              value={`SSH 终端直连 ${name} ${ip}`}
                              keywords={["ssh", "terminal", "终端", name, ip]}
                              onSelect={() =>
                                runAndClose(() => {
                                  tsApi
                                    .quickConnect("ssh", ip)
                                    .then((m) => toast.success(m))
                                    .catch((e) =>
                                      toast.error(
                                        e instanceof Error ? e.message : String(e),
                                      ),
                                    );
                                })
                              }
                              className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs select-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
                            >
                              <span className="flex items-center gap-2">
                                <Terminal className="size-3.5 text-primary" />
                                <span>SSH 终端直连：{name}</span>
                              </span>
                              <span className="font-mono text-[11px] text-muted-foreground">
                                ssh {ip}
                              </span>
                            </Command.Item>
                          ) : null}
                        </div>
                      );
                    })}
                  </Command.Group>
                </>
              ) : null}

              <Command.Separator className="my-1.5 h-px bg-border/70" />
              <Command.Group
                heading="页面导航 (15 模块)"
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground"
              >
                {PAGE_ITEMS.map((p) => (
                  <Command.Item
                    key={p.id}
                    value={p.label}
                    keywords={p.keywords}
                    onSelect={() => runAndClose(() => onNavigate(p.id))}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs select-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
                  >
                    <span className="flex items-center gap-2.5 font-medium">
                      <NavItemIcon id={p.id} active={false} />
                      {p.label}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>

              <Command.Separator className="my-1.5 h-px bg-border/70" />
              <Command.Group
                heading="外观与 8 款 OKLCH 主题"
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground"
              >
                <Command.Item
                  value={
                    resolvedTheme === "dark"
                      ? "切换至浅色外观模式"
                      : "切换至深色外观模式"
                  }
                  keywords={["dark", "light", "mode", "深色", "浅色", "夜间"]}
                  onSelect={() =>
                    runAndClose(() =>
                      setTheme(resolvedTheme === "dark" ? "light" : "dark"),
                    )
                  }
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs select-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
                >
                  <span className="flex items-center gap-2.5 font-medium">
                    {resolvedTheme === "dark" ? (
                      <Sun className="size-3.5 text-primary" />
                    ) : (
                      <Moon className="size-3.5 text-primary" />
                    )}
                    {resolvedTheme === "dark"
                      ? "切换至浅色外观模式"
                      : "切换至深色外观模式"}
                  </span>
                </Command.Item>

                {themes.map((t) => (
                  <Command.Item
                    key={t.id}
                    value={`色彩主题 ${t.name} ${t.subtitle}`}
                    keywords={["theme", "color", "主题", "配色", t.id, t.name]}
                    onSelect={() => runAndClose(() => setColorTheme(t.id))}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs select-none data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground"
                  >
                    <span className="flex items-center gap-2.5 font-medium">
                      <Palette className="size-3.5 text-primary" />
                      <span>
                        色彩主题：{t.name}（{t.subtitle}）
                      </span>
                    </span>
                    {colorTheme === t.id ? (
                      <Badge variant="info">当前</Badge>
                    ) : null}
                  </Command.Item>
                ))}
              </Command.Group>
            </Command.List>
          </Command>
        ) : null}
      </DialogContent>
    </Dialog>
  );
});

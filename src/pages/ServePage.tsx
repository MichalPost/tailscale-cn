import { useCallback, useEffect, useState } from "react";
import { FolderOpen, Globe, Lock, Plus, RefreshCw, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
import { SegmentedControl } from "@/components/console/SegmentedControl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getServeNames, pickDirectory, setServeName } from "@/lib/desktop";
import type { ServeStatusView, StatusView } from "@/lib/tailscale";
import { ServeMappingList } from "@/pages/serve/ServeMappingList";

type ScopeMode = "serve" | "funnel";
type ProtoMode = "https" | "http" | "tcp";

const SCOPE_OPTIONS: ReadonlyArray<{ value: ScopeMode; label: string }> = [
  { value: "serve", label: "仅组网访问 (Serve)" },
  { value: "funnel", label: "公网暴露 (Funnel)" },
];

const PROTO_OPTIONS: ReadonlyArray<{ value: ProtoMode; label: string }> = [
  { value: "https", label: "HTTPS (自动 TLS 证书)" },
  { value: "http", label: "HTTP (明文内网)" },
  { value: "tcp", label: "TCP 端口直通" },
];

const FUNNEL_PORTS = ["443", "8443", "10000"] as const;

export function ServePage({
  status,
  busy,
  onRefresh,
  onPublish,
  onRemove,
  onReset,
}: {
  status: StatusView | null;
  busy: boolean;
  onRefresh: () => Promise<ServeStatusView>;
  onPublish: (
    target: string,
    path: string,
    funnel: boolean,
    listenPort?: string,
    protocol?: string,
  ) => Promise<unknown>;
  onRemove: (
    listenPort: string,
    protocol: string,
    path: string,
    funnel: boolean,
  ) => Promise<unknown>;
  onReset: (funnel: boolean) => Promise<unknown>;
}) {
  const [view, setView] = useState<ServeStatusView | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  const [scope, setScope] = useState<ScopeMode>("serve");
  const [protocol, setProtocol] = useState<ProtoMode>("https");
  const [listenPort, setListenPort] = useState("443");
  const [mountPath, setMountPath] = useState("/");
  const [target, setTarget] = useState("3000");

  const isFunnel = scope === "funnel";

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [s, aliasMap] = await Promise.all([
        onRefresh(),
        getServeNames(),
      ]);
      setView(s);
      setNames(aliasMap);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [onRefresh]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const handleScopeChange = (next: ScopeMode) => {
    setScope(next);
    if (next === "funnel") {
      if (protocol === "http") setProtocol("https");
      if (!FUNNEL_PORTS.includes(listenPort as (typeof FUNNEL_PORTS)[number])) {
        setListenPort("443");
      }
    }
  };

  const handleProtocolChange = (next: ProtoMode) => {
    if (isFunnel && next === "http") {
      toast.error("公网暴露 (Funnel) 强制加密传输，仅支持 HTTPS 或 TLS/TCP");
      return;
    }
    setProtocol(next);
    if (next === "http" && listenPort === "443") setListenPort("80");
    if (next === "https" && listenPort === "80") setListenPort("443");
  };

  const portNum = Number(listenPort.trim());
  const portInvalid =
    !Number.isInteger(portNum) ||
    portNum < 1 ||
    portNum > 65535 ||
    (isFunnel &&
      !FUNNEL_PORTS.includes(listenPort.trim() as (typeof FUNNEL_PORTS)[number]));

  const handleCreate = async () => {
    const cleanTarget = target.trim();
    if (!cleanTarget) {
      toast.error("请填写本机目标端口、URL 或静态文件夹路径");
      return;
    }
    if (portInvalid) {
      toast.error(
        isFunnel
          ? "公网暴露 (Funnel) 外部端口仅允许 443、8443 或 10000"
          : "请输入 1–65535 之间的合法监听端口",
      );
      return;
    }
    try {
      await onPublish(
        cleanTarget,
        protocol === "tcp" ? "/" : mountPath.trim() || "/",
        isFunnel,
        listenPort.trim(),
        protocol,
      );
      await reload();
    } catch {
      /* 错误已由 App runAction 捕获并格式化展示 */
    }
  };

  const previewHost =
    status?.selfDns?.replace(/\.$/, "") ||
    (status?.selfHost && status?.magicDnsSuffix
      ? `${status.selfHost}.${status.magicDnsSuffix}`
      : "<本机 MagicDNS 域名>");

  return (
    <PageContainer>
      <PageHeader
        title="服务暴露"
        badge={
          <Badge variant={isFunnel ? "warning" : "info"}>
            {isFunnel ? "公网暴露 (Funnel)" : "组网服务分享 (Serve)"}
          </Badge>
        }
        description="将本机正在运行的 Web 应用、API 端口或本地静态目录反向代理至组网域名（自动签发 Let's Encrypt HTTPS 证书），或按需开启公网暴露。"
        actions={
          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={loading}
            onClick={() => void reload()}
          >
            <RefreshCw />
            刷新规则
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>新建反向代理 / 端口转发</CardTitle>
              <CardDescription>
                底层使用 <code className="font-mono">--bg --set-path</code> 后台持久化运行，关闭客户端窗口后依然在线。
              </CardDescription>
            </div>
            <SegmentedControl
              ariaLabel="暴露范围"
              value={scope}
              options={SCOPE_OPTIONS}
              onChange={handleScopeChange}
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {isFunnel ? (
            <div className="flex items-start gap-2.5 rounded-md border border-warning/40 bg-warning-subtle/50 px-3 py-2.5 text-xs text-warning-subtle-foreground">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
              <div className="space-y-0.5 leading-relaxed">
                <p className="font-semibold">公网暴露安全提示</p>
                <p>
                  开启 Funnel 后，互联网上任何知道{" "}
                  <code className="font-mono">{previewHost}</code>{" "}
                  的人均可直接访问该本地目标。外部端口仅支持 443 / 8443 / 10000，且须在云端开启 HTTPS 证书与{" "}
                  <code className="font-mono">funnel</code> 节点属性。
                </p>
              </div>
            </div>
          ) : null}

          <div className="grid gap-3 @md/page:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs">监听协议</Label>
              <Select
                value={protocol}
                onValueChange={(v) => handleProtocolChange(v as ProtoMode)}
              >
                <SelectTrigger className="w-full text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROTO_OPTIONS.map((opt) => (
                    <SelectItem
                      key={opt.value}
                      value={opt.value}
                      disabled={isFunnel && opt.value === "http"}
                    >
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="serve-listen-port" className="text-xs">
                外部监听端口 {isFunnel ? "(仅限 443/8443/10000)" : ""}
              </Label>
              {isFunnel ? (
                <Select value={listenPort} onValueChange={setListenPort}>
                  <SelectTrigger id="serve-listen-port" className="w-full font-mono text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FUNNEL_PORTS.map((p) => (
                      <SelectItem key={p} value={p} className="font-mono">
                        {p}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id="serve-listen-port"
                  className="font-mono text-xs"
                  value={listenPort}
                  aria-invalid={portInvalid}
                  placeholder="443"
                  onChange={(e) => setListenPort(e.target.value)}
                />
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="serve-mount-path" className="text-xs">
                URL 挂载路径 {protocol === "tcp" ? "(TCP 模式不适用)" : ""}
              </Label>
              <Input
                id="serve-mount-path"
                className="font-mono text-xs"
                disabled={protocol === "tcp"}
                value={protocol === "tcp" ? "/" : mountPath}
                placeholder="/ 或 /api"
                onChange={(e) => setMountPath(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="serve-target" className="text-xs">
              本机转发目标（本地端口号、http://127.0.0.1:端口 或本地文件夹绝对路径）
            </Label>
            <div className="flex flex-wrap gap-2">
              <Input
                id="serve-target"
                className="min-w-60 flex-1 font-mono text-xs"
                placeholder="例如 3000、http://127.0.0.1:8080 或 D:\Site\dist"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleCreate();
                }}
              />
              {protocol !== "tcp" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      const dir = await pickDirectory("选择要静态托管的本地文件夹");
                      if (dir) setTarget(dir);
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : String(e));
                    }
                  }}
                >
                  <FolderOpen />
                  选静态目录
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                disabled={busy || !target.trim() || portInvalid}
                onClick={() => void handleCreate()}
              >
                {isFunnel ? <Globe /> : <Lock />}
                <Plus />
                发布映射
              </Button>
            </div>
          </div>

          <div className="rounded-md border border-border/70 bg-muted/30 px-3 py-2 font-mono text-[11px] text-muted-foreground">
            预计访问入口：{" "}
            <span className="text-foreground">
              {protocol}://{previewHost}
              {(protocol === "https" && listenPort === "443") ||
              (protocol === "http" && listenPort === "80")
                ? ""
                : `:${listenPort || "443"}`}
              {protocol === "tcp"
                ? ""
                : mountPath.startsWith("/")
                  ? mountPath
                  : `/${mountPath}`}
            </span>{" "}
            → <span className="text-foreground">{target || "..."}</span>
          </div>
        </CardContent>
      </Card>

      <ServeMappingList
        view={view}
        names={names}
        busy={busy}
        onSaveName={async (id, alias) => {
          await setServeName(id, alias);
          setNames(await getServeNames());
          toast.success("已更新映射备注名");
        }}
        onRemove={async (lp, proto, p, fn) => {
          await onRemove(lp, proto, p, fn);
          await reload();
        }}
        onReset={async (fn) => {
          await onReset(fn);
          await reload();
        }}
      />
    </PageContainer>
  );
}

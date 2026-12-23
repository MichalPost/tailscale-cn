import { useCallback, useEffect, useState } from "react";
import {
  FolderOpen,
  Globe,
  Lock,
  Plus,
  Radar,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { SurfaceAction } from "@/components/console/ActionPrimitives";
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
import { InlineCode } from "@/components/ui/code";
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
import {
  tsApi,
  type LocalPortInfo,
  type ServeStatusView,
  type StatusView,
} from "@/lib/tailscale";
import { ServeTargetSchema, validateField } from "@/lib/validators";
import { ServeMappingList } from "@/pages/serve/ServeMappingList";
import { ServePresetsBar } from "@/pages/serve/ServePresetsBar";

type ScopeMode = "serve" | "funnel";
type ProtoMode = "https" | "http" | "tcp";

const SCOPE_OPTIONS: ReadonlyArray<{ value: ScopeMode; label: string }> = [
  { value: "serve", label: "组网服务分享 (Serve)" },
  { value: "funnel", label: "公网暴露 (Funnel)" },
];

const PROTO_OPTIONS: ReadonlyArray<{ value: ProtoMode; label: string }> = [
  { value: "https", label: "HTTPS (自动 TLS 证书)" },
  { value: "http", label: "HTTP (明文组网)" },
  { value: "tcp", label: "TCP 端口转发" },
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
  const [localPorts, setLocalPorts] = useState<LocalPortInfo[]>([]);
  const [scanningPorts, setScanningPorts] = useState(false);
  const [loading, setLoading] = useState(false);

  const [scope, setScope] = useState<ScopeMode>("serve");
  const [protocol, setProtocol] = useState<ProtoMode>("https");
  const [listenPort, setListenPort] = useState("443");
  const [mountPath, setMountPath] = useState("/");
  const [target, setTarget] = useState("3000");

  const isFunnel = scope === "funnel";

  const scanPorts = useCallback(async () => {
    setScanningPorts(true);
    try {
      const list = await tsApi.scanLocalPorts();
      setLocalPorts(list);
    } catch {
      /* ignore non-critical scan error */
    } finally {
      setScanningPorts(false);
    }
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [s, aliasMap] = await Promise.all([onRefresh(), getServeNames()]);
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
    void scanPorts();
  }, [reload, scanPorts]);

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

  const targetErr = target.trim()
    ? validateField(ServeTargetSchema, target)
    : null;

  const handleCreate = async () => {
    const cleanTarget = target.trim();
    if (!cleanTarget || targetErr) {
      toast.error(targetErr || "请填写本机目标端口、URL 或静态文件夹路径");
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
      /* handled by runAction */
    }
  };

  const previewHost =
    status?.selfDns?.replace(/\.$/, "") ||
    (status?.selfHost && status?.magicDnsSuffix
      ? `${status.selfHost}.${status.magicDnsSuffix}`
      : "<本机组网 DNS 域名>");

  return (
    <PageContainer>
      <PageHeader
        title="组网服务分享 (Serve / Funnel)"
        badge={
          <Badge variant={isFunnel ? "warning" : "info"}>
            {isFunnel ? "公网暴露 (Funnel)" : "组网服务分享 (Serve)"}
          </Badge>
        }
        description="自动扫描本机正在运行的 Web / AI / 开发端口，一键挂载至自动签发 HTTPS 证书的组网域名，并支持手机扫码直达与实时连通探测。"
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              loading={scanningPorts}
              onClick={() => void scanPorts()}
            >
              <Radar />
              扫描本机端口
            </Button>
            <Button
              size="sm"
              variant="outline"
              loading={loading}
              onClick={() => void reload()}
            >
              <RefreshCw />
              刷新规则
            </Button>
          </>
        }
      />

      <Card elevated>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <CardTitle>新建反向代理 / 端口映射</CardTitle>
              <CardDescription>
                底层使用 <InlineCode>--bg --set-path</InlineCode>{" "}
                组网服务常驻托管，关闭窗口依然在线。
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
          <ServePresetsBar
            currentTarget={target}
            onApplyPreset={(p) => {
              setTarget(p.port);
              setMountPath(p.path);
            }}
          />

          {localPorts.length > 0 ? (
            <div className="space-y-1.5 rounded-lg border border-border bg-muted/30 p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground">
                  实测本机活跃监听端口（点击一键填入）
                </span>
                <Badge variant="neutral">{localPorts.length} 个活跃端口</Badge>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {localPorts.slice(0, 14).map((lp) => {
                  const selected = target.trim() === String(lp.port);
                  return (
                    <SurfaceAction
                      key={lp.port}
                      hint={`${lp.processName || "本地进程"} · 监听 ${lp.bindAddr}:${lp.port}`}
                      onClick={() => setTarget(String(lp.port))}
                      className={
                        selected
                          ? "inline-flex items-center gap-1.5 rounded-md border border-primary bg-accent px-2.5 py-1 text-xs font-semibold text-accent-foreground"
                          : "inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs text-foreground transition-colors hover:border-primary/40 hover:bg-muted"
                      }
                    >
                      <span className="font-mono font-semibold text-primary">
                        :{lp.port}
                      </span>
                      <span className="text-muted-foreground">{lp.hint}</span>
                    </SurfaceAction>
                  );
                })}
              </div>
            </div>
          ) : null}

          {isFunnel ? (
            <div className="flex items-start gap-2.5 rounded-md border border-warning/40 bg-warning-subtle/50 px-3 py-2.5 text-xs text-warning-subtle-foreground">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
              <div className="space-y-0.5 leading-relaxed">
                <p className="font-semibold">公网暴露 (Funnel) 安全提示</p>
                <p>
                  开启公网暴露后，互联网上任何知道 <InlineCode>{previewHost}</InlineCode>{" "}
                  的用户均可直接访问该服务。外部端口仅限 443 / 8443 / 10000，且须在云端访问控制策略中授予{" "}
                  <InlineCode>funnel</InlineCode> 节点属性。
                </p>
              </div>
            </div>
          ) : null}

          <div className="grid gap-3 @xl/page:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs">监听协议</Label>
              <Select
                value={protocol}
                onValueChange={(v: string) =>
                  handleProtocolChange(v as ProtoMode)
                }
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
                外部监听端口 {isFunnel ? "(443 / 8443 / 10000)" : ""}
              </Label>
              {isFunnel ? (
                <Select value={listenPort} onValueChange={setListenPort}>
                  <SelectTrigger
                    id="serve-listen-port"
                    className="w-full font-mono text-xs"
                  >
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
                URL 挂载路径 {protocol === "tcp" ? "(TCP 不适用)" : ""}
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
              本机转发目标（本地端口号、http://127.0.0.1:端口 或静态文件夹路径）
            </Label>
            <div className="flex flex-wrap gap-2">
              <Input
                id="serve-target"
                className="min-w-52 flex-1 font-mono text-xs"
                placeholder="例如 3000、http://127.0.0.1:11434 或 D:\Site\dist"
                value={target}
                aria-invalid={Boolean(targetErr)}
                onChange={(e) => setTarget(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleCreate();
                }}
              />
              {protocol !== "tcp" ? (
                <Button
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
                size="sm"
                disabled={busy || !target.trim() || portInvalid || Boolean(targetErr)}
                onClick={() => void handleCreate()}
              >
                {isFunnel ? <Globe /> : <Lock />}
                <Plus />
                发布映射
              </Button>
            </div>
            {targetErr ? (
              <p className="text-xs text-destructive">{targetErr}</p>
            ) : null}
          </div>

          <div className="rounded-md border border-border/70 bg-muted/30 px-3 py-2 font-mono text-[11px] text-muted-foreground break-all">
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
        onSaveName={async (id: string, alias: string) => {
          await setServeName(id, alias);
          setNames(await getServeNames());
          toast.success("已更新映射备注名");
        }}
        onRemove={async (
          lp: string,
          proto: string,
          p: string,
          fn: boolean,
        ) => {
          await onRemove(lp, proto, p, fn);
          await reload();
        }}
        onReset={async (fn: boolean) => {
          await onReset(fn);
          await reload();
        }}
      />
    </PageContainer>
  );
}

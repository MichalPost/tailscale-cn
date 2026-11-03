import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  Copy,
  ExternalLink,
  Globe2,
  Loader2,
  Plus,
  RefreshCw,
  Server,
  Trash2,
} from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";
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
import { Switch } from "@/components/ui/switch";
import { getServeNames, setServeName } from "@/lib/desktop";
import { segmentedClass } from "@/lib/segmented";
import type {
  ServeMappingView,
  ServeStatusView,
  StatusView,
} from "@/lib/tailscale";
import { cn } from "@/lib/utils";

/**
 * Serve / Funnel UI modeled after common「端口映射」lists:
 * name · local port · target · status · actions — but for Tailscale Serve.
 */
export function ServePage({
  status: netStatus,
  busy,
  onRefresh,
  onPublish,
  onReset,
}: {
  status: StatusView | null;
  busy: boolean;
  onRefresh: () => Promise<ServeStatusView>;
  onPublish: (target: string, path: string, funnel: boolean) => Promise<unknown>;
  onReset: (funnel: boolean) => Promise<unknown>;
}) {
  const [serve, setServe] = useState<ServeStatusView | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [localPort, setLocalPort] = useState("5173");
  const [targetHost, setTargetHost] = useState("127.0.0.1");
  const [targetPort, setTargetPort] = useState("5173");
  const [mountPath, setMountPath] = useState("/");
  const [funnel, setFunnel] = useState(false);
  const [loading, setLoading] = useState(false);

  const connected = netStatus?.backendState === "Running";
  const selfLabel =
    netStatus?.selfHost || netStatus?.selfDns?.split(".")[0] || "本机";

  const load = useCallback(async () => {
    setErr(null);
    setLoading(true);
    try {
      const [st, nm] = await Promise.all([onRefresh(), getServeNames()]);
      setServe(st);
      setNames(nm);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [onRefresh]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => serve?.mappings ?? [], [serve]);

  const syncPorts = (port: string) => {
    setLocalPort(port);
    setTargetPort(port);
  };

  const submit = async () => {
    const lp = localPort.trim();
    const tp = targetPort.trim() || lp;
    const host = targetHost.trim() || "127.0.0.1";
    if (!lp || !/^\d+$/.test(lp)) {
      toast.error("请填写有效的本地端口");
      return;
    }
    if (!/^\d+$/.test(tp)) {
      toast.error("请填写有效的目标端口");
      return;
    }
    const dest = `http://${host}:${tp}`;
    try {
      await onPublish(dest, mountPath.trim() || "/", funnel);
      // Best-effort name binding after publish (id includes proxy)
      const after = await onRefresh();
      setServe(after);
      const hit = after.mappings.find(
        (m) =>
          m.targetPort === tp &&
          (m.targetHost === host ||
            m.proxy.includes(`${host}:${tp}`) ||
            m.proxy.includes(`:${tp}`)),
      );
      if (hit && name.trim()) {
        await setServeName(hit.id, name.trim());
        setNames(await getServeNames());
      }
      toast.success(funnel ? "已开放到公网" : "已分享到组网");
      setShowAdd(false);
      setName("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("已复制链接");
    } catch {
      toast.message(text);
    }
  };

  return (
    <div className="@container/serve mx-auto max-w-5xl space-y-4 motion-safe:animate-fade-in">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight">服务分享</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{selfLabel}</span>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px]",
                connected
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200",
              )}
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  connected ? "bg-emerald-500" : "bg-amber-500",
                )}
              />
              {connected ? "已连接" : "未连接"}
            </span>
            <span>· 把本机端口映射到组网 / 公网（Serve · Funnel）</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || loading}
            onClick={() => void load()}
          >
            {loading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            刷新
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => setShowAdd((v) => !v)}
          >
            <Plus />
            添加
          </Button>
        </div>
      </header>

      {err ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {err}
        </div>
      ) : null}

      {showAdd ? (
        <Card className="border-primary/25 bg-primary/5">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">添加端口映射</CardTitle>
            <CardDescription>
              填写本地服务端口；可起个名称方便辨认。组网内用 Serve，公网用 Funnel（需后台开启）。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 @md/serve:grid-cols-2 @2xl/serve:grid-cols-4">
              <Field label="名称">
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如 前端开发"
                />
              </Field>
              <Field label="本地端口">
                <Input
                  value={localPort}
                  onChange={(e) => syncPorts(e.target.value)}
                  placeholder="5173"
                  inputMode="numeric"
                />
              </Field>
              <Field label="目标地址">
                <Input
                  value={targetHost}
                  onChange={(e) => setTargetHost(e.target.value)}
                  placeholder="127.0.0.1"
                />
              </Field>
              <Field label="目标端口">
                <Input
                  value={targetPort}
                  onChange={(e) => setTargetPort(e.target.value)}
                  placeholder="5173"
                  inputMode="numeric"
                />
              </Field>
            </div>
            <div className="grid gap-3 @md/serve:grid-cols-[1fr_auto] @md/serve:items-end">
              <Field label="路径（挂载点）">
                <Input
                  value={mountPath}
                  onChange={(e) => setMountPath(e.target.value)}
                  placeholder="/"
                />
              </Field>
              <div className="flex flex-wrap gap-2 pb-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant={!funnel ? "default" : "outline"}
                  className={segmentedClass(!funnel)}
                  aria-pressed={!funnel}
                  onClick={() => setFunnel(false)}
                >
                  <Server className="size-3.5" />
                  仅组网
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={funnel ? "default" : "outline"}
                  className={segmentedClass(funnel)}
                  aria-pressed={funnel}
                  onClick={() => setFunnel(true)}
                >
                  <Globe2 className="size-3.5" />
                  公网 Funnel
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={busy} onClick={() => void submit()}>
                {busy ? <Loader2 className="animate-spin" /> : <Plus />}
                创建映射
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => setShowAdd(false)}
              >
                取消
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm">映射列表</CardTitle>
              <CardDescription>
                {rows.length
                  ? `共 ${rows.length} 条 · 点击链接可复制或在浏览器打开`
                  : "还没有映射，点右上角「添加」"}
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy || !rows.some((r) => !r.funnel)}
                onClick={() =>
                  void onReset(false).then(() => load()).catch((e) =>
                    toast.error(String(e)),
                  )
                }
              >
                <Trash2 />
                清除组网
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy || !rows.some((r) => r.funnel)}
                onClick={() =>
                  void onReset(true).then(() => load()).catch((e) =>
                    toast.error(String(e)),
                  )
                }
              >
                <Trash2 />
                清除公网
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-4 py-12 text-center text-sm text-muted-foreground">
              <Server className="mx-auto mb-2 size-8 opacity-40" />
              暂无端口映射。例如把本机 5173 分享给组网同事访问。
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden overflow-x-auto rounded-xl border border-border @3xl/serve:block">
                <table className="w-full min-w-[40rem] text-left text-sm">
                  <thead className="bg-muted/40 text-[11px] text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">名称</th>
                      <th className="px-3 py-2.5 font-medium">监听</th>
                      <th className="px-3 py-2.5 font-medium">目标地址</th>
                      <th className="px-3 py-2.5 font-medium">目标端口</th>
                      <th className="px-3 py-2.5 font-medium">状态</th>
                      <th className="px-3 py-2.5 font-medium">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((m) => (
                      <MappingRow
                        key={m.id}
                        m={m}
                        label={names[m.id] || guessName(m)}
                        busy={busy}
                        onRename={async (n) => {
                          await setServeName(m.id, n);
                          setNames(await getServeNames());
                        }}
                        onCopy={() => void copy(m.url)}
                        onOpen={() => void openUrl(m.url)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Compact cards */}
              <div className="grid gap-2 @3xl/serve:hidden">
                {rows.map((m) => (
                  <MappingCard
                    key={m.id}
                    m={m}
                    label={names[m.id] || guessName(m)}
                    busy={busy}
                    onRename={async (n) => {
                      await setServeName(m.id, n);
                      setNames(await getServeNames());
                    }}
                    onCopy={() => void copy(m.url)}
                    onOpen={() => void openUrl(m.url)}
                  />
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function guessName(m: ServeMappingView) {
  if (m.path && m.path !== "/") return m.path.replace(/^\//, "") || m.path;
  if (m.targetPort && m.targetPort !== "—") return `port-${m.targetPort}`;
  return m.host.split(".")[0] || "服务";
}

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

function StatusBadge({ m }: { m: ServeMappingView }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        m.funnel
          ? "border-violet-500/40 bg-violet-500/10 text-violet-800 dark:text-violet-200"
          : "border-teal-500/40 bg-teal-500/10 text-teal-800 dark:text-teal-200",
      )}
    >
      {m.kind}
      {m.funnel ? " · 已开放" : " · 运行中"}
    </Badge>
  );
}

function MappingRow({
  m,
  label,
  busy,
  onRename,
  onCopy,
  onOpen,
}: {
  m: ServeMappingView;
  label: string;
  busy: boolean;
  onRename: (n: string) => Promise<void>;
  onCopy: () => void;
  onOpen: () => void;
}) {
  return (
    <tr className="border-t border-border/70">
      <td className="px-3 py-3">
        <input
          className="w-full min-w-[6rem] rounded-md border border-transparent bg-transparent px-1 py-0.5 font-medium outline-none hover:border-border focus:border-ring"
          defaultValue={label}
          disabled={busy}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v && v !== label) void onRename(v);
          }}
        />
        <div className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
          {m.url}
        </div>
      </td>
      <td className="px-3 py-3 tabular-nums">
        {m.listenPort}
        <div className="text-[10px] text-muted-foreground">{m.path}</div>
      </td>
      <td className="px-3 py-3 font-mono text-xs">{m.targetHost}</td>
      <td className="px-3 py-3 tabular-nums">{m.targetPort}</td>
      <td className="px-3 py-3">
        <StatusBadge m={m} />
      </td>
      <td className="px-3 py-3">
        <div className="flex items-center gap-1">
          <Switch checked disabled aria-label="映射已启用" />
          <Button type="button" size="icon-sm" variant="ghost" onClick={onCopy}>
            <Copy />
          </Button>
          <Button type="button" size="icon-sm" variant="ghost" onClick={onOpen}>
            <ExternalLink />
          </Button>
        </div>
      </td>
    </tr>
  );
}

function MappingCard({
  m,
  label,
  busy,
  onRename,
  onCopy,
  onOpen,
}: {
  m: ServeMappingView;
  label: string;
  busy: boolean;
  onRename: (n: string) => Promise<void>;
  onCopy: () => void;
  onOpen: () => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-card px-3 py-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <input
            className="w-full rounded-md border border-transparent bg-transparent text-sm font-medium outline-none hover:border-border focus:border-ring"
            defaultValue={label}
            disabled={busy}
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v && v !== label) void onRename(v);
            }}
          />
          <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
            {m.url}
          </p>
        </div>
        <StatusBadge m={m} />
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-muted-foreground">
        <div>
          <div className="text-[10px]">监听</div>
          <div className="font-medium text-foreground tabular-nums">
            {m.listenPort}
            {m.path !== "/" ? ` ${m.path}` : ""}
          </div>
        </div>
        <div>
          <div className="text-[10px]">目标</div>
          <div className="truncate font-medium text-foreground">
            {m.targetHost}
          </div>
        </div>
        <div>
          <div className="text-[10px]">端口</div>
          <div className="font-medium text-foreground tabular-nums">
            {m.targetPort}
          </div>
        </div>
      </div>
      <div className="mt-2 flex gap-1">
        <Button type="button" size="sm" variant="outline" onClick={onCopy}>
          <Copy />
          复制链接
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onOpen}>
          <ExternalLink />
          打开
        </Button>
      </div>
    </div>
  );
}

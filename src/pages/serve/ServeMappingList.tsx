import { useState } from "react";
import {
  Activity,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Globe,
  Lock,
  QrCode,
  Trash2,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { EmptyState, SurfaceAction } from "@/components/console/ActionPrimitives";
import { ConsoleOutput } from "@/components/console/ConsoleOutput";
import { InlineConfirmButton } from "@/components/console/InlineConfirmButton";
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
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { safeOpenUrl } from "@/lib/desktop";
import { copyText } from "@/lib/errorReport";
import {
  tsApi,
  type EndpointProbeView,
  type ServeMappingView,
  type ServeStatusView,
} from "@/lib/tailscale";

export function ServeMappingList({
  view,
  names,
  busy,
  onSaveName,
  onRemove,
  onReset,
}: {
  view: ServeStatusView | null;
  names: Record<string, string>;
  busy: boolean;
  onSaveName: (id: string, alias: string) => Promise<void>;
  onRemove: (
    listenPort: string,
    protocol: string,
    path: string,
    funnel: boolean,
  ) => Promise<unknown>;
  onReset: (funnel: boolean) => Promise<unknown>;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [showRaw, setShowRaw] = useState(false);
  const [probingId, setProbingId] = useState<string | null>(null);
  const [probeMap, setProbeMap] = useState<Record<string, EndpointProbeView>>({});

  const mappings: ServeMappingView[] = view?.mappings || [];
  const hasFunnel = mappings.some((m) => m.funnel);
  const hasServeOnly = mappings.some((m) => !m.funnel);

  const commitAlias = async (id: string) => {
    await onSaveName(id, draftName);
    setEditingId(null);
  };

  const handleProbe = async (m: ServeMappingView) => {
    setProbingId(m.id);
    try {
      const targetUrl =
        m.proxy.startsWith("http://") || m.proxy.startsWith("https://")
          ? m.proxy
          : m.url;
      const res = await tsApi.probeEndpoint(targetUrl);
      setProbeMap((prev) => ({ ...prev, [m.id]: res }));
      if (res.ok) toast.success(`${m.url}：${res.detail}`);
      else toast.error(`${m.url}：${res.detail}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setProbingId(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CardTitle>当前运行中的服务映射</CardTitle>
            <Badge variant={mappings.length > 0 ? "success" : "neutral"}>
              {mappings.length} 条生效
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {view?.rawJson ? (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => setShowRaw((v) => !v)}
              >
                {showRaw ? "隐藏底层 JSON" : "查看底层 JSON"}
              </Button>
            ) : null}
            {hasFunnel ? (
              <InlineConfirmButton
                size="xs"
                variant="outline"
                label="关闭全部公网暴露"
                confirmLabel="确认关闭 Funnel"
                disabled={busy}
                onConfirm={() => onReset(true)}
              />
            ) : null}
            {hasServeOnly || mappings.length > 0 ? (
              <InlineConfirmButton
                size="xs"
                variant="destructive"
                label="清空全部服务映射"
                confirmLabel="确认清空全部"
                disabled={busy}
                onConfirm={() => onReset(false)}
              />
            ) : null}
          </div>
        </div>
        <CardDescription>
          {view?.summary || "支持一键探测后端服务存活响应，或生成二维码供手机端直接扫码访问。"}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        {mappings.length === 0 ? (
          <EmptyState
            icon={<Lock className="size-4" />}
            title="当前没有活跃的服务暴露映射"
            description="点击上方扫描到的本地活跃端口胶囊，即可一键发布组网 HTTPS 代理或公网暴露。"
          />
        ) : (
          <div className="space-y-2">
            {mappings.map((m) => {
              const alias = names[m.id];
              const isEditing = editingId === m.id;
              const probe = probeMap[m.id];
              const isHttp = /^https?:\/\//i.test(m.url);

              return (
                <div
                  key={m.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-card px-3.5 py-3"
                >
                  <div className="min-w-0 flex-1 basis-64 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {m.funnel ? (
                        <Badge variant="warning">
                          <Globe />
                          公网暴露 (Funnel)
                        </Badge>
                      ) : (
                        <Badge variant="info">
                          <Lock />
                          仅组网 (Serve)
                        </Badge>
                      )}
                      <Badge variant="neutral" className="font-mono uppercase">
                        {m.protocol}:{m.listenPort}
                      </Badge>
                      {probe ? (
                        <Badge variant={probe.ok ? "success" : "destructive"}>
                          {probe.detail}
                        </Badge>
                      ) : null}

                      {isEditing ? (
                        <div className="flex items-center gap-1">
                          <Input
                            className="h-7 w-40 text-xs"
                            placeholder="备注名称（如 Ollama API）"
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void commitAlias(m.id);
                              if (e.key === "Escape") setEditingId(null);
                            }}
                          />
                          <Button size="xs" onClick={() => void commitAlias(m.id)}>
                            <Check />
                            保存
                          </Button>
                        </div>
                      ) : (
                        <SurfaceAction
                          hint="点击编辑本地备注名称"
                          onClick={() => {
                            setEditingId(m.id);
                            setDraftName(alias || "");
                          }}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold text-foreground hover:bg-muted hover:text-primary"
                        >
                          {alias || "添加备注名"}
                          <Edit3 className="size-3 text-muted-foreground" />
                        </SurfaceAction>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs">
                      <span className="font-medium text-foreground break-all">
                        {m.url}
                      </span>
                      <span className="text-muted-foreground">→</span>
                      <InlineCode>{m.proxy}</InlineCode>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="xs"
                      variant="outline"
                      loading={probingId === m.id}
                      onClick={() => void handleProbe(m)}
                    >
                      {probingId !== m.id ? <Activity /> : null}
                      连通探测
                    </Button>

                    {isHttp ? (
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button size="xs" variant="outline">
                            <QrCode />
                            二维码
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent align="end" className="w-56 space-y-2 text-center">
                          <div className="text-xs font-semibold text-foreground">
                            手机 / 平板扫码直达
                          </div>
                          <div className="mx-auto flex w-fit items-center justify-center rounded-lg bg-white p-2.5 shadow-xs">
                            <QRCodeSVG value={m.url} size={148} level="M" />
                          </div>
                          <p className="font-mono text-[10px] text-muted-foreground break-all">
                            {m.url}
                          </p>
                        </PopoverContent>
                      </Popover>
                    ) : null}

                    {isHttp ? (
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() =>
                          void safeOpenUrl(m.url).catch((e) =>
                            toast.error(
                              e instanceof Error ? e.message : String(e),
                            ),
                          )
                        }
                      >
                        <ExternalLink />
                        打开
                      </Button>
                    ) : null}

                    <Button
                      size="xs"
                      variant="outline"
                      onClick={async () => {
                        if (await copyText(m.url)) toast.success("已复制访问地址");
                      }}
                    >
                      <Copy />
                      复制
                    </Button>

                    <InlineConfirmButton
                      size="xs"
                      variant="ghost"
                      icon={<Trash2 />}
                      label="停用"
                      confirmLabel="确认停用"
                      disabled={busy}
                      onConfirm={() =>
                        onRemove(m.listenPort, m.protocol, m.path, m.funnel)
                      }
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {showRaw && view?.rawJson ? (
          <ConsoleOutput
            title="tailscale serve status --json"
            value={view.rawJson}
            onClear={() => setShowRaw(false)}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

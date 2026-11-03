import { useState } from "react";
import { Loader2, Radar } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";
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
import { segmentedClass } from "@/lib/segmented";
import { tsApi, type StatusView } from "@/lib/tailscale";

/** 从 netcheck 文本里抠出「区域 + 延迟」做简易热力条 */
function DerpLatencyBars({ text }: { text: string }) {
  const rows = text
    .split("\n")
    .map((l) => {
      const m = l.match(
        /([\w.-]+)\s*[-–]\s*([\d.]+)\s*ms|([\w.-]+)\s+([\d.]+)\s*ms/i,
      );
      if (!m) return null;
      const region = (m[1] || m[3] || "").trim();
      const ms = Number(m[2] || m[4]);
      if (!region || Number.isNaN(ms)) return null;
      return { region, ms };
    })
    .filter(Boolean) as Array<{ region: string; ms: number }>;
  if (!rows.length) return null;
  const max = Math.max(...rows.map((r) => r.ms), 1);
  return (
    <div className="space-y-1.5 rounded-lg border px-3 py-2">
      <p className="text-[11px] text-muted-foreground">中继区延迟（解析自体检输出）</p>
      {rows.slice(0, 12).map((r) => (
        <div key={r.region} className="flex items-center gap-2 text-[11px]">
          <span className="w-20 truncate font-mono">{r.region}</span>
          <div className="h-2 flex-1 overflow-hidden rounded bg-muted">
            <div
              className={`h-full ${
                r.ms < 80
                  ? "bg-emerald-600"
                  : r.ms < 180
                    ? "bg-amber-500"
                    : "bg-destructive"
              }`}
              style={{ width: `${Math.min(100, (r.ms / max) * 100)}%` }}
            />
          </div>
          <span className="w-14 text-right font-mono">{r.ms.toFixed(0)} ms</span>
        </div>
      ))}
    </div>
  );
}

export function ToolsPage({
  status,
  busy,
  onPref,
  onStringPref,
  onNetcheck,
}: {
  status: StatusView | null;
  busy: boolean;
  onPref: (flag: string, value: boolean) => void;
  onStringPref: (flag: string, value: string) => void;
  onNetcheck: () => Promise<string>;
}) {
  const [port, setPort] = useState(status?.prefs.relayServerPort || "");
  const [report, setReport] = useState("");
  const [whoisTarget, setWhoisTarget] = useState("");
  const [extra, setExtra] = useState("");
  const peersRelay = (status?.peers || []).filter((p) => p.pathKind === "peer-relay");

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">诊断与中继</h1>
        <p className="text-sm text-muted-foreground">
          检查本机网络情况，或让本机帮别人中转连接
        </p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">本机提供中继</CardTitle>
          <CardDescription>
            设置端口后，其他设备可以经本机中转；清空并保存即可关闭
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label>中继端口</Label>
            <div className="flex flex-wrap gap-2">
              <Input
                className="max-w-[180px]"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                placeholder="例如 40000，或 0 随机"
              />
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => onStringPref("relay-server-port", port.trim())}
              >
                保存
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setPort("");
                  onStringPref("relay-server-port", "");
                }}
              >
                关闭
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              当前：{status?.prefs.relayServerPort || "未启用"}
            </p>
          </div>
          <div className="rounded-lg border border-border px-3 py-2 text-sm">
            <div className="mb-1 text-[11px] text-muted-foreground">
              正在经节点中继的设备
            </div>
            {peersRelay.length === 0 ? (
              <p className="text-muted-foreground">暂无</p>
            ) : (
              <ul className="space-y-1 font-mono text-xs">
                {peersRelay.map((p) => (
                  <li key={p.id}>
                    {p.hostname} · {p.peerRelay || "中继"}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">应用连接器</CardTitle>
          <CardDescription>
            让本机为特定网站流量提供接入（需管理后台配置）
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            type="button"
            size="sm"
            variant={status?.prefs.advertiseConnector ? "default" : "outline"}
            aria-pressed={!!status?.prefs.advertiseConnector}
            className={segmentedClass(!!status?.prefs.advertiseConnector)}
            disabled={busy}
            onClick={() =>
              onPref("advertise-connector", !status?.prefs.advertiseConnector)
            }
          >
            {status?.prefs.advertiseConnector ? "已开启 · 点击关闭" : "开启"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">网络体检</CardTitle>
          <CardDescription>检测本机到各中继区的连通情况</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() =>
              void onNetcheck()
                .then(setReport)
                .catch((e) => setReport(e instanceof Error ? e.message : String(e)))
            }
          >
            {busy ? <Loader2 className="animate-spin" /> : <Radar />}
            开始检测
          </Button>
          {report ? (
            <>
              <DerpLatencyBars text={report} />
              <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px] whitespace-pre-wrap">
                {report}
              </pre>
            </>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">本机网页管理</CardTitle>
          <CardDescription>
            对应官方 device web interface。请先在「偏好」开启简易网页管理。
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            type="button"
            size="sm"
            disabled={busy || !status?.prefs.webclient}
            onClick={() =>
              void tsApi
                .webclientUrl()
                .then((u) => openUrl(u))
                .catch((e) => toast.error(String(e)))
            }
          >
            一键打开本机网页管理
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Tailnet Lock 向导</CardTitle>
          <CardDescription>
            查看锁定状态与签名节点说明；紧急禁用请按官方流程，本客户端不代执行破坏性操作。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void tsApi
                .lockGuide()
                .then((g) => {
                  setExtra(
                    [
                      g.enabledGuess ? "判断：可能已启用 Lock" : "判断：可能未启用 Lock",
                      "",
                      "—— 原始状态 ——",
                      g.rawStatus,
                      "",
                      "—— 说明 ——",
                      ...g.tips.map((t, i) => `${i + 1}. ${t}`),
                    ].join("\n"),
                  );
                })
                .catch((e) => setExtra(String(e)))
            }
          >
            查看 Lock 状态与说明
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">本机信息与查询</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void tsApi
                  .ipAddrs()
                  .then(setExtra)
                  .catch((e) => setExtra(String(e)))
              }
            >
              查看本机 IP
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void tsApi
                  .clientUpdateCheck()
                  .then(setExtra)
                  .catch((e) => setExtra(String(e)))
              }
            >
              组网内核更新检查
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void tsApi
                  .bugreport()
                  .then(setExtra)
                  .catch((e) => setExtra(String(e)))
              }
            >
              生成诊断编号
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void tsApi
                  .metricsPrint()
                  .then(setExtra)
                  .catch((e) => setExtra(String(e)))
              }
            >
              本机指标
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              className="max-w-xs"
              placeholder="whois：设备名或 IP"
              value={whoisTarget}
              onChange={(e) => setWhoisTarget(e.target.value)}
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy || !whoisTarget.trim()}
              onClick={() =>
                void tsApi
                  .whois(whoisTarget.trim())
                  .then(setExtra)
                  .catch((e) => setExtra(String(e)))
              }
            >
              查询
            </Button>
          </div>
          {extra ? (
            <pre className="max-h-60 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px] whitespace-pre-wrap">
              {extra}
            </pre>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

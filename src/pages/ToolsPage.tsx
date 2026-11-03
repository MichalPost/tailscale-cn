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
import { tsApi, type StatusView } from "@/lib/tailscale";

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
            <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px] whitespace-pre-wrap">
              {report}
            </pre>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">本机信息与查询</CardTitle>
          <CardDescription>
            查看本机地址、设备归属、组网锁定状态，或打开本机网页管理
          </CardDescription>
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
                  .lockStatus()
                  .then(setExtra)
                  .catch((e) => setExtra(String(e)))
              }
            >
              Tailnet Lock 状态
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || !status?.prefs.webclient}
              onClick={() =>
                void tsApi
                  .webclientUrl()
                  .then((u) => openUrl(u))
                  .catch((e) => toast.error(String(e)))
              }
            >
              打开本机网页管理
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

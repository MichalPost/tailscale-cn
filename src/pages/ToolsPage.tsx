import { useState } from "react";
import { Loader2, Radar } from "lucide-react";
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
import type { StatusView } from "@/lib/tailscale";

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
  const peersRelay = (status?.peers || []).filter((p) => p.pathKind === "peer-relay");

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">诊断 / Peer Relay</h1>
        <p className="text-sm text-muted-foreground">
          网络体检与本机中继服务端口（relay-server-port）
        </p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">本机作 Peer Relay</CardTitle>
          <CardDescription>
            设置 UDP 端口后，本机可为尾网内其他节点提供中继；留空并保存即关闭
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1.5">
            <Label>Relay 服务端口</Label>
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
                保存端口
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
                关闭中继服务
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              当前 prefs：{status?.prefs.relayServerPort || "未启用"}
            </p>
          </div>
          <div className="rounded-lg border border-border px-3 py-2 text-sm">
            <div className="mb-1 text-[11px] text-muted-foreground">
              当前走 Peer Relay 的会话
            </div>
            {peersRelay.length === 0 ? (
              <p className="text-muted-foreground">暂无</p>
            ) : (
              <ul className="space-y-1 font-mono text-xs">
                {peersRelay.map((p) => (
                  <li key={p.id}>
                    {p.hostname} · {p.peerRelay || "relay"}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">App Connector</CardTitle>
          <CardDescription>广告本机为域名流量连接器（需 ACL）</CardDescription>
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
            {status?.prefs.advertiseConnector ? "已开启 · 点击关闭" : "开启 advertise-connector"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">网络体检</CardTitle>
          <CardDescription>tailscale netcheck</CardDescription>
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
            运行 Netcheck
          </Button>
          {report ? (
            <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px] whitespace-pre-wrap">
              {report}
            </pre>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

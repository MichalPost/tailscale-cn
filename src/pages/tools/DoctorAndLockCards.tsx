import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Lock,
  Stethoscope,
  Wrench,
  XCircle,
} from "lucide-react";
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
import type { DoctorReportView, LockGuide } from "@/lib/tailscale";

export function NetworkDoctorCard({
  doctor,
  runningKey,
  onRunDoctor,
  onFixAction,
}: {
  doctor: DoctorReportView | null;
  runningKey: string | null;
  onRunDoctor: () => void;
  onFixAction: (action: string) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Stethoscope className="size-4 text-primary" />
            <CardTitle>一键系统与网络冲突体检 (Network Doctor)</CardTitle>
            {doctor ? (
              <Badge
                variant={
                  doctor.score >= 85
                    ? "success"
                    : doctor.score >= 60
                      ? "warning"
                      : "destructive"
                }
              >
                健康分 {doctor.score} / 100
              </Badge>
            ) : null}
          </div>
          <Button
            size="sm"
            loading={runningKey === "doctor"}
            disabled={runningKey !== null}
            onClick={onRunDoctor}
          >
            <Stethoscope />
            {doctor ? "重新运行全面体检" : "开始 9 项全面体检"}
          </Button>
        </div>
        <CardDescription>
          {doctor?.summary ||
            "自动识别 Clash / Mihomo / sing-box 198.18.0.0/15 Fake-IP 虚拟网卡劫持、UDP 41641 防火墙阻断与 WebClient 限制。"}
        </CardDescription>
      </CardHeader>

      {doctor ? (
        <CardContent className="grid gap-2 @md/page:grid-cols-2">
          {doctor.checks.map((chk) => {
            const Icon =
              chk.status === "pass"
                ? CheckCircle2
                : chk.status === "warn"
                  ? AlertTriangle
                  : XCircle;
            const toneClass =
              chk.status === "pass"
                ? "text-success"
                : chk.status === "warn"
                  ? "text-warning"
                  : "text-destructive";
            return (
              <div
                key={chk.id}
                className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-muted/25 p-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold text-foreground">
                      <Icon className={`size-3.5 shrink-0 ${toneClass}`} />
                      {chk.label}
                    </span>
                    <Badge
                      variant={
                        chk.status === "pass"
                          ? "success"
                          : chk.status === "warn"
                            ? "warning"
                            : "destructive"
                      }
                    >
                      {chk.status === "pass"
                        ? "正常"
                        : chk.status === "warn"
                          ? "建议优化"
                          : "异常"}
                    </Badge>
                  </div>
                  <p className="leading-relaxed text-muted-foreground">
                    {chk.detail}
                  </p>
                </div>

                {chk.fixAction ? (
                  <div className="flex justify-end pt-1">
                    <Button
                      size="xs"
                      variant="outline"
                      loading={runningKey === `fix:${chk.fixAction}`}
                      disabled={runningKey !== null}
                      onClick={() => onFixAction(chk.fixAction!)}
                    >
                      <Wrench />
                      一键自动修复
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </CardContent>
      ) : null}
    </Card>
  );
}

export function TailnetLockCard({
  lockGuide,
  runningKey,
  onRefresh,
  onLockOp,
}: {
  lockGuide: LockGuide | null;
  runningKey: string | null;
  onRefresh: () => void;
  onLockOp: (action: string, arg: string) => Promise<void>;
}) {
  const [lockKeyInput, setLockKeyInput] = useState("");

  const execOp = async (action: string, arg: string) => {
    await onLockOp(action, arg);
    setLockKeyInput("");
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="size-4 text-primary" />
            <CardTitle>Tailnet Lock 节点密钥签名工作台</CardTitle>
            {lockGuide ? (
              <Badge variant={lockGuide.enabledGuess ? "success" : "neutral"}>
                {lockGuide.enabledGuess ? "密钥锁已启用" : "未开启密钥锁"}
              </Badge>
            ) : null}
          </div>
          <Button
            size="xs"
            variant="outline"
            loading={runningKey === "lock"}
            disabled={runningKey !== null}
            onClick={onRefresh}
          >
            <KeyRound />
            读取密钥锁状态
          </Button>
        </div>
        <CardDescription>
          对新加入组网的待审节点 <InlineCode>nodekey:...</InlineCode> 执行加密签名放行，或管理受信任签名公钥{" "}
          <InlineCode>tlpub:...</InlineCode>。
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3.5 text-xs">
        {lockGuide ? (
          <div className="space-y-2.5 rounded-lg border border-border bg-muted/30 p-3">
            {lockGuide.nodeKey ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-muted-foreground">本机签名公钥 / 节点键：</span>
                <InlineCode>{lockGuide.nodeKey}</InlineCode>
              </div>
            ) : null}

            {lockGuide.filteredPeers && lockGuide.filteredPeers.length > 0 ? (
              <div className="space-y-1.5 border-t border-border/70 pt-2">
                <span className="font-semibold text-warning">
                  待签名放行的受阻节点 ({lockGuide.filteredPeers.length})：
                </span>
                {lockGuide.filteredPeers.map((nk) => (
                  <div
                    key={nk}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-card px-2.5 py-1.5"
                  >
                    <InlineCode>{nk}</InlineCode>
                    <Button
                      size="xs"
                      disabled={runningKey !== null}
                      onClick={() => void execOp("sign", nk)}
                    >
                      一键签名放行
                    </Button>
                  </div>
                ))}
              </div>
            ) : null}

            <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
              {lockGuide.tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="min-w-60 flex-1 font-mono text-xs"
            placeholder="输入 nodekey:...（签名节点）或 tlpub:...（信任公钥）"
            value={lockKeyInput}
            onChange={(e) => setLockKeyInput(e.target.value)}
          />
          <Button
            size="xs"
            disabled={runningKey !== null || !lockKeyInput.trim().startsWith("nodekey:")}
            onClick={() => void execOp("sign", lockKeyInput.trim())}
          >
            签名节点 (sign)
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={runningKey !== null || !lockKeyInput.trim().startsWith("tlpub:")}
            onClick={() => void execOp("add", lockKeyInput.trim())}
          >
            添加信任键 (add)
          </Button>
          <InlineConfirmButton
            size="xs"
            variant="ghost"
            label="移除信任键"
            confirmLabel="确认移除 tlpub"
            disabled={runningKey !== null || !lockKeyInput.trim().startsWith("tlpub:")}
            onConfirm={() => execOp("remove", lockKeyInput.trim())}
          />
        </div>
      </CardContent>
    </Card>
  );
}

import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  CloudCog,
  Copy,
  ExternalLink,
  KeyRound,
  LogIn,
  LogOut,
  RefreshCw,
  Server,
} from "lucide-react";
import { toast } from "sonner";
import { SurfaceAction } from "@/components/console/ActionPrimitives";
import { InlineConfirmButton } from "@/components/console/InlineConfirmButton";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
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
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Hint } from "@/components/ui/tooltip";
import { safeOpenUrl } from "@/lib/desktop";
import { copyText, redactDiagnosticText } from "@/lib/errorReport";
import {
  backendStateLabel,
  keyExpiryLabel,
  type StatusView,
} from "@/lib/tailscale";
import { HeadscaleUrlSchema, validateField } from "@/lib/validators";

const OFFICIAL_CONTROL = "https://controlplane.tailscale.com";

export function AccountPage({
  status,
  busy,
  onLogin,
  onLogout,
  onReauth,
  onOpenAdmin,
  onOpenCloud,
}: {
  status: StatusView | null;
  busy: boolean;
  onLogin: (loginServer?: string) => void;
  onLogout: () => void;
  onReauth: (loginServer?: string) => void;
  onOpenAdmin: () => void;
  onOpenCloud: () => void;
}) {
  const currentControl = status?.prefs.controlUrl?.trim() || "";
  const isCustomControl =
    Boolean(currentControl) && currentControl !== OFFICIAL_CONTROL;

  const [showCustomServer, setShowCustomServer] = useState(isCustomControl);
  const [loginServer, setLoginServer] = useState(
    isCustomControl ? currentControl : "",
  );

  useEffect(() => {
    if (isCustomControl && !loginServer) {
      setLoginServer(currentControl);
      setShowCustomServer(true);
    }
  }, [currentControl, isCustomControl, loginServer]);

  const loggedIn =
    Boolean(status) &&
    !status?.prefs.loggedOut &&
    status?.backendState !== "NeedsLogin";

  const expiryText = keyExpiryLabel(status?.selfKeyExpiry, status?.selfExpired);
  const displayName =
    status?.account.displayName || status?.account.loginName || "未登录账号";
  const initials = displayName.slice(0, 2).toUpperCase();

  const serverErr = loginServer.trim()
    ? validateField(HeadscaleUrlSchema, loginServer)
    : null;
  const serverInvalid = Boolean(serverErr);

  const effectiveServer = showCustomServer
    ? loginServer.trim() || undefined
    : undefined;

  return (
    <PageContainer>
      <PageHeader
        title="账号与验证"
        badge={
          <Badge variant={loggedIn ? "success" : "warning"}>
            {backendStateLabel(status?.backendState)}
          </Badge>
        }
        description="管理本机关联的组网身份、节点密钥有效期，支持直连 Tailscale 官方控制面或自建 Headscale 控制服务器。"
      />

      {status?.authUrl ? (
        <Card className="border-primary/40 bg-accent/35">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>等待浏览器完成登录授权</CardTitle>
              <Badge variant="info">授权链接已就绪</Badge>
            </div>
            <CardDescription>
              若系统浏览器未自动弹出，可点击下方按钮手动打开或复制链接到已登录账号的浏览器中完成绑定。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <div className="rounded-md border border-border bg-card px-3 py-2 font-mono text-xs text-muted-foreground break-all">
              {redactDiagnosticText(status.authUrl)}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() =>
                  void safeOpenUrl(status.authUrl).catch((e) =>
                    toast.error(e instanceof Error ? e.message : String(e)),
                  )
                }
              >
                <ExternalLink />
                在浏览器中打开授权页
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  if (await copyText(status.authUrl)) {
                    toast.success("已复制完整登录授权链接");
                  }
                }}
              >
                <Copy />
                复制授权链接
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-primary/25 bg-accent text-xs font-semibold text-accent-foreground">
                {initials}
              </div>
              <div className="space-y-0.5">
                <CardTitle>{displayName}</CardTitle>
                <CardDescription>
                  {status?.account.loginName ||
                    "点击下方「浏览器登录」绑定你的组网身份"}
                </CardDescription>
              </div>
            </div>
            {expiryText ? (
              <Badge variant={status?.selfExpired ? "destructive" : "warning"}>
                <KeyRound />
                {expiryText}
              </Badge>
            ) : loggedIn ? (
              <Badge variant="success">节点密钥有效</Badge>
            ) : null}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid gap-2.5 rounded-md border border-border bg-muted/30 p-3 text-xs @md/page:grid-cols-3">
            <div className="space-y-0.5">
              <span className="text-muted-foreground">组网域名 (Tailnet)</span>
              <p className="truncate font-mono font-medium text-foreground">
                {status?.currentTailnet?.name || status?.magicDnsSuffix || "—"}
              </p>
            </div>
            <div className="space-y-0.5">
              <span className="text-muted-foreground">控制面地址 (Control URL)</span>
              <Hint content={currentControl || OFFICIAL_CONTROL}>
                <p className="truncate font-mono font-medium text-foreground">
                  {currentControl || OFFICIAL_CONTROL}
                </p>
              </Hint>
            </div>
            <div className="space-y-0.5">
              <span className="text-muted-foreground">本机密钥到期时间</span>
              <p className="truncate font-mono font-medium text-foreground tabular-nums">
                {status?.selfKeyExpiry
                  ? status.selfKeyExpiry.slice(0, 10)
                  : loggedIn
                    ? "长期有效（已禁用过期）"
                    : "—"}
              </p>
            </div>
          </div>

          <Collapsible
            open={showCustomServer}
            onOpenChange={setShowCustomServer}
            className="rounded-md border border-border bg-card p-3"
          >
            <CollapsibleTrigger asChild>
              <SurfaceAction className="flex w-full items-center justify-between gap-2 text-left text-xs font-medium text-foreground">
                <span className="flex flex-wrap items-center gap-2">
                  <Server className="size-3.5 text-primary" />
                  自定义控制服务器（Headscale / 企业私有控制面）
                  {isCustomControl ? (
                    <Badge variant="info">当前使用自定义控制面</Badge>
                  ) : null}
                </span>
                {showCustomServer ? (
                  <ChevronUp className="size-4 text-muted-foreground" />
                ) : (
                  <ChevronDown className="size-4 text-muted-foreground" />
                )}
              </SurfaceAction>
            </CollapsibleTrigger>

            <CollapsibleContent className="mt-3 space-y-1.5 border-t border-border/70 pt-3">
              <Label htmlFor="login-server-url" className="flex-wrap text-xs">
                <span>控制面 URL（对应</span>
                <InlineCode>--login-server</InlineCode>
                <span>，留空连接官方控制面）</span>
              </Label>
              <Input
                id="login-server-url"
                className="font-mono text-xs"
                placeholder="例如 https://headscale.example.com"
                value={loginServer}
                aria-invalid={serverInvalid}
                onChange={(e) => setLoginServer(e.target.value)}
              />
              {serverErr ? (
                <p className="text-xs text-destructive">{serverErr}</p>
              ) : null}
            </CollapsibleContent>
          </Collapsible>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                disabled={busy || serverInvalid}
                onClick={() => onLogin(effectiveServer)}
              >
                <LogIn />
                {loggedIn ? "切换或重新绑定账号" : "浏览器登录"}
              </Button>
              {loggedIn ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || serverInvalid}
                  onClick={() => onReauth(effectiveServer)}
                >
                  <RefreshCw />
                  重新验证续期密钥
                </Button>
              ) : null}
            </div>

            {loggedIn ? (
              <InlineConfirmButton
                size="sm"
                variant="destructive"
                icon={<LogOut />}
                label="登出当前账号"
                confirmLabel="确认登出并吊销本机会话"
                disabled={busy}
                onConfirm={onLogout}
              />
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>组网全局治理入口</CardTitle>
          <CardDescription>
            可直接在内置中文「云端管理」工作台完成设备审批、分流 DNS、无损注释 ACL 编排与连通模拟器推演。
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={onOpenCloud}>
            <CloudCog />
            打开内置云端管理工作台
          </Button>
          <Button size="sm" variant="outline" onClick={onOpenAdmin}>
            <ExternalLink />
            打开网页管理后台
          </Button>
        </CardContent>
      </Card>
    </PageContainer>
  );
}

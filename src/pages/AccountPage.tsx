import { Cloud, ExternalLink, Loader2, LogIn, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { StatusView } from "@/lib/tailscale";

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
  onLogin: () => void;
  onLogout: () => void;
  onReauth: () => void;
  onOpenAdmin: () => void;
  onOpenCloud: () => void;
}) {
  const a = status?.account;
  const loggedOut = status?.prefs.loggedOut;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">账号</h1>
        <p className="text-sm text-muted-foreground">
          本机登录与官方客户端相同：点登录后打开系统浏览器，在网页完成身份验证。管理全网设备 /
          DNS / 策略请到「云端管理」用访问令牌。
        </p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">当前身份</CardTitle>
          <CardDescription>
            {loggedOut
              ? "已登出 / 未登录"
              : a?.loginName ||
                (status
                  ? `未读取到账号（状态 ${status.backendState}）。若关掉官方桌面就不正常，请到顶栏点「启动」把服务改挂到 TailCN 内嵌内核，再点「浏览器登录」。`
                  : "未读取到账号信息")}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-3">
            {a?.profilePicUrl ? (
              <img
                src={a.profilePicUrl}
                alt=""
                className="size-12 rounded-full border border-border object-cover"
              />
            ) : (
              <div className="flex size-12 items-center justify-center rounded-full bg-muted text-sm text-muted-foreground">
                ?
              </div>
            )}
            <div>
              <div className="font-medium">{a?.displayName || "—"}</div>
              <div className="text-xs text-muted-foreground">
                {a?.loginName || "—"}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={onLogin}>
              {busy ? <Loader2 className="animate-spin" /> : <LogIn />}
              浏览器登录
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={onReauth}
            >
              强制重新验证
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={onLogout}
            >
              <LogOut />
              登出
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={onOpenAdmin}
            >
              <ExternalLink />
              打开网页后台
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={onOpenCloud}>
              <Cloud />
              云端管理
            </Button>
          </div>
          {status?.adminUrl ? (
            <p className="font-mono text-[11px] text-muted-foreground break-all">
              {status.adminUrl}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">登录 vs 访问令牌</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>
            <span className="font-medium text-foreground">本机登录：</span>
            系统浏览器打开 login.tailscale.com（或你的控制面），用 Google / Microsoft
            等账号验证，让这台电脑加入组网。不能用来改全网 ACL、DNS、审批设备。
          </p>
          {status?.authUrl ? (
            <p className="break-all font-mono text-[11px] text-foreground/80">
              当前登录链接：{status.authUrl}
            </p>
          ) : null}
          <p>
            <span className="font-medium text-foreground">API 访问令牌 / OAuth：</span>
            在「云端管理」填写个人访问令牌，或 OAuth 客户端 ID+密钥（信任凭证，按 scopes
            最小授权）。官方不支持用账号密码直接调 API。
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

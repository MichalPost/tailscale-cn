import { ExternalLink, Loader2, LogIn, LogOut } from "lucide-react";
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
  onOpenAdmin,
}: {
  status: StatusView | null;
  busy: boolean;
  onLogin: () => void;
  onLogout: () => void;
  onOpenAdmin: () => void;
}) {
  const a = status?.account;
  const loggedOut = status?.prefs.loggedOut;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">账号</h1>
        <p className="text-sm text-muted-foreground">
          查看当前登录账号，或重新登录、打开管理后台
        </p>
      </header>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">当前身份</CardTitle>
          <CardDescription>
            {loggedOut
              ? "已登出 / 未登录"
              : a?.loginName || "未读取到账号信息"}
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
              登录 / 重新登录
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
              打开管理后台
            </Button>
          </div>
          {status?.adminUrl ? (
            <p className="font-mono text-[11px] text-muted-foreground break-all">
              {status.adminUrl}
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

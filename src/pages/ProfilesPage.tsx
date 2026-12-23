import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Pencil,
  RefreshCw,
  Server,
  Trash2,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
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
import { Input } from "@/components/ui/input";
import { tsApi, type ProfileView, type StatusView } from "@/lib/tailscale";

export function ProfilesPage({
  status,
  busy,
  onAfterSwitch,
  onGoLogin,
}: {
  status?: StatusView | null;
  busy: boolean;
  onAfterSwitch: () => void;
  onGoLogin?: () => void;
}) {
  const [profiles, setProfiles] = useState<ProfileView[]>([]);
  const [loading, setLoading] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [editingNick, setEditingNick] = useState(false);
  const [nickDraft, setNickDraft] = useState("");
  const [savingNick, setSavingNick] = useState(false);

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    setLoadErr(null);
    try {
      const list = await tsApi.listProfiles();
      setProfiles(list);
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  const handleSwitch = async (p: ProfileView) => {
    setActingId(p.id);
    try {
      await tsApi.switchProfile(p.id);
      toast.success(`已切换至账号档案「${p.nickname || p.account || p.id}」`);
      await loadProfiles();
      onAfterSwitch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setActingId(null);
    }
  };

  const handleRemove = async (p: ProfileView) => {
    setActingId(p.id);
    try {
      await tsApi.removeProfile(p.id);
      toast.success(`已移除账号档案「${p.nickname || p.account || p.id}」`);
      await loadProfiles();
      onAfterSwitch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setActingId(null);
    }
  };

  const handleSaveNickname = async () => {
    setSavingNick(true);
    try {
      await tsApi.setStringPref("nickname", nickDraft.trim());
      toast.success("已更新当前生效档案昵称");
      setEditingNick(false);
      await loadProfiles();
      onAfterSwitch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingNick(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="多账号切换"
        badge={<Badge variant="neutral">{profiles.length} 个档案</Badge>}
        description="在本机保存并快速切换多个组网身份（如公司工作网、个人家庭网或自建 Headscale 网络），无需重复扫码登录。"
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              loading={loading}
              onClick={() => void loadProfiles()}
            >
              <RefreshCw />
              刷新档案
            </Button>
            {onGoLogin ? (
              <Button size="sm" onClick={onGoLogin}>
                <UserPlus />
                登录新账号
              </Button>
            ) : null}
          </>
        }
      />

      <Card elevated>
        <CardHeader>
          <CardTitle>已保存的本机账号档案</CardTitle>
          <CardDescription>
            切换档案后本机虚拟网卡 IP 与在线设备列表将即时切换至目标组网；当前生效档案支持原地修改备注昵称。
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-2.5">
          {loadErr ? (
            <div className="rounded-md border border-destructive/35 bg-destructive-subtle/40 px-3 py-2 text-xs text-destructive">
              读取多账号列表失败：{loadErr}
            </div>
          ) : null}

          {!loading && profiles.length === 0 && !loadErr ? (
            <div className="rounded-md border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-xs text-muted-foreground">
              当前尚未保存任何账号档案。请点击右上角「登录新账号」完成首次绑定。
            </div>
          ) : (
            profiles.map((p) => {
              const title =
                p.nickname || p.account || p.tailnet || `档案 ${p.id}`;
              const isBusy = busy || actingId !== null;
              const ctrlUrl =
                p.controlUrl ||
                (p.selected ? status?.prefs.controlUrl || "" : "");
              const isHeadscale =
                Boolean(ctrlUrl) &&
                !ctrlUrl.includes("tailscale.com");

              return (
                <div
                  key={p.id}
                  className="space-y-2 rounded-lg border border-border bg-card px-3.5 py-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <UserCheck className="size-3.5 shrink-0 text-primary" />
                        <span className="truncate text-xs font-semibold text-foreground">
                          {title}
                        </span>
                        {p.selected ? (
                          <Badge variant="success">
                            <Check className="size-3" />
                            当前生效
                          </Badge>
                        ) : null}
                        <Badge variant={isHeadscale ? "info" : "neutral"}>
                          <Server className="size-3" />
                          {isHeadscale ? "Headscale 控制面" : "官方控制面"}
                        </Badge>
                      </div>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        账号：{p.account || "—"} · 组网：{p.tailnet || "—"}
                        {isHeadscale ? ` · ${ctrlUrl}` : ""}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {p.selected ? (
                        <Button
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            setNickDraft(p.nickname || "");
                            setEditingNick((v) => !v);
                          }}
                        >
                          <Pencil />
                          备注昵称
                        </Button>
                      ) : (
                        <Button
                          size="xs"
                          loading={actingId === p.id}
                          disabled={isBusy}
                          onClick={() => void handleSwitch(p)}
                        >
                          切换至此档案
                        </Button>
                      )}
                      <InlineConfirmButton
                        size="xs"
                        variant="ghost"
                        icon={<Trash2 />}
                        label="移除"
                        confirmLabel="确认移除档案"
                        disabled={isBusy || p.selected}
                        onConfirm={() => handleRemove(p)}
                      />
                    </div>
                  </div>

                  {p.selected && editingNick ? (
                    <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-2">
                      <Input
                        className="min-w-44 flex-1 text-xs"
                        placeholder="输入当前档案昵称，如：家庭 NAS 网 / 公司办公网"
                        value={nickDraft}
                        onChange={(e) => setNickDraft(e.target.value)}
                      />
                      <Button
                        size="xs"
                        loading={savingNick}
                        onClick={() => void handleSaveNickname()}
                      >
                        保存昵称
                      </Button>
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}

import { useEffect, useState } from "react";
import { CloudOff } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
import { SegmentedControl } from "@/components/console/SegmentedControl";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  credsReady,
  emptyCreds,
  getCloudCreds,
  type CloudCreds,
} from "@/lib/cloudApi";
import { AclWorkbench } from "@/pages/cloud/AclWorkbench";
import { CloudDevicesPanel } from "@/pages/cloud/CloudDevicesPanel";
import { CloudDnsAndSettings } from "@/pages/cloud/CloudDnsAndSettings";
import { CloudInvitesPanel } from "@/pages/cloud/CloudInvitesPanel";
import { CloudOpsPanels } from "@/pages/cloud/CloudOpsPanels";
import { CloudUsersAndKeys } from "@/pages/cloud/CloudUsersAndKeys";
import { CredentialsCard } from "@/pages/cloud/CredentialsCard";
import { OpenApiExplorer } from "@/pages/cloud/OpenApiExplorer";

type CloudSection =
  | "devices"
  | "dns-settings"
  | "acl"
  | "users-keys"
  | "invites"
  | "ops"
  | "openapi";

const SECTION_GROUPS: ReadonlyArray<{
  group: string;
  items: ReadonlyArray<{ value: CloudSection; label: string }>;
}> = [
  {
    group: "资源与网络",
    items: [
      { value: "devices", label: "设备治理" },
      { value: "dns-settings", label: "DNS 与组网设置" },
    ],
  },
  {
    group: "访问控制",
    items: [{ value: "acl", label: "策略工作台 (ACL)" }],
  },
  {
    group: "身份与密钥",
    items: [
      { value: "users-keys", label: "成员与授权密钥" },
      { value: "invites", label: "邀请与设备共享" },
    ],
  },
  {
    group: "运维与调试",
    items: [
      { value: "ops", label: "Webhooks 与审计" },
      { value: "openapi", label: "全量 API 调试台" },
    ],
  },
];

export function CloudPage() {
  const [creds, setCreds] = useState<CloudCreds | null>(null);
  const [verifiedInfo, setVerifiedInfo] = useState<string | null>(null);
  const [section, setSection] = useState<CloudSection>("devices");

  useEffect(() => {
    void getCloudCreds().then(setCreds);
  }, []);

  if (!creds) return null;

  const ready = credsReady(creds);

  return (
    <PageContainer wide>
      <PageHeader
        title="云端管理工作台"
        badge={
          <Badge variant={ready ? "success" : "warning"}>
            {ready ? "Control API v2 已就绪" : "待配置 API 凭据"}
          </Badge>
        }
        description="无需登录英文网页后台，在桌面端一站式完成全网设备准入、路由批复、分流 DNS、图形化零信任 ACL 策略、授权密钥与 68 个官方控制面接口治理。"
      />

      <CredentialsCard
        creds={creds}
        verifiedInfo={verifiedInfo}
        onVerified={(saved, summary) => {
          setCreds(saved);
          setVerifiedInfo(summary);
        }}
        onCleared={() => {
          setCreds(emptyCreds());
          setVerifiedInfo(null);
        }}
      />

      {!ready ? (
        <Card className="border-dashed">
          <CardHeader className="items-center text-center">
            <CloudOff className="size-8 text-muted-foreground" />
            <CardTitle>尚未绑定云端控制面凭据</CardTitle>
            <CardDescription>
              请在上方卡片填入 Tailscale API 访问令牌（<code className="font-mono">tskey-api-...</code>）或 OAuth 客户端凭据并点击「验证连通并保存凭据」，即可解锁全部云端治理面板。
            </CardDescription>
          </CardHeader>
          <CardContent />
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2">
            {SECTION_GROUPS.map((grp) => (
              <div key={grp.group} className="flex items-center gap-1.5">
                <span className="px-1.5 text-[11px] font-medium text-muted-foreground">
                  {grp.group}
                </span>
                <SegmentedControl
                  ariaLabel={grp.group}
                  value={section}
                  options={grp.items}
                  onChange={setSection}
                />
              </div>
            ))}
          </div>

          {section === "devices" ? <CloudDevicesPanel creds={creds} /> : null}
          {section === "dns-settings" ? (
            <CloudDnsAndSettings creds={creds} />
          ) : null}
          {section === "acl" ? <AclWorkbench creds={creds} /> : null}
          {section === "users-keys" ? (
            <CloudUsersAndKeys creds={creds} />
          ) : null}
          {section === "invites" ? <CloudInvitesPanel creds={creds} /> : null}
          {section === "ops" ? <CloudOpsPanels creds={creds} /> : null}
          {section === "openapi" ? <OpenApiExplorer creds={creds} /> : null}
        </div>
      )}
    </PageContainer>
  );
}

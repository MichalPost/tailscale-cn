import { useEffect, useState } from "react";
import { CloudOff } from "lucide-react";
import { PageContainer, PageHeader } from "@/components/console/PageHeader";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { InlineCode } from "@/components/ui/code";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
        title="云端控制面治理工作台"
        badge={
          <Badge variant={ready ? "success" : "warning"}>
            {ready ? "Control API v2 已连通" : "待配置 API 凭据"}
          </Badge>
        }
        description="一站式完成全网设备批量准入、子网路由差异批复、可视化分流 DNS、无损注释 HuJSON 策略编排、连通矩阵模拟与 68 个官方控制面接口治理。"
      />

      <CredentialsCard
        creds={creds}
        verifiedInfo={verifiedInfo}
        onVerified={(saved: CloudCreds, summary: string) => {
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
              请在上方卡片填入 Tailscale API 访问令牌（
              <InlineCode>tskey-api-...</InlineCode>
              ）或 OAuth 客户端凭据并点击「验证连通并保存凭据」，即可解锁全部云端治理面板。
            </CardDescription>
          </CardHeader>
          <CardContent />
        </Card>
      ) : (
        <Tabs
          value={section}
          onValueChange={(v) => setSection(v as CloudSection)}
        >
          <TabsList className="w-full justify-start">
            <TabsTrigger value="devices">设备与路由审批</TabsTrigger>
            <TabsTrigger value="acl">无损策略工作台 (ACL)</TabsTrigger>
            <TabsTrigger value="dns-settings">分流 DNS 与全局设置</TabsTrigger>
            <TabsTrigger value="users-keys">成员与授权密钥</TabsTrigger>
            <TabsTrigger value="invites">成员邀请与设备共享</TabsTrigger>
            <TabsTrigger value="ops">Webhooks 与审计日志</TabsTrigger>
            <TabsTrigger value="openapi">OpenAPI 调试台</TabsTrigger>
          </TabsList>

          <TabsContent value="devices">
            <CloudDevicesPanel creds={creds} />
          </TabsContent>
          <TabsContent value="acl">
            <AclWorkbench creds={creds} />
          </TabsContent>
          <TabsContent value="dns-settings">
            <CloudDnsAndSettings creds={creds} />
          </TabsContent>
          <TabsContent value="users-keys">
            <CloudUsersAndKeys creds={creds} />
          </TabsContent>
          <TabsContent value="invites">
            <CloudInvitesPanel creds={creds} />
          </TabsContent>
          <TabsContent value="ops">
            <CloudOpsPanels creds={creds} />
          </TabsContent>
          <TabsContent value="openapi">
            <OpenApiExplorer creds={creds} />
          </TabsContent>
        </Tabs>
      )}
    </PageContainer>
  );
}

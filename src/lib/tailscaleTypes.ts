export type PathKind =
  | "self"
  | "direct"
  | "derp"
  | "peer-relay"
  | "idle"
  | "offline";

export type BoolPrefFlag =
  | "accept-routes"
  | "accept-dns"
  | "ssh"
  | "shields-up"
  | "exit-node-allow-lan-access"
  | "advertise-exit-node"
  | "advertise-connector"
  | "webclient"
  | "update-check"
  | "auto-update"
  | "snat-subnet-routes"
  | "stateful-filtering"
  | "unattended";

export type StringPrefFlag =
  | "advertise-routes"
  | "hostname"
  | "relay-server-port"
  | "relay-server-static-endpoints"
  | "exit-node"
  | "nickname";

export const PREF_LABELS: Record<string, string> = {
  "accept-routes": "接受子网路由",
  "accept-dns": "使用组网 DNS (MagicDNS)",
  ssh: "Tailscale SSH 服务端",
  "shields-up": "阻止传入连接 (Shields Up)",
  "exit-node-allow-lan-access": "允许访问本机局域网",
  "advertise-exit-node": "将本机设为出口节点",
  "advertise-connector": "宣告为应用连接器",
  webclient: "本机网页管理 (5252)",
  "update-check": "内核更新检查",
  "auto-update": "内核自动安装更新",
  "snat-subnet-routes": "子网路由源地址转换 (SNAT)",
  "stateful-filtering": "状态包过滤防护",
  unattended: "无人值守运行",
  "advertise-routes": "宣告子网路由",
  hostname: "本机设备名",
  "relay-server-port": "节点中继服务端口",
  "relay-server-static-endpoints": "节点中继静态端点",
  "exit-node": "出口节点",
  nickname: "账号档案昵称",
};

export interface PeerLocationView {
  country: string;
  countryCode: string;
  city: string;
  cityCode: string;
  latitude?: number | null;
  longitude?: number | null;
}

export interface CurrentTailnetView {
  name: string;
  magicDnsSuffix: string;
  magicDnsEnabled: boolean;
}

export interface PeerView {
  id: string;
  hostname: string;
  dnsName: string;
  online: boolean;
  active: boolean;
  os: string;
  ips: string[];
  relay: string;
  curAddr: string;
  peerRelay: string;
  pathKind: PathKind | string;
  rxBytes: number;
  txBytes: number;
  exitNode: boolean;
  exitNodeOption: boolean;
  userName: string;
  tags: string[];
  keyExpiry: string;
  expired: boolean;
  lastSeen: string;
  isSelfUser?: boolean;
  taildropTarget?: boolean;
  noFileSharingReason?: string;
  protocol?: string;
  isPostQuantum?: boolean;
  sshEnabled?: boolean;
  allowedIps?: string[];
  primaryRoutes?: string[];
  location?: PeerLocationView | null;
}

export interface PrefsView {
  wantRunning: boolean;
  corpDns: boolean;
  routeAll: boolean;
  runSsh: boolean;
  shieldsUp: boolean;
  exitNodeId: string;
  exitNodeIp: string;
  exitNodeAllowLanAccess: boolean;
  advertiseRoutes: string[];
  advertiseExitNode: boolean;
  advertiseConnector: boolean;
  relayServerPort: string;
  relayServerStaticEndpoints?: string;
  webclient: boolean;
  loggedOut: boolean;
  hostname: string;
  controlUrl: string;
  autoUpdateCheck: boolean;
  autoUpdateApply: boolean;
  unattended: boolean;
  nickname: string;
  snatSubnetRoutes?: boolean;
  statefulFiltering?: boolean;
  sshServerSupported?: boolean;
  autoUpdateSupported?: boolean;
}

export interface AccountView {
  loginName: string;
  displayName: string;
  profilePicUrl: string;
}

export interface PathSummary {
  online: number;
  direct: number;
  derp: number;
  peerRelay: number;
  idle: number;
  offline: number;
}

export interface LoginResultView {
  message: string;
  authUrl: string;
  browserOpened: boolean;
  alreadyLoggedIn: boolean;
}

export interface StatusView {
  backendState: string;
  version: string;
  tun?: boolean;
  selfHost: string;
  selfDns: string;
  selfIps: string[];
  selfRelay: string;
  magicDnsSuffix: string;
  peers: PeerView[];
  prefs: PrefsView;
  account: AccountView;
  pathSummary: PathSummary;
  source: string;
  adminUrl: string;
  authUrl: string;
  selfTags: string[];
  selfKeyExpiry: string;
  selfExpired: boolean;
  health?: string[];
  certDomains?: string[];
  currentTailnet?: CurrentTailnetView | null;
}

export interface IpForwardHint {
  ok: boolean;
  registryPersistent?: boolean;
  detail: string;
  steps: string[];
}

export interface LockGuide {
  rawStatus: string;
  enabledGuess: boolean;
  nodeKey?: string;
  signingKeys?: string[];
  filteredPeers?: string[];
  tips: string[];
}

export interface ServeMappingView {
  id: string;
  host: string;
  listenPort: string;
  protocol: string;
  path: string;
  proxy: string;
  targetHost: string;
  targetPort: string;
  funnel: boolean;
  kind: string;
  url: string;
}

export interface ServeStatusView {
  rawJson: string;
  summary: string;
  mappings: ServeMappingView[];
}

export interface KernelInfo {
  bundled: boolean;
  cliPath: string;
  daemonPath: string;
  versionFile: string;
  ready: boolean;
  detail: string;
  serviceImage: string;
  serviceOurs: boolean;
  wintunPresent?: boolean;
  firewallReady?: boolean;
  localApiFast?: boolean;
}

export interface ProfileView {
  id: string;
  nickname: string;
  tailnet: string;
  account: string;
  controlUrl?: string;
  selected: boolean;
}

export interface DriveShareView {
  name: string;
  path: string;
  asUser: string;
}

export interface WaitingFileView {
  name: string;
  size: number;
}

export interface PathStatView {
  path: string;
  isDir: boolean;
  sizeBytes: number;
  fileCount: number;
}

export interface PingResultView {
  target: string;
  latencyMs: number | null;
  direct: boolean;
  endpoint: string;
  relay: string;
  raw: string;
}

export interface LocalPortInfo {
  port: number;
  bindAddr: string;
  pid?: number | null;
  processName: string;
  hint: string;
}

export interface EndpointProbeView {
  ok: boolean;
  status?: number | null;
  latencyMs: number;
  detail: string;
}

export interface DriveMountItem {
  letter: string;
  remoteUrl: string;
  status: string;
}

export interface DriveMountsOverview {
  availableLetters: string[];
  mounted: DriveMountItem[];
}

export interface WebClientStatus {
  supported: boolean;
  running: boolean;
  startType: string;
  basicAuthLevel: number;
  detail: string;
}

export interface DoctorCheckItem {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail" | string;
  detail: string;
  fixAction?: string | null;
}

export interface DoctorReportView {
  score: number;
  summary: string;
  checks: DoctorCheckItem[];
}

export interface BuildMetadataView {
  appVersion: string;
  gitSha: string;
  buildDate: string;
  targetTriple: string;
  repoSlug: string;
  bundledKernelVersion: string;
  wintunVersion: string;
}

export interface GithubReleaseView {
  currentVersion: string;
  latestTag: string;
  hasUpdate: boolean;
  publishedAt: string;
  notes: string;
  htmlUrl: string;
  nsisUrl: string;
  msiUrl: string;
  sha256Url: string;
}

export type QuickConnectKind = "rdp" | "ssh" | "smb" | "explorer";

export function primaryPeerIp(peer: Pick<PeerView, "ips">): string {
  return peer.ips.find((ip) => ip.includes(".")) || peer.ips[0] || "";
}

export function pathKindLabel(kind?: string): string {
  switch (kind) {
    case "self":
      return "本机";
    case "direct":
      return "直连";
    case "derp":
      return "DERP 中继";
    case "peer-relay":
      return "节点中继";
    case "idle":
      return "空闲";
    case "offline":
      return "离线";
    default:
      return "未知";
  }
}

export function backendStateLabel(s?: string): string {
  switch (s) {
    case "Running":
      return "运行中";
    case "Stopped":
      return "已断开";
    case "Starting":
      return "启动中";
    case "NeedsLogin":
      return "等待登录";
    case "NeedsMachineAuth":
      return "等待审批";
    case "Stopping":
      return "断开中";
    case "NoState":
      return "已就绪·未连接";
    default:
      return s || "服务未运行";
  }
}

export function resolveExitNodeDisplay(status: StatusView | null): string {
  if (!status) return "未设置";
  const rawIp = status.prefs.exitNodeIp;
  const rawId = status.prefs.exitNodeId;
  if (!rawIp && !rawId) return "未设置";
  const matched = status.peers.find(
    (p) =>
      p.exitNode ||
      (rawId && p.id === rawId) ||
      (rawIp && p.ips.includes(rawIp)),
  );
  if (matched) {
    return matched.hostname || matched.dnsName || rawIp || rawId;
  }
  return rawIp || rawId;
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v < 10 && i > 0 ? v.toFixed(1) : Math.round(v)} ${u[i]}`;
}

export * from "@/lib/directTypes";

function prefsSignature(pr: PrefsView): string {
  return [
    pr.wantRunning ? 1 : 0,
    pr.corpDns ? 1 : 0,
    pr.routeAll ? 1 : 0,
    pr.runSsh ? 1 : 0,
    pr.shieldsUp ? 1 : 0,
    pr.exitNodeId,
    pr.exitNodeIp,
    pr.exitNodeAllowLanAccess ? 1 : 0,
    pr.advertiseRoutes.join(","),
    pr.advertiseExitNode ? 1 : 0,
    pr.advertiseConnector ? 1 : 0,
    pr.relayServerPort,
    pr.relayServerStaticEndpoints,
    pr.webclient ? 1 : 0,
    pr.loggedOut ? 1 : 0,
    pr.hostname,
    pr.controlUrl,
    pr.unattended ? 1 : 0,
    pr.nickname,
    pr.snatSubnetRoutes ? 1 : 0,
    pr.statefulFiltering ? 1 : 0,
  ].join("|");
}

/**
 * 结构化拓扑/配置指纹（剥离每 4 秒心跳跳动的 rxBytes/txBytes 并消除 JSON.stringify 分配）：
 * 仅当节点在线状态、连接路径、端点、偏好设置或告警发生变化时才更新 React status 引用，
 * 彻底消除非流量页面每 4 秒无效全树重渲染。
 */
export function structuralStatusSignature(s: StatusView | null): string {
  if (!s) return "null";
  const peerSig = s.peers
    .map(
      (p) =>
        `${p.id}:${p.online ? 1 : 0}:${p.pathKind}:${p.curAddr}:${p.relay}:${p.peerRelay}:${p.exitNode ? 1 : 0}:${p.exitNodeOption ? 1 : 0}:${p.isPostQuantum ? 1 : 0}:${p.expired ? 1 : 0}`,
    )
    .join("|");
  return [
    s.backendState,
    s.selfHost,
    s.selfIps.join(","),
    s.selfRelay,
    s.account.loginName,
    s.account.displayName,
    s.currentTailnet?.name || "",
    s.authUrl,
    s.source,
    (s.health || []).join(";"),
    prefsSignature(s.prefs),
    peerSig,
  ].join("::");
}

export const statusSignature = structuralStatusSignature;

export function keyExpiryLabel(iso?: string, expired?: boolean, nowMs?: number): string | null {
  if (expired) return "密钥已过期";
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const base = nowMs ?? Date.now();
  const days = Math.ceil((t - base) / (24 * 3600 * 1000));
  if (days < 0) return "密钥已过期";
  if (days === 0) return "密钥今日到期";
  if (days <= 14) return `密钥 ${days} 天后到期`;
  if (days <= 60) return `密钥约 ${Math.ceil(days / 7)} 周后到期`;
  return null;
}

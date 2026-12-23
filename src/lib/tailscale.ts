import { invoke } from "@tauri-apps/api/core";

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

export interface StatusView {
  backendState: string;
  version: string;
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
}

export interface IpForwardHint {
  ok: boolean;
  detail: string;
  steps: string[];
}

export interface LockGuide {
  rawStatus: string;
  enabledGuess: boolean;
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

export interface PingResultView {
  target: string;
  latencyMs: number | null;
  direct: boolean;
  endpoint: string;
  relay: string;
  raw: string;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function invokeTs<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauriRuntime()) {
    throw new Error("当前运行在浏览器预览环境，桌面组网 IPC 仅在 TailCN 客户端窗口内可用。");
  }
  return invoke<T>(cmd, args);
}

/** 全站严格统一的连接路径中文术语 */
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

/** 全站严格统一的服务与连接状态中文术语 */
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

export function statusSignature(s: StatusView | null): string {
  if (!s) return "null";
  const peerSig = s.peers
    .map(
      (p) =>
        `${p.id}:${p.online ? 1 : 0}:${p.pathKind}:${p.curAddr}:${p.exitNode ? 1 : 0}:${p.rxBytes}:${p.txBytes}`,
    )
    .join("|");
  return [
    s.backendState,
    s.selfHost,
    s.selfIps.join(","),
    s.selfRelay,
    s.authUrl,
    s.source,
    JSON.stringify(s.prefs),
    peerSig,
  ].join("::");
}

export const tsApi = {
  probe: () => invokeTs<string>("ts_probe"),
  status: () => invokeTs<StatusView>("ts_status"),
  setRunning: (want: boolean) => invokeTs<string>("ts_set_running", { want }),
  setPref: (flag: BoolPrefFlag | string, value: boolean) =>
    invokeTs<string>("ts_set_pref", { flag, value }),
  setStringPref: (flag: StringPrefFlag | string, value: string) =>
    invokeTs<string>("ts_set_string_pref", { flag, value }),
  setExitNode: (target: string | null) =>
    invokeTs<string>("ts_set_exit_node", { target }),
  ping: (target: string) => invokeTs<string>("ts_ping", { target }),
  pingDetailed: (target: string) =>
    invokeTs<PingResultView>("ts_ping_detailed", { target }),
  login: (loginServer?: string) =>
    invokeTs<string>("ts_login", { loginServer: loginServer?.trim() || null }),
  forceReauth: (loginServer?: string) =>
    invokeTs<string>("ts_force_reauth", {
      loginServer: loginServer?.trim() || null,
    }),
  logout: () => invokeTs<string>("ts_logout"),
  version: () => invokeTs<string>("ts_version"),
  netcheck: () => invokeTs<string>("ts_netcheck"),
  exitNodeSuggest: () => invokeTs<string>("ts_exit_node_suggest"),
  exitNodeList: () => invokeTs<string>("ts_exit_node_list"),
  fileTargets: () => invokeTs<string>("ts_file_targets"),
  waitingFiles: () => invokeTs<WaitingFileView[]>("ts_waiting_files"),
  defaultDownloadDir: () => invokeTs<string>("ts_default_download_dir"),
  fileSend: (paths: string[], target: string) =>
    invokeTs<string>("ts_file_send", { paths, target }),
  fileReceive: (dir: string, conflict?: string) =>
    invokeTs<string>("ts_file_receive", { dir, conflict }),
  serveStatus: () => invokeTs<ServeStatusView>("ts_serve_status"),
  serveSet: (target: string, funnel: boolean) =>
    invokeTs<string>("ts_serve_set", { target, funnel }),
  servePublish: (
    target: string,
    path: string,
    funnel: boolean,
    listenPort?: string,
    protocol?: string,
  ) =>
    invokeTs<string>("ts_serve_publish", {
      target,
      path,
      funnel,
      listenPort: listenPort || null,
      protocol: protocol || null,
    }),
  serveRemove: (
    listenPort: string,
    protocol: string,
    path: string,
    funnel: boolean,
  ) =>
    invokeTs<string>("ts_serve_remove", {
      listenPort,
      protocol,
      path,
      funnel,
    }),
  serveReset: (funnel: boolean) => invokeTs<string>("ts_serve_reset", { funnel }),
  kernelInfo: () => invokeTs<KernelInfo>("ts_kernel_info"),
  ensureKernel: () => invokeTs<string>("ts_ensure_kernel"),
  wakeKernel: () => invokeTs<string>("ts_wake_kernel"),
  stopKernel: () => invokeTs<string>("ts_stop_kernel"),
  listProfiles: () => invokeTs<ProfileView[]>("ts_list_profiles"),
  switchProfile: (id: string) => invokeTs<string>("ts_switch_profile", { id }),
  removeProfile: (id: string) => invokeTs<string>("ts_remove_profile", { id }),
  driveList: () => invokeTs<DriveShareView[]>("ts_drive_list"),
  driveShare: (name: string, path: string) =>
    invokeTs<string>("ts_drive_share", { name, path }),
  driveUnshare: (name: string) => invokeTs<string>("ts_drive_unshare", { name }),
  driveRename: (oldName: string, newName: string) =>
    invokeTs<string>("ts_drive_rename", { oldName, newName }),
  lockStatus: () => invokeTs<string>("ts_lock_status"),
  lockGuide: () => invokeTs<LockGuide>("ts_lock_guide"),
  ipAddrs: () => invokeTs<string>("ts_ip_addrs"),
  whois: (target: string) => invokeTs<string>("ts_whois", { target }),
  webclientUrl: () => invokeTs<string>("ts_webclient_url"),
  ipForwardHint: () => invokeTs<IpForwardHint>("ts_ip_forward_hint"),
  dnsQuery: (name: string) => invokeTs<string>("ts_dns_query", { name }),
  clientUpdateCheck: () => invokeTs<string>("ts_client_update_check"),
  bugreport: () => invokeTs<string>("ts_bugreport"),
  metricsPrint: () => invokeTs<string>("ts_metrics_print"),
  appcRoutes: () => invokeTs<string>("ts_appc_routes"),
  setShortcutEnabled: (enabled: boolean) =>
    invokeTs<boolean>("ts_set_shortcut_enabled", { enabled }),
  isShortcutEnabled: () => invokeTs<boolean>("ts_is_shortcut_enabled"),
};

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

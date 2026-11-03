import { invoke } from "@tauri-apps/api/core";

export type PathKind =
  | "self"
  | "direct"
  | "derp"
  | "peer-relay"
  | "idle"
  | "offline";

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
  /** 需要登录时由内核给出的浏览器验证链接（与官方客户端相同） */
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

export function pathKindLabel(kind?: string) {
  switch (kind) {
    case "self":
      return "本机";
    case "direct":
      return "直连";
    case "derp":
      return "中继";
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

export function backendStateLabel(s?: string) {
  switch (s) {
    case "Running":
      return "运行中";
    case "Stopped":
      return "已停止";
    case "Starting":
      return "启动中";
    case "NeedsLogin":
      return "需要登录";
    case "NeedsMachineAuth":
      return "等待授权";
    case "Stopping":
      return "停止中";
    case "NoState":
      return "已启动·未连接";
    default:
      return s || "未知";
  }
}

export function formatBytes(n: number) {
  if (!n) return "0 B";
  const u = ["B", "KB", "MB", "GB"];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v < 10 && i > 0 ? v.toFixed(1) : Math.round(v)} ${u[i]}`;
}

export const tsApi = {
  probe: () => invoke<string>("ts_probe"),
  status: () => invoke<StatusView>("ts_status"),
  setRunning: (want: boolean) => invoke<string>("ts_set_running", { want }),
  setPref: (flag: string, value: boolean) =>
    invoke<string>("ts_set_pref", { flag, value }),
  setStringPref: (flag: string, value: string) =>
    invoke<string>("ts_set_string_pref", { flag, value }),
  setExitNode: (target: string | null) =>
    invoke<string>("ts_set_exit_node", { target }),
  ping: (target: string) => invoke<string>("ts_ping", { target }),
  login: () => invoke<string>("ts_login"),
  logout: () => invoke<string>("ts_logout"),
  version: () => invoke<string>("ts_version"),
  netcheck: () => invoke<string>("ts_netcheck"),
  exitNodeSuggest: () => invoke<string>("ts_exit_node_suggest"),
  fileTargets: () => invoke<string>("ts_file_targets"),
  fileSend: (paths: string[], target: string) =>
    invoke<string>("ts_file_send", { paths, target }),
  fileReceive: (dir: string, conflict?: string) =>
    invoke<string>("ts_file_receive", { dir, conflict }),
  serveStatus: () => invoke<ServeStatusView>("ts_serve_status"),
  serveSet: (target: string, funnel: boolean) =>
    invoke<string>("ts_serve_set", { target, funnel }),
  servePublish: (target: string, path: string, funnel: boolean) =>
    invoke<string>("ts_serve_publish", { target, path, funnel }),
  serveReset: (funnel: boolean) => invoke<string>("ts_serve_reset", { funnel }),
  kernelInfo: () => invoke<KernelInfo>("ts_kernel_info"),
  ensureKernel: () => invoke<string>("ts_ensure_kernel"),
  wakeKernel: () => invoke<string>("ts_wake_kernel"),
  /** Stop Windows Tailscale service (daemon). Not the same as setRunning(false). */
  stopKernel: () => invoke<string>("ts_stop_kernel"),
  listProfiles: () => invoke<ProfileView[]>("ts_list_profiles"),
  switchProfile: (id: string) => invoke<string>("ts_switch_profile", { id }),
  removeProfile: (id: string) => invoke<string>("ts_remove_profile", { id }),
  driveList: () => invoke<DriveShareView[]>("ts_drive_list"),
  driveShare: (name: string, path: string) =>
    invoke<string>("ts_drive_share", { name, path }),
  driveUnshare: (name: string) => invoke<string>("ts_drive_unshare", { name }),
  driveRename: (oldName: string, newName: string) =>
    invoke<string>("ts_drive_rename", { oldName, newName }),
  lockStatus: () => invoke<string>("ts_lock_status"),
  ipAddrs: () => invoke<string>("ts_ip_addrs"),
  whois: (target: string) => invoke<string>("ts_whois", { target }),
  webclientUrl: () => invoke<string>("ts_webclient_url"),
  ipForwardHint: () => invoke<IpForwardHint>("ts_ip_forward_hint"),
  dnsQuery: (name: string) => invoke<string>("ts_dns_query", { name }),
  lockGuide: () => invoke<LockGuide>("ts_lock_guide"),
  clientUpdateCheck: () => invoke<string>("ts_client_update_check"),
  bugreport: () => invoke<string>("ts_bugreport"),
  forceReauth: () => invoke<string>("ts_force_reauth"),
  exitNodeList: () => invoke<string>("ts_exit_node_list"),
  metricsPrint: () => invoke<string>("ts_metrics_print"),
  appcRoutes: () => invoke<string>("ts_appc_routes"),
};

/** 密钥到期倒计时文案 */
export function keyExpiryLabel(iso?: string, expired?: boolean): string | null {
  if (expired) return "密钥已过期";
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const days = Math.ceil((t - Date.now()) / (24 * 3600 * 1000));
  if (days < 0) return "密钥已过期";
  if (days === 0) return "密钥今天到期";
  if (days <= 14) return `密钥约 ${days} 天后到期`;
  if (days <= 60) return `密钥约 ${Math.ceil(days / 7)} 周后到期`;
  return null;
}

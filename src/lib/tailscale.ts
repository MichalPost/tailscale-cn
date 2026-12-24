import { invoke } from "@tauri-apps/api/core";
import type { PageId } from "@/lib/pages";
import type {
  BatchDirectUpgradeReportView,
  BoolPrefFlag,
  BuildMetadataView,
  DirectUpgradeResultView,
  DoctorReportView,
  DriveMountsOverview,
  DriveShareView,
  EndpointProbeView,
  GithubReleaseView,
  IpForwardHint,
  KernelInfo,
  LocalPortInfo,
  LockGuide,
  LoginResultView,
  NetcheckReportView,
  PathStatView,
  PingResultView,
  ProfileView,
  QuickConnectKind,
  ServeStatusView,
  StatusView,
  StringPrefFlag,
  WaitingFileView,
  WebClientStatus,
} from "@/lib/tailscaleTypes";

export * from "@/lib/tailscaleTypes";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function invokeTs<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauriRuntime()) {
    throw new Error("当前运行在浏览器预览环境，桌面组网 IPC 仅在 TailCN 客户端窗口内可用。");
  }
  return invoke<T>(cmd, args);
}

export const tsApi = {
  probe: () => invokeTs<string>("ts_probe"),
  status: () => invokeTs<StatusView>("ts_status"),
  derpMap: () => invokeTs<Record<string, string>>("ts_derp_map"),
  netcheckStructured: () =>
    invokeTs<NetcheckReportView>("ts_netcheck_structured"),
  upgradePeerDirect: (target: string) =>
    invokeTs<DirectUpgradeResultView>("ts_upgrade_peer_direct", { target }),
  batchUpgradeDirect: () =>
    invokeTs<BatchDirectUpgradeReportView>("ts_batch_upgrade_direct"),
  rebindAndPunch: () => invokeTs<string>("ts_rebind_and_punch"),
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
    invokeTs<LoginResultView>("ts_login", { loginServer: loginServer?.trim() || null }),
  forceReauth: (loginServer?: string) =>
    invokeTs<LoginResultView>("ts_force_reauth", {
      loginServer: loginServer?.trim() || null,
    }),
  openUrl: (url: string) => invokeTs<void>("ts_open_url", { url }),
  logout: () => invokeTs<string>("ts_logout"),
  version: () => invokeTs<string>("ts_version"),
  netcheck: () => invokeTs<string>("ts_netcheck"),
  exitNodeSuggest: () => invokeTs<string>("ts_exit_node_suggest"),
  exitNodeList: () => invokeTs<string>("ts_exit_node_list"),
  fileTargets: () => invokeTs<string>("ts_file_targets"),
  waitingFiles: () => invokeTs<WaitingFileView[]>("ts_waiting_files"),
  statPaths: (paths: string[]) =>
    invokeTs<PathStatView[]>("ts_stat_paths", { paths }),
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
  scanLocalPorts: () => invokeTs<LocalPortInfo[]>("ts_scan_local_ports"),
  probeEndpoint: (url: string) =>
    invokeTs<EndpointProbeView>("ts_probe_endpoint", { url }),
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
  webclientStatus: () => invokeTs<WebClientStatus>("ts_webclient_status"),
  ensureWebclient: () => invokeTs<WebClientStatus>("ts_ensure_webclient"),
  driveMounts: () => invokeTs<DriveMountsOverview>("ts_drive_mounts"),
  driveMountLetter: (
    letter: string,
    subpath: string | null,
    persistent: boolean,
  ) =>
    invokeTs<string>("ts_drive_mount_letter", {
      letter,
      subpath: subpath?.trim() || null,
      persistent,
    }),
  driveUnmountLetter: (letter: string) =>
    invokeTs<string>("ts_drive_unmount_letter", { letter }),
  lockStatus: () => invokeTs<string>("ts_lock_status"),
  lockGuide: () => invokeTs<LockGuide>("ts_lock_guide"),
  lockAction: (action: string, keyArg: string) =>
    invokeTs<string>("ts_lock_action", { action, keyArg }),
  ipAddrs: () => invokeTs<string>("ts_ip_addrs"),
  whois: (target: string) => invokeTs<string>("ts_whois", { target }),
  webclientUrl: () => invokeTs<string>("ts_webclient_url"),
  ipForwardHint: () => invokeTs<IpForwardHint>("ts_ip_forward_hint"),
  enableIpForward: () => invokeTs<IpForwardHint>("ts_enable_ip_forward"),
  fixClashBypass: (controllerUrl?: string, secret?: string) =>
    invokeTs<string>("ts_fix_clash_bypass", {
      controllerUrl: controllerUrl?.trim() || null,
      secret: secret?.trim() || null,
    }),
  dnsQuery: (name: string) => invokeTs<string>("ts_dns_query", { name }),
  clientUpdateCheck: () => invokeTs<string>("ts_client_update_check"),
  bugreport: () => invokeTs<string>("ts_bugreport"),
  metricsPrint: () => invokeTs<string>("ts_metrics_print"),
  appcRoutes: () => invokeTs<string>("ts_appc_routes"),
  quickConnect: (kind: QuickConnectKind, target: string) =>
    invokeTs<string>("ts_quick_connect", { kind, target }),
  doctorRun: () => invokeTs<DoctorReportView>("ts_doctor_run"),
  buildMetadata: () => invokeTs<BuildMetadataView>("ts_build_metadata"),
  checkGithubRelease: (repo?: string) =>
    invokeTs<GithubReleaseView>("ts_check_github_release", {
      repo: repo?.trim() || null,
    }),
  setShortcutEnabled: (enabled: boolean) =>
    invokeTs<boolean>("ts_set_shortcut_enabled", { enabled }),
  isShortcutEnabled: () => invokeTs<boolean>("ts_is_shortcut_enabled"),
  trayNavigate: (page?: PageId | null) =>
    invokeTs<void>("ts_tray_navigate", { page: page || null }),
  trayHide: () => invokeTs<void>("ts_tray_hide"),
  trayQuit: () => invokeTs<void>("ts_tray_quit"),
};

export const ts = tsApi;

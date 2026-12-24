import { lazy, memo, Suspense } from "react";
import type { PageId } from "@/components/AppShell";
import type { DeviceDrillFilter } from "@/components/ConclusionStrip";
import { PageFallback } from "@/components/PageFallback";
import type {
  KernelInfo,
  PeerView,
  ServeStatusView,
  StatusView,
} from "@/lib/tailscale";
import type { TelemetrySnapshot } from "@/lib/telemetry";

export const PAGE_LOADERS = {
  overview: () => import("@/pages/OverviewPage"),
  direct: () => import("@/pages/DirectPage"),
  topology: () => import("@/pages/TopologyPage"),
  devices: () => import("@/pages/DevicesPage"),
  exit: () => import("@/pages/ExitPage"),
  network: () => import("@/pages/NetworkPage"),
  prefs: () => import("@/pages/PrefsPage"),
  files: () => import("@/pages/FilesPage"),
  drive: () => import("@/pages/DrivePage"),
  serve: () => import("@/pages/ServePage"),
  tools: () => import("@/pages/ToolsPage"),
  profiles: () => import("@/pages/ProfilesPage"),
  cloud: () => import("@/pages/CloudPage"),
  account: () => import("@/pages/AccountPage"),
  about: () => import("@/pages/AboutPage"),
} as const;

export const PAGE_IDS = Object.keys(PAGE_LOADERS) as PageId[];

const OverviewPage = lazy(() =>
  PAGE_LOADERS.overview().then((m) => ({ default: m.OverviewPage })),
);
const DirectPage = lazy(() =>
  PAGE_LOADERS.direct().then((m) => ({ default: m.DirectPage })),
);
const TopologyPage = lazy(() =>
  PAGE_LOADERS.topology().then((m) => ({ default: m.TopologyPage })),
);
const DevicesPage = lazy(() =>
  PAGE_LOADERS.devices().then((m) => ({ default: m.DevicesPage })),
);
const ExitPage = lazy(() =>
  PAGE_LOADERS.exit().then((m) => ({ default: m.ExitPage })),
);
const NetworkPage = lazy(() =>
  PAGE_LOADERS.network().then((m) => ({ default: m.NetworkPage })),
);
const PrefsPage = lazy(() =>
  PAGE_LOADERS.prefs().then((m) => ({ default: m.PrefsPage })),
);
const FilesPage = lazy(() =>
  PAGE_LOADERS.files().then((m) => ({ default: m.FilesPage })),
);
const DrivePage = lazy(() =>
  PAGE_LOADERS.drive().then((m) => ({ default: m.DrivePage })),
);
const ServePage = lazy(() =>
  PAGE_LOADERS.serve().then((m) => ({ default: m.ServePage })),
);
const ToolsPage = lazy(() =>
  PAGE_LOADERS.tools().then((m) => ({ default: m.ToolsPage })),
);
const ProfilesPage = lazy(() =>
  PAGE_LOADERS.profiles().then((m) => ({ default: m.ProfilesPage })),
);
const CloudPage = lazy(() =>
  PAGE_LOADERS.cloud().then((m) => ({ default: m.CloudPage })),
);
const AccountPage = lazy(() =>
  PAGE_LOADERS.account().then((m) => ({ default: m.AccountPage })),
);
const AboutPage = lazy(() =>
  PAGE_LOADERS.about().then((m) => ({ default: m.AboutPage })),
);

export interface PageRouterProps {
  page: PageId;
  status: StatusView | null;
  kernel: KernelInfo | null;
  telemetry: TelemetrySnapshot;
  derpNames: Record<string, string>;
  actionBusy: boolean;
  manualRefreshing: boolean;
  pendingAction: string | null;
  initializing?: boolean;
  authUrl?: string;
  deviceFilterPreset: DeviceDrillFilter;
  onFilterChange: (next: DeviceDrillFilter) => void;
  onDrillDevices: (next: DeviceDrillFilter) => void;
  onInspectPeer: (peer: PeerView) => void;
  onNavigate: (next: PageId) => void;
  onRefresh: () => void;
  onToggleRunning: (want: boolean) => Promise<unknown>;
  onConnect: () => void;
  onStartKernel: () => void;
  onStopKernel: () => void;
  onLogin: (loginServer?: string) => void;
  onLogout: () => void;
  onReauth: (loginServer?: string) => void;
  onOpenAdmin: () => void;
  onSetExit: (target: string | null) => void;
  onUseExitFromDevices: (target: string) => void;
  onPref: (flag: string, value: boolean) => void;
  onStringPref: (flag: string, value: string) => void;
  onFileSend: (paths: string[], target: string) => Promise<unknown>;
  onFileReceive: (dir: string, conflict: string) => Promise<unknown>;
  onServeStatus: () => Promise<ServeStatusView>;
  onServePublish: (
    target: string,
    path: string,
    funnel: boolean,
    listenPort?: string,
    protocol?: string,
  ) => Promise<unknown>;
  onServeRemove: (
    listenPort: string,
    protocol: string,
    path: string,
    funnel: boolean,
  ) => Promise<unknown>;
  onServeReset: (funnel: boolean) => Promise<unknown>;
}

export const PageRouter = memo(function PageRouter({
  page,
  status,
  kernel,
  telemetry,
  derpNames,
  actionBusy,
  manualRefreshing,
  pendingAction,
  initializing,
  authUrl,
  deviceFilterPreset,
  onFilterChange,
  onDrillDevices,
  onInspectPeer,
  onNavigate,
  onRefresh,
  onToggleRunning,
  onConnect,
  onStartKernel,
  onStopKernel,
  onLogin,
  onLogout,
  onReauth,
  onOpenAdmin,
  onSetExit,
  onUseExitFromDevices,
  onPref,
  onStringPref,
  onFileSend,
  onFileReceive,
  onServeStatus,
  onServePublish,
  onServeRemove,
  onServeReset,
}: PageRouterProps) {
  return (
    <Suspense fallback={<PageFallback />}>
      {page === "overview" ? (
        <OverviewPage
          status={status}
          kernel={kernel}
          telemetry={telemetry}
          derpNames={derpNames}
          refreshing={manualRefreshing}
          pendingAction={pendingAction}
          initializing={initializing}
          authUrl={authUrl}
          onRefresh={onRefresh}
          onToggle={onToggleRunning}
          onEnsureKernel={onStartKernel}
          onLogin={() => onLogin()}
          onLogout={onLogout}
          onOpenAdmin={onOpenAdmin}
          onDrillDevices={onDrillDevices}
          onNavigate={onNavigate}
        />
      ) : null}

      {page === "direct" ? (
        <DirectPage
          status={status}
          busy={actionBusy}
          derpNames={derpNames}
          onInspectPeer={onInspectPeer}
          onRefresh={onRefresh}
          onStringPref={onStringPref}
          onNavigate={onNavigate}
        />
      ) : null}

      {page === "topology" ? (
        <TopologyPage
          status={status}
          derpNames={derpNames}
          peerRates={telemetry.peerRates}
          onInspectPeer={onInspectPeer}
          onRefresh={onRefresh}
          onNavigate={onNavigate}
        />
      ) : null}

      {page === "devices" ? (
        <DevicesPage
          status={status}
          busy={actionBusy}
          derpNames={derpNames}
          peerRates={telemetry.peerRates}
          initialFilter={deviceFilterPreset}
          onFilterChange={onFilterChange}
          onInspectPeer={onInspectPeer}
          onUseExit={onUseExitFromDevices}
          onNavigate={onNavigate}
          onConnect={onConnect}
          onLogin={() => onLogin()}
          onRefresh={onRefresh}
        />
      ) : null}

      {page === "exit" ? (
        <ExitPage
          status={status}
          busy={actionBusy}
          onSetExit={onSetExit}
          onLan={(v: boolean) => onPref("exit-node-allow-lan-access", v)}
          onAdvertise={(v: boolean) => onPref("advertise-exit-node", v)}
        />
      ) : null}

      {page === "network" ? (
        <NetworkPage
          status={status}
          busy={actionBusy}
          onPref={onPref}
          onStringPref={onStringPref}
        />
      ) : null}

      {page === "prefs" ? (
        <PrefsPage
          status={status}
          busy={actionBusy}
          kernel={kernel}
          onPref={onPref}
          onStringPref={onStringPref}
          onStartKernel={onStartKernel}
          onStopKernel={onStopKernel}
        />
      ) : null}

      {page === "files" ? (
        <FilesPage
          status={status}
          busy={actionBusy}
          onSend={onFileSend}
          onReceive={onFileReceive}
        />
      ) : null}

      {page === "drive" ? (
        <DrivePage status={status} busy={actionBusy} onNavigate={onNavigate} />
      ) : null}

      {page === "serve" ? (
        <ServePage
          status={status}
          busy={actionBusy}
          onRefresh={onServeStatus}
          onPublish={onServePublish}
          onRemove={onServeRemove}
          onReset={onServeReset}
        />
      ) : null}

      {page === "tools" ? (
        <ToolsPage
          status={status}
          busy={actionBusy}
          derpNames={derpNames}
          onEnsureKernel={onStartKernel}
          onNavigate={onNavigate}
          onPref={onPref}
          onStringPref={onStringPref}
        />
      ) : null}

      {page === "profiles" ? (
        <ProfilesPage
          status={status}
          busy={actionBusy}
          onAfterSwitch={onRefresh}
          onGoLogin={() => onNavigate("account")}
        />
      ) : null}

      {page === "cloud" ? <CloudPage /> : null}

      {page === "account" ? (
        <AccountPage
          status={status}
          busy={actionBusy}
          pendingAction={pendingAction}
          authUrl={authUrl}
          onLogin={onLogin}
          onLogout={onLogout}
          onReauth={onReauth}
          onOpenAdmin={onOpenAdmin}
          onOpenCloud={() => onNavigate("cloud")}
        />
      ) : null}

      {page === "about" ? (
        <AboutPage status={status} kernel={kernel} />
      ) : null}
    </Suspense>
  );
});

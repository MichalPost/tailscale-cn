#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

rm -f src-tauri/src/api/mod.rs src-tauri/src/tailscale/mod.rs

if command -v bun >/dev/null 2>&1; then
  echo "[bun] Syncing bun.lock to align @tauri-apps/* ~2.12.x with Cargo.lock..."
  bun install
fi

required=(
  .github/workflows/windows-build.yml
  scripts/prepare-windows-kernel.sh
  public/theme-init.js
  src/components/PageRouter.tsx
  src/components/CommandPalette.tsx
  src/lib/trayIconBadge.ts
  src/components/tray/TrayFlyoutApp.tsx
  src/components/tray/TrayHeroHeader.tsx
  src/components/tray/TrayPeersTab.tsx
  src/components/tray/TrayExitAndToggles.tsx
  src/components/direct/DirectTransitionChip.tsx
  src/components/direct/OverviewDirectBentoCard.tsx
  src/components/direct/PeerDirectUpgradeRow.tsx
  src/components/topology/TopologyCanvas.tsx
  src/components/devices/PeerInspectorDrawer.tsx
  src/components/devices/PingSparkbar.tsx
  src/components/ui/sheet.tsx
  src/components/ui/kbd.tsx
  src/components/ui/code.tsx
  src/lib/directTypes.ts
  src/lib/tailscaleTypes.ts
  src/lib/useTailscaleRuntime.ts
  src/lib/theme.ts
  src/lib/telemetry.ts
  src/lib/topologyGeometry.ts
  src/lib/topologyLayout.ts
  src/lib/validators.ts
  src/lib/hujsonPreserve.ts
  src/lib/aclTemplates.ts
  src/lib/aclSimulator.ts
  src/lib/v2Engines.test.ts
  src/pages/DirectPage.tsx
  src/pages/direct/DirectBentoStrip.tsx
  src/pages/direct/DirectPeerPathList.tsx
  src/pages/direct/SymmetricNatEscapeCard.tsx
  src/pages/TopologyPage.tsx
  src/pages/prefs/ClientUpdateCard.tsx
  src/pages/serve/ServePresetsBar.tsx
  src/pages/cloud/dnsPresets.ts
  src/pages/cloud/CloudSecuritySettingsCard.tsx
  src/pages/cloud/CloudDeviceDetailForm.tsx
  src-tauri/src/api.rs
  src-tauri/src/tailscale.rs
  src-tauri/src/commands/system.rs
  src-tauri/src/tailscale/direct.rs
  src-tauri/src/tailscale/netcheck_parse.rs
  src-tauri/src/tailscale/ports.rs
  src-tauri/src/tailscale/drive_mount.rs
  src-tauri/src/tailscale/quick_connect.rs
  src-tauri/src/tailscale/doctor.rs
  src-tauri/src/tailscale/release.rs
)

for r in "${required[@]}"; do
  if [[ ! -f "$r" ]]; then
    echo "ERROR: missing required file $r — extract tailscale-cn-refactored.zip directly into repo root" >&2
    exit 1
  fi
done

git add -A
echo "[ok] All v3.0 modular files verified and staged with git add -A:"
git status -s

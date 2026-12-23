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
  src/components/topology/TopologyCanvas.tsx
  src/components/devices/PeerInspectorDrawer.tsx
  src/components/devices/PingSparkbar.tsx
  src/components/ui/sheet.tsx
  src/components/ui/kbd.tsx
  src/components/ui/code.tsx
  src/lib/tailscaleTypes.ts
  src/lib/useTailscaleRuntime.ts
  src/lib/theme.ts
  src/lib/telemetry.ts
  src/lib/topologyLayout.ts
  src/lib/validators.ts
  src/lib/hujsonPreserve.ts
  src/lib/aclSimulator.ts
  src/components/console/PageHeader.tsx
  src/components/console/PathBadge.tsx
  src/components/console/InlineConfirmButton.tsx
  src/components/console/SegmentedControl.tsx
  src/components/console/SettingRow.tsx
  src/components/console/ConsoleOutput.tsx
  src/components/console/HealthAlertBanner.tsx
  src/components/console/IpForwardBanner.tsx
  src/components/console/ThroughputSparkline.tsx
  src/pages/TopologyPage.tsx
  src/pages/cloud/AclWorkbench.tsx
  src/pages/cloud/AclVisualEditor.tsx
  src/pages/cloud/AclExtraEditors.tsx
  src/pages/cloud/CloudDevicesPanel.tsx
  src/pages/cloud/CloudDnsAndSettings.tsx
  src/pages/cloud/CloudInvitesPanel.tsx
  src/pages/cloud/CloudOpsPanels.tsx
  src/pages/cloud/CloudUsersAndKeys.tsx
  src/pages/cloud/CredentialsCard.tsx
  src/pages/cloud/OpenApiExplorer.tsx
  src/pages/devices/DeviceCardRow.tsx
  src/pages/drive/DriveMountCard.tsx
  src/pages/files/InboxAndHistoryCards.tsx
  src/pages/serve/ServeMappingList.tsx
  src/pages/tools/DerpLatencyCard.tsx
  src/pages/tools/DoctorAndLockCards.tsx
  src-tauri/src/api.rs
  src-tauri/src/tailscale.rs
  src-tauri/src/commands/system.rs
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
echo "[ok] All modular files verified and staged with git add -A:"
git status -s

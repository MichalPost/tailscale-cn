#Requires -Version 5.1
$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

# 1. 清理可能残留的旧版 mod.rs（避免与 Rust 2024 入口 src/api.rs & src/tailscale.rs 冲突）
$staleFiles = @(
  "src-tauri/src/api/mod.rs",
  "src-tauri/src/tailscale/mod.rs"
)
foreach ($f in $staleFiles) {
  if (Test-Path $f) {
    Remove-Item -LiteralPath $f -Force
    Write-Host "[cleaned] $f"
  }
}

# 2. 若本机安装了 bun，自动刷新 bun.lock 使 @tauri-apps/* 精确收敛到 ~2.12.x（与 Cargo.lock tauri 2.12.5 严格对齐）
if (Get-Command bun -ErrorAction SilentlyContinue) {
  Write-Host "[bun] 正在同步 bun.lock 依赖锁文件（对齐 Tauri 2.12.x 次版本）..." -ForegroundColor Cyan
  bun install
}

# 3. 校验全部新增模块化核心文件已完整解压到位（杜绝 Git 漏提交触发 TS2307 或 Rust mod 缺失）
$required = @(
  ".github/workflows/windows-build.yml",
  "scripts/prepare-windows-kernel.sh",
  "public/theme-init.js",
  "src/components/PageRouter.tsx",
  "src/components/CommandPalette.tsx",
  "src/components/topology/TopologyCanvas.tsx",
  "src/components/devices/PeerInspectorDrawer.tsx",
  "src/components/devices/PingSparkbar.tsx",
  "src/components/ui/sheet.tsx",
  "src/components/ui/kbd.tsx",
  "src/components/ui/code.tsx",
  "src/lib/tailscaleTypes.ts",
  "src/lib/useTailscaleRuntime.ts",
  "src/lib/theme.ts",
  "src/lib/telemetry.ts",
  "src/lib/topologyLayout.ts",
  "src/lib/validators.ts",
  "src/lib/hujsonPreserve.ts",
  "src/lib/aclSimulator.ts",
  "src/components/console/PageHeader.tsx",
  "src/components/console/PathBadge.tsx",
  "src/components/console/InlineConfirmButton.tsx",
  "src/components/console/SegmentedControl.tsx",
  "src/components/console/SettingRow.tsx",
  "src/components/console/ConsoleOutput.tsx",
  "src/components/console/HealthAlertBanner.tsx",
  "src/components/console/IpForwardBanner.tsx",
  "src/components/console/ThroughputSparkline.tsx",
  "src/pages/TopologyPage.tsx",
  "src/pages/cloud/AclWorkbench.tsx",
  "src/pages/cloud/AclVisualEditor.tsx",
  "src/pages/cloud/AclExtraEditors.tsx",
  "src/pages/cloud/CloudDevicesPanel.tsx",
  "src/pages/cloud/CloudDnsAndSettings.tsx",
  "src/pages/cloud/CloudInvitesPanel.tsx",
  "src/pages/cloud/CloudOpsPanels.tsx",
  "src/pages/cloud/CloudUsersAndKeys.tsx",
  "src/pages/cloud/CredentialsCard.tsx",
  "src/pages/cloud/OpenApiExplorer.tsx",
  "src/pages/devices/DeviceCardRow.tsx",
  "src/pages/drive/DriveMountCard.tsx",
  "src/pages/files/InboxAndHistoryCards.tsx",
  "src/pages/serve/ServeMappingList.tsx",
  "src/pages/tools/DerpLatencyCard.tsx",
  "src/pages/tools/DoctorAndLockCards.tsx",
  "src-tauri/src/api.rs",
  "src-tauri/src/tailscale.rs",
  "src-tauri/src/commands/system.rs",
  "src-tauri/src/tailscale/ports.rs",
  "src-tauri/src/tailscale/drive_mount.rs",
  "src-tauri/src/tailscale/quick_connect.rs",
  "src-tauri/src/tailscale/doctor.rs",
  "src-tauri/src/tailscale/release.rs"
)

$missing = @()
foreach ($r in $required) {
  if (-not (Test-Path $r)) { $missing += $r }
}
if ($missing.Count -gt 0) {
  Write-Error "缺少以下模块化文件，请确认已将压缩包直接解压到仓库根目录：`n$($missing -join "`n")"
  exit 1
}

git add -A
Write-Host "[ok] 所有前后端新增模块、Tauri 2.12 锁定依赖与极速 CI 流水线已完整暂存：" -ForegroundColor Green
git status -s

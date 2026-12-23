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

# 3. 校验全部新增模块化核心文件已完整解压到位（杜绝漏文件触发 CI 报错）
$required = @(
  ".github/workflows/windows-build.yml",
  "scripts/prepare-windows-kernel.sh",
  "public/theme-init.js",
  "src/components/PageRouter.tsx",
  "src/components/CommandPalette.tsx",
  "src/lib/trayIconBadge.ts",
  "src/components/tray/TrayFlyoutApp.tsx",
  "src/components/tray/TrayHeroHeader.tsx",
  "src/components/tray/TrayPeersTab.tsx",
  "src/components/tray/TrayExitAndToggles.tsx",
  "src/components/direct/DirectTransitionChip.tsx",
  "src/components/direct/OverviewDirectBentoCard.tsx",
  "src/components/direct/PeerDirectUpgradeRow.tsx",
  "src/components/topology/TopologyCanvas.tsx",
  "src/components/devices/PeerInspectorDrawer.tsx",
  "src/components/devices/PingSparkbar.tsx",
  "src/components/ui/sheet.tsx",
  "src/components/ui/kbd.tsx",
  "src/components/ui/code.tsx",
  "src/lib/directTypes.ts",
  "src/lib/tailscaleTypes.ts",
  "src/lib/useTailscaleRuntime.ts",
  "src/lib/theme.ts",
  "src/lib/telemetry.ts",
  "src/lib/topologyGeometry.ts",
  "src/lib/topologyLayout.ts",
  "src/lib/validators.ts",
  "src/lib/hujsonPreserve.ts",
  "src/lib/aclTemplates.ts",
  "src/lib/aclSimulator.ts",
  "src/lib/v2Engines.test.ts",
  "src/pages/DirectPage.tsx",
  "src/pages/direct/DirectBentoStrip.tsx",
  "src/pages/direct/DirectPeerPathList.tsx",
  "src/pages/direct/SymmetricNatEscapeCard.tsx",
  "src/pages/TopologyPage.tsx",
  "src/pages/prefs/ClientUpdateCard.tsx",
  "src/pages/serve/ServePresetsBar.tsx",
  "src/pages/cloud/dnsPresets.ts",
  "src/pages/cloud/CloudSecuritySettingsCard.tsx",
  "src/pages/cloud/CloudDeviceDetailForm.tsx",
  "src-tauri/src/api.rs",
  "src-tauri/src/tailscale.rs",
  "src-tauri/src/commands/system.rs",
  "src-tauri/src/tailscale/direct.rs",
  "src-tauri/src/tailscale/netcheck_parse.rs",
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
  Write-Error "缺少以下模块化文件，请确认已将压缩包完整覆盖解压到仓库根目录：`n$($missing -join "`n")"
  exit 1
}

git add -A
Write-Host "[ok] 所有 v3.0 直连攻坚模块、响应式 UI 重构、测试套件与极速 CI 流水线已完整暂存：" -ForegroundColor Green
git status -s

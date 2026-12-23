//! 新增高级组网、构建溯源与 Windows 系统集成 IPC 命令薄封装层（≤120 行）。

use crate::tailscale::{
    self, BuildMetadataView, DoctorReportView, DriveMountsOverview, EndpointProbeView,
    GithubReleaseView, IpForwardHint, LocalPortInfo, PathStatView, WebClientStatus,
};
use std::collections::HashMap;

#[tauri::command]
pub async fn ts_derp_map() -> Result<HashMap<String, String>, String> {
    tailscale::get_derp_map().await
}

#[tauri::command]
pub async fn ts_stat_paths(paths: Vec<String>) -> Result<Vec<PathStatView>, String> {
    tailscale::stat_paths(paths).await
}

#[tauri::command]
pub async fn ts_enable_ip_forward() -> Result<IpForwardHint, String> {
    tailscale::enable_ip_forward().await
}

#[tauri::command]
pub async fn ts_lock_action(action: String, key_arg: String) -> Result<String, String> {
    tailscale::lock_action(action, key_arg).await
}

#[tauri::command]
pub async fn ts_scan_local_ports() -> Result<Vec<LocalPortInfo>, String> {
    tailscale::scan_local_ports().await
}

#[tauri::command]
pub async fn ts_probe_endpoint(url: String) -> Result<EndpointProbeView, String> {
    tailscale::probe_endpoint(url).await
}

#[tauri::command]
pub async fn ts_webclient_status() -> WebClientStatus {
    tailscale::webclient_status().await
}

#[tauri::command]
pub async fn ts_ensure_webclient() -> Result<WebClientStatus, String> {
    tailscale::ensure_webclient().await
}

#[tauri::command]
pub async fn ts_drive_mounts() -> Result<DriveMountsOverview, String> {
    tailscale::drive_mounts().await
}

#[tauri::command]
pub async fn ts_drive_mount_letter(
    letter: String,
    subpath: Option<String>,
    persistent: bool,
) -> Result<String, String> {
    tailscale::drive_mount_letter(letter, subpath, persistent).await
}

#[tauri::command]
pub async fn ts_drive_unmount_letter(letter: String) -> Result<String, String> {
    tailscale::drive_unmount_letter(letter).await
}

#[tauri::command]
pub fn ts_quick_connect(kind: String, target: String) -> Result<String, String> {
    tailscale::quick_connect(kind, target)
}

#[tauri::command]
pub async fn ts_doctor_run() -> DoctorReportView {
    tailscale::doctor_run().await
}

#[tauri::command]
pub fn ts_build_metadata() -> BuildMetadataView {
    tailscale::build_metadata()
}

#[tauri::command]
pub async fn ts_check_github_release(repo: Option<String>) -> Result<GithubReleaseView, String> {
    tailscale::check_github_release(repo).await
}

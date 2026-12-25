//! Tailscale 本机桥接与 Windows 系统增强核心模块门面（Rust 2024 标准模块入口）。

pub mod auth;
pub mod clash;
pub mod clash_detect;
pub mod cli;
pub mod diag;
pub mod direct;
pub mod doctor;
pub mod drive_mount;
pub mod ipnbus;
pub mod kernel;
pub mod localapi;
pub mod netcheck_parse;
pub mod ports;
pub mod prefs;
pub mod profiles;
pub mod quick_connect;
pub mod release;
pub mod serve;
pub mod status;
pub mod transfer;
pub mod types;
pub mod win_service;

pub use auth::{force_reauth, list_profiles, login, logout, remove_profile, switch_profile};
pub use clash::auto_fix_clash_tailscale_bypass;
pub use cli::{probe, set_kernel_dir, version};
pub use diag::{
    appc_routes, bugreport, client_update_check, dns_query, exit_node_list, exit_node_suggest,
    ip_addrs, lock_action, lock_guide, lock_status, metrics_print, netcheck, ping_peer,
    ping_peer_detailed, whois,
};
pub use direct::{
    batch_upgrade_direct, netcheck_structured, rebind_and_punch, upgrade_peer_direct,
    BatchDirectUpgradeReportView, DirectUpgradeResultView,
};
pub use doctor::doctor_run;
pub use drive_mount::{
    drive_mount_letter, drive_mounts, drive_unmount_letter, ensure_webclient, webclient_status,
};
pub use kernel::{ensure_kernel, kernel_info, stop_kernel, wake_kernel};
pub use netcheck_parse::NetcheckReportView;
pub use ports::{probe_endpoint, scan_local_ports};
pub use prefs::{
    enable_ip_forward, ip_forward_hint, open_webclient_hint, set_exit_node, set_pref, set_running,
    set_string_pref,
};
pub use quick_connect::quick_connect;
pub use release::{build_metadata, check_github_release};
pub use serve::{serve_publish, serve_remove, serve_reset, serve_set, serve_status};
pub use status::{get_derp_map, get_status, get_status_arc};
pub use transfer::{
    default_download_dir, drive_list, drive_rename, drive_share, drive_unshare, file_receive,
    file_send, file_targets, stat_paths, waiting_files,
};
pub use types::*;

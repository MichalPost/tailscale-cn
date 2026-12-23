//! 现代无边框系统托盘控制中心浮窗定位引擎、防抖切换、托盘悬停摘要与 Linux AppIndicator 回退支持。

#[cfg(any(target_os = "linux", test))]
pub mod actions;

use crate::tailscale::{self, StatusView};
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition};

const FLYOUT_LOGICAL_W: f64 = 372.0;
const FLYOUT_LOGICAL_H: f64 = 556.0;
const BLUR_TOGGLE_DEBOUNCE_MS: u64 = 190;

static LAST_TRAY_HASH: AtomicU64 = AtomicU64::new(0);
static LAST_TRAY_BLUR_MS: AtomicU64 = AtomicU64::new(0);

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn mark_tray_blur() {
    LAST_TRAY_BLUR_MS.store(now_epoch_ms(), Ordering::Relaxed);
}

pub fn hide_tray_flyout(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("tray") {
        let _ = win.emit("tray-visibility", false);
        let _ = win.hide();
    }
}

pub fn show_main(app: &AppHandle) {
    hide_tray_flyout(app);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        let _ = window.emit("window-visibility", true);
    }
}

pub fn toggle_main(app: &AppHandle) {
    hide_tray_flyout(app);
    if let Some(window) = app.get_webview_window("main") {
        let visible = window.is_visible().unwrap_or(false);
        let minimized = window.is_minimized().unwrap_or(false);
        let focused = window.is_focused().unwrap_or(false);
        if visible && !minimized && focused {
            let _ = window.emit("window-visibility", false);
            let _ = window.hide();
        } else {
            show_main(app);
        }
    }
}

pub fn navigate(app: &AppHandle, page: &str) {
    show_main(app);
    if !page.trim().is_empty() {
        let _ = app.emit("tray-navigate", page);
    }
}

/// 根据托盘点击物理坐标、任务栏停靠边缘（底/顶/左/右）与多显示器 DPI 缩放精准定位并切换现代托盘浮窗。
pub fn toggle_tray_flyout(app: &AppHandle, click_x: f64, click_y: f64) {
    let Some(win) = app.get_webview_window("tray") else {
        show_main(app);
        return;
    };

    if win.is_visible().unwrap_or(false) {
        hide_tray_flyout(app);
        return;
    }

    let since_blur = now_epoch_ms().saturating_sub(LAST_TRAY_BLUR_MS.load(Ordering::Relaxed));
    if since_blur < BLUR_TOGGLE_DEBOUNCE_MS {
        return;
    }

    let px = click_x.round() as i32;
    let py = click_y.round() as i32;

    let monitor = win
        .available_monitors()
        .ok()
        .and_then(|list| {
            list.into_iter().find(|m| {
                let pos = m.position();
                let sz = m.size();
                px >= pos.x
                    && px < pos.x + (sz.width as i32)
                    && py >= pos.y
                    && py < pos.y + (sz.height as i32)
            })
        })
        .or_else(|| win.current_monitor().ok().flatten())
        .or_else(|| win.primary_monitor().ok().flatten());

    let _ = win.set_size(LogicalSize::new(FLYOUT_LOGICAL_W, FLYOUT_LOGICAL_H));

    let (target_x, target_y) = if let Some(m) = monitor {
        let scale = m.scale_factor().max(1.0);
        let actual = win.outer_size().ok();
        let win_w = actual
            .map(|s| s.width as i32)
            .unwrap_or_else(|| (FLYOUT_LOGICAL_W * scale).round() as i32);
        let win_h = actual
            .map(|s| s.height as i32)
            .unwrap_or_else(|| (FLYOUT_LOGICAL_H * scale).round() as i32);

        let work = m.work_area();
        let wa_left = work.position.x;
        let wa_top = work.position.y;
        let wa_right = work.position.x + (work.size.width as i32);
        let wa_bottom = work.position.y + (work.size.height as i32);
        let margin = (10.0 * scale).round() as i32;

        let min_x = wa_left + margin;
        let max_x = (wa_right - win_w - margin).max(min_x);
        let x = (px - win_w / 2).clamp(min_x, max_x);

        let min_y = wa_top + margin;
        let max_y = (wa_bottom - win_h - margin).max(min_y);
        let is_top_bar = py < wa_top + (work.size.height as i32) / 3;
        let y = if is_top_bar {
            (py + margin).clamp(min_y, max_y)
        } else {
            max_y
        };
        (x, y)
    } else {
        ((px - 186).max(12), (py - 566).max(12))
    };

    let _ = win.set_position(PhysicalPosition::new(target_x, target_y));
    let _ = win.show();
    let _ = win.set_focus();
    let _ = win.emit("tray-visibility", true);
}

fn fingerprint_status(status: Option<&StatusView>) -> u64 {
    let mut h = DefaultHasher::new();
    match status {
        None => 0u8.hash(&mut h),
        Some(s) => {
            1u8.hash(&mut h);
            s.backend_state.hash(&mut h);
            s.self_host.hash(&mut h);
            s.self_ips.hash(&mut h);
            s.path_summary.online.hash(&mut h);
            s.path_summary.direct.hash(&mut h);
            s.path_summary.derp.hash(&mut h);
            s.path_summary.peer_relay.hash(&mut h);
        }
    }
    let val = h.finish();
    if val == 0 { 1 } else { val }
}

pub fn readable_backend_state(state: &str) -> &'static str {
    match state {
        "Running" => "运行中",
        "NeedsLogin" | "NeedsMachineAuth" => "等待登录授权",
        "Starting" => "正在启动",
        _ => "已断开",
    }
}

pub async fn refresh_tray_async(app: &AppHandle, force: bool) {
    let status_arc = tailscale::get_status_arc().await.ok();
    let status_ref = status_arc.as_deref();
    let hash = fingerprint_status(status_ref);
    let prev = LAST_TRAY_HASH.load(Ordering::Relaxed);
    if !force && prev == hash {
        return;
    }
    LAST_TRAY_HASH.store(hash, Ordering::Relaxed);

    if let Some(tray) = app.tray_by_id("main-tray") {
        let tip = match status_ref {
            Some(s) => {
                let ip = s.self_ips.first().map(String::as_str).unwrap_or("未分配 IP");
                let host = if s.self_host.is_empty() {
                    "本机"
                } else {
                    &s.self_host
                };
                format!(
                    "TailCN · {}\n{} ({})\n在线 {} 台 · 直连 {} · 中继 {}",
                    readable_backend_state(&s.backend_state),
                    host,
                    ip,
                    s.path_summary.online,
                    s.path_summary.direct,
                    s.path_summary.derp + s.path_summary.peer_relay
                )
            }
            None => "TailCN · 组网服务未运行（点击打开控制中心一键唤醒）".into(),
        };
        let _ = tray.set_tooltip(Some(tip));

        #[cfg(target_os = "linux")]
        if let Ok(menu) = actions::build_linux_fallback_menu(app, status_ref) {
            let _ = tray.set_menu(Some(menu));
        }
    }

    if let Some(tray_win) = app.get_webview_window("tray") {
        let _ = tray_win.emit("tray-refresh", ());
    }
}

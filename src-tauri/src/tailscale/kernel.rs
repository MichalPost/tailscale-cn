//! 内嵌内核探测、Windows 服务路径解析、防火墙规则检查与守护进程自恢复唤醒。

use crate::tailscale::cli::{
    cli_program, daemon_program, hidden_std_command, invalidate_probe_cache, kernel_dir, probe,
    run_cli_status_json, DEFAULT_CLI_TIMEOUT,
};
use crate::tailscale::localapi;
use crate::tailscale::status::invalidate_status_cache;
use crate::tailscale::types::{str_field, KernelInfo};
#[cfg(windows)]
pub use crate::tailscale::win_service::run_elevated_powershell_blocking;
#[cfg(windows)]
use crate::tailscale::win_service::run_service_ops_blocking;
#[cfg(windows)]
use serde_json::json;
use serde_json::Value;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

#[derive(Clone, Default)]
struct CachedServiceMeta {
    service_image: String,
    firewall_ready: bool,
}

static SERVICE_META_CACHE: Mutex<Option<(Instant, CachedServiceMeta)>> = Mutex::new(None);
static WAKE_GATE: OnceLock<tokio::sync::Mutex<()>> = OnceLock::new();

pub fn invalidate_kernel_cache() {
    if let Ok(mut g) = SERVICE_META_CACHE.lock() {
        *g = None;
    }
    invalidate_probe_cache();
    invalidate_status_cache();
}

pub fn extract_binary_path_from_sc_qc(sc_output: &str) -> Option<String> {
    for line in sc_output.lines() {
        let trimmed = line.trim();
        if let Some(idx) = trimmed.find("BINARY_PATH_NAME") {
            let rest = trimmed[idx + "BINARY_PATH_NAME".len()..].trim();
            let rest = rest.trim_start_matches(':').trim();
            if rest.is_empty() {
                continue;
            }
            if let Some(quoted) = rest.strip_prefix('"') {
                let exe = quoted.split('"').next().unwrap_or(quoted).trim();
                if !exe.is_empty() {
                    return Some(exe.to_string());
                }
            }
            let lower = rest.to_ascii_lowercase();
            if let Some(exe_end) = lower.find(".exe") {
                return Some(rest[..exe_end + 4].trim().to_string());
            }
            let first = rest.split_whitespace().next().unwrap_or(rest).trim();
            if !first.is_empty() {
                return Some(first.to_string());
            }
        }
    }
    None
}

pub fn normalize_win_path(p: &str) -> String {
    let cleaned = p.trim().trim_matches('"').replace('/', "\\");
    let stripped = if cleaned
        .get(..8)
        .map(|s| s.eq_ignore_ascii_case(r"\\?\UNC\"))
        .unwrap_or(false)
    {
        format!(r"\\{}", &cleaned[8..])
    } else if cleaned.len() > 4 && cleaned.starts_with(r"\\?\") {
        cleaned[4..].to_string()
    } else {
        cleaned
    };
    stripped.to_ascii_lowercase()
}

fn query_windows_service_meta() -> CachedServiceMeta {
    if let Ok(guard) = SERVICE_META_CACHE.lock() {
        if let Some((at, meta)) = guard.as_ref() {
            if at.elapsed() < Duration::from_secs(30) {
                return meta.clone();
            }
        }
    }

    #[cfg(not(windows))]
    let meta = CachedServiceMeta {
        service_image: String::new(),
        firewall_ready: true,
    };

    #[cfg(windows)]
    let meta = {
        let sc_out = hidden_std_command("sc")
            .args(["qc", "Tailscale"])
            .output()
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
            .unwrap_or_default();
        let service_image = extract_binary_path_from_sc_qc(&sc_out).unwrap_or_default();
        let fw_out = hidden_std_command("netsh")
            .args([
                "advfirewall",
                "firewall",
                "show",
                "rule",
                "name=TailCN WireGuard UDP 41641",
            ])
            .output()
            .ok();
        CachedServiceMeta {
            service_image,
            firewall_ready: fw_out.map(|o| o.status.success()).unwrap_or(false),
        }
    };

    if let Ok(mut guard) = SERVICE_META_CACHE.lock() {
        *guard = Some((Instant::now(), meta.clone()));
    }
    meta
}

pub fn service_uses_bundled_daemon_with_image(service_image: &str) -> Option<bool> {
    let daemon = daemon_program()?;
    if service_image.trim().is_empty() {
        return None;
    }
    let image_n = normalize_win_path(service_image);
    let daemon_n = normalize_win_path(&daemon.to_string_lossy());
    if image_n.is_empty() || daemon_n.is_empty() {
        return None;
    }
    if image_n == daemon_n || image_n.contains(&daemon_n) {
        return Some(true);
    }
    if let Some(parent) = daemon.parent() {
        let parent_n = normalize_win_path(&parent.to_string_lossy());
        if !parent_n.is_empty() && image_n.contains(&parent_n) && image_n.contains("tailscaled") {
            return Some(true);
        }
    }
    Some(false)
}

#[cfg(windows)]
async fn ensure_force_daemon_windows() {
    let _ = localapi::request(
        "PATCH",
        "/localapi/v0/prefs",
        Some(json!({ "ForceDaemon": true, "ForceDaemonSet": true }).to_string()),
    )
    .await;
}

pub async fn daemon_reachable() -> Result<String, String> {
    if let Ok(v) = localapi::get_json("/localapi/v0/status").await {
        let state = str_field(&v, "BackendState");
        return Ok(if state.is_empty() { "Unknown".into() } else { state });
    }
    let text = run_cli_status_json(DEFAULT_CLI_TIMEOUT)
        .await
        .map_err(|e| {
            format!("无法连接组网服务（{e}）。请点击「启动服务」注册或拉起系统服务 Tailscale。")
        })?;
    let state = serde_json::from_str::<Value>(&text)
        .ok()
        .map(|v| str_field(&v, "BackendState"))
        .unwrap_or_else(|| "Unknown".into());
    Ok(if state.is_empty() { "Unknown".into() } else { state })
}

pub async fn kernel_info() -> KernelInfo {
    let cli = cli_program();
    let daemon = daemon_program();
    let wintun_present = kernel_dir()
        .map(|d| d.join("wintun.dll"))
        .map(|p| p.is_file() && p.metadata().map(|m| m.len() > 64).unwrap_or(false))
        .unwrap_or(!cfg!(windows));

    let bundled = daemon.is_some()
        || (cli.is_absolute() && cli.metadata().map(|m| m.len() > 64).unwrap_or(false));
    let version_file = kernel_dir()
        .map(|d| d.join("VERSION.txt"))
        .filter(|p| p.is_file())
        .and_then(|p| std::fs::read_to_string(p).ok())
        .unwrap_or_default()
        .trim()
        .to_string();
    let (cli_res, reachable, meta) = tokio::join!(
        probe(),
        daemon_reachable(),
        tokio::task::spawn_blocking(query_windows_service_meta)
    );
    let meta = meta.unwrap_or_default();
    let service_ours =
        service_uses_bundled_daemon_with_image(&meta.service_image).unwrap_or(!cfg!(windows));
    let ready = reachable.is_ok();
    let wintun_present = if bundled {
        wintun_present
    } else if !meta.service_image.is_empty() {
        std::path::Path::new(&meta.service_image)
            .parent()
            .map(|p| p.join("wintun.dll").is_file())
            .unwrap_or(ready)
    } else {
        ready || !cfg!(windows)
    };
    let detail = match &reachable {
        Ok(state) if !bundled => {
            format!("当前使用系统已有 Tailscale 服务运行（状态：{state}；开发/未内嵌内核模式）")
        }
        Ok(state) if cfg!(windows) && !meta.service_image.is_empty() && !service_ours => format!(
            "服务在响应（{state}），但当前指向外部安装：{}。点击「启动服务」可一键切换至 TailCN 内嵌内核并自动放行直连防火墙。",
            meta.service_image
        ),
        Ok(state) if state == "NoState" => {
            "组网服务已就绪（未连接）。请打开「连接」开关或点击「浏览器登录」上线。".into()
        }
        Ok(state) => format!("组网服务运行正常 · 状态 {state}"),
        Err(e) if cli_res.is_ok() => e.clone(),
        Err(e) => format!("未检测到可用组网内核。{e}"),
    };

    KernelInfo {
        bundled,
        cli_path: cli.display().to_string(),
        daemon_path: daemon
            .as_ref()
            .map(|p| p.display().to_string())
            .unwrap_or_default(),
        version_file,
        ready,
        detail,
        service_image: meta.service_image,
        service_ours,
        wintun_present,
        firewall_ready: meta.firewall_ready,
        local_api_fast: localapi::is_fast_path_active(),
    }
}

async fn wait_daemon_reachable(timeout: Duration) -> Result<String, String> {
    let deadline = Instant::now() + timeout;
    loop {
        if let Ok(v) = localapi::get_json("/localapi/v0/status").await {
            let state = str_field(&v, "BackendState");
            return Ok(if state.is_empty() { "Unknown".into() } else { state });
        }
        if Instant::now() >= deadline {
            break;
        }
        tokio::time::sleep(Duration::from_millis(300)).await;
    }
    let text = run_cli_status_json(Duration::from_secs(4))
        .await
        .map_err(|e| {
            format!("无法连接组网服务（{e}）。请点击「启动服务」注册或拉起系统服务 Tailscale。")
        })?;
    let state = serde_json::from_str::<Value>(&text)
        .ok()
        .map(|v| str_field(&v, "BackendState"))
        .unwrap_or_else(|| "Unknown".into());
    Ok(if state.is_empty() { "Unknown".into() } else { state })
}

pub async fn wake_kernel() -> Result<String, String> {
    #[cfg(not(windows))]
    {
        return daemon_reachable().await;
    }
    #[cfg(windows)]
    {
        let _guard = WAKE_GATE
            .get_or_init(|| tokio::sync::Mutex::new(()))
            .lock()
            .await;
        if let Ok(state) = daemon_reachable().await {
            if state == "NoState" {
                ensure_force_daemon_windows().await;
                if let Ok(s) = crate::tailscale::status::get_status().await {
                    if !s.prefs.logged_out && s.prefs.want_running {
                        let _ = crate::tailscale::prefs::kick_ipn_nonblocking().await;
                        invalidate_status_cache();
                    }
                }
            }
            return Ok("组网服务已在运行".into());
        }
        let _ = tokio::task::spawn_blocking(|| {
            hidden_std_command("sc")
                .args(["start", "Tailscale"])
                .output()
        })
        .await;
        invalidate_kernel_cache();
        let state = wait_daemon_reachable(Duration::from_secs(5)).await?;
        ensure_force_daemon_windows().await;
        Ok(format!("已启动组网服务（当前状态：{state}）"))
    }
}

pub async fn ensure_kernel() -> Result<String, String> {
    #[cfg(not(windows))]
    {
        let state = daemon_reachable().await?;
        return Ok(format!("本机组网服务运行中（{state}）"));
    }
    #[cfg(windows)]
    {
        if daemon_program().is_none() {
            if daemon_reachable().await.is_ok() {
                return Ok("当前为开发/系统服务模式，系统 Tailscale 服务已在运行；如需切换至内嵌内核请先执行 prepare-windows-kernel.sh 准备内嵌内核。".into());
            }
            if let Ok(msg) = wake_kernel().await {
                invalidate_kernel_cache();
                return Ok(msg);
            }
            return Err("当前未内置开源内核（开发模式），且未能拉起系统 Tailscale 服务。请先安装官方 Tailscale 或执行 prepare-windows-kernel.sh。".into());
        }
        invalidate_kernel_cache();
        let meta = tokio::task::spawn_blocking(query_windows_service_meta)
            .await
            .unwrap_or_default();
        let ours = service_uses_bundled_daemon_with_image(&meta.service_image);
        let has_verbatim = meta.service_image.contains(r"\\?\");
        if ours == Some(true) && meta.firewall_ready && !has_verbatim {
            if let Ok(state) = wake_kernel().await {
                ensure_force_daemon_windows().await;
                invalidate_kernel_cache();
                return Ok(state);
            }
        }
        let detail = tokio::task::spawn_blocking(|| run_service_ops_blocking(true))
            .await
            .map_err(|e| e.to_string())??;
        invalidate_kernel_cache();
        let after = tokio::task::spawn_blocking(query_windows_service_meta)
            .await
            .unwrap_or_default();
        if service_uses_bundled_daemon_with_image(&after.service_image) != Some(true) {
            return Err(format!(
                "服务映像切换未生效，当前仍指向：{}。请检查是否有安全软件拦截服务配置修改。",
                after.service_image
            ));
        }
        let state = wait_daemon_reachable(Duration::from_secs(12)).await?;
        ensure_force_daemon_windows().await;
        if state == "NoState" {
            if let Ok(s) = crate::tailscale::status::get_status().await {
                if !s.prefs.logged_out && s.prefs.want_running {
                    let _ = crate::tailscale::prefs::kick_ipn_nonblocking().await;
                }
            }
        }
        invalidate_status_cache();
        Ok(format!("{detail}（当前状态：{state}）"))
    }
}

pub async fn stop_kernel() -> Result<String, String> {
    #[cfg(not(windows))]
    {
        Err("当前仅 Windows 安装包支持启停内嵌系统服务；仅需断开连接请使用顶栏「连接」开关。".into())
    }
    #[cfg(windows)]
    {
        if daemon_reachable().await.is_err() {
            return Ok("组网服务已处于停止状态".into());
        }
        let detail = tokio::task::spawn_blocking(|| run_service_ops_blocking(false))
            .await
            .map_err(|e| e.to_string())??;
        tokio::time::sleep(Duration::from_millis(600)).await;
        invalidate_kernel_cache();
        if daemon_reachable().await.is_err() {
            Ok(format!("已停止组网服务。{detail}"))
        } else {
            Err("服务停止命令已执行，但后台仍在响应，请在 services.msc 中检查 Tailscale 服务状态。".into())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_quoted_and_unquoted_paths_with_spaces() {
        let quoted = r#"
SERVICE_NAME: Tailscale
        TYPE               : 10  WIN32_OWN_PROCESS
        BINARY_PATH_NAME   : "C:\Program Files\TailCN\kernel\tailscaled.exe" --subproc
"#;
        assert_eq!(
            extract_binary_path_from_sc_qc(quoted).as_deref(),
            Some(r"C:\Program Files\TailCN\kernel\tailscaled.exe")
        );
    }

    #[test]
    fn normalizes_verbatim_windows_paths() {
        assert_eq!(
            normalize_win_path(r#""\\?\D:\Program Files\TailCN\kernel\tailscaled.exe""#),
            normalize_win_path(r"D:\Program Files\TailCN\kernel\tailscaled.exe")
        );
        assert_eq!(
            normalize_win_path(r"\\?\UNC\server\share\tailscaled.exe"),
            r"\\server\share\tailscaled.exe"
        );
    }
}

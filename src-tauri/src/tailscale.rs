//! Tailscale 本机桥接：优先使用安装包内嵌的开源 CLI / 守护进程。

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;

static KERNEL_DIR: OnceLock<PathBuf> = OnceLock::new();

pub fn set_kernel_dir(dir: PathBuf) {
    let _ = KERNEL_DIR.set(dir);
}

fn kernel_dir() -> Option<&'static PathBuf> {
    KERNEL_DIR.get()
}

fn cli_program() -> PathBuf {
    if let Some(dir) = kernel_dir() {
        #[cfg(windows)]
        let bundled = dir.join("tailscale.exe");
        #[cfg(not(windows))]
        let bundled = dir.join("tailscale");
        if bundled.is_file() && bundled.metadata().map(|m| m.len() > 64).unwrap_or(false) {
            return bundled;
        }
    }
    PathBuf::from("tailscale")
}

fn daemon_program() -> Option<PathBuf> {
    let dir = kernel_dir()?;
    #[cfg(windows)]
    let bundled = dir.join("tailscaled.exe");
    #[cfg(not(windows))]
    let bundled = dir.join("tailscaled");
    if bundled.is_file() && bundled.metadata().map(|m| m.len() > 64).unwrap_or(false) {
        Some(bundled)
    } else {
        None
    }
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct KernelInfo {
    pub bundled: bool,
    pub cli_path: String,
    pub daemon_path: String,
    pub version_file: String,
    pub ready: bool,
    pub detail: String,
    /// Windows service ImagePath (empty if unknown / non-Windows).
    pub service_image: String,
    /// True when ImagePath points at TailCN's bundled tailscaled.
    pub service_ours: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PeerView {
    pub id: String,
    pub hostname: String,
    pub dns_name: String,
    pub online: bool,
    pub active: bool,
    pub os: String,
    pub ips: Vec<String>,
    pub relay: String,
    pub cur_addr: String,
    pub peer_relay: String,
    pub path_kind: String,
    pub rx_bytes: u64,
    pub tx_bytes: u64,
    pub exit_node: bool,
    pub exit_node_option: bool,
    pub user_name: String,
    pub tags: Vec<String>,
    pub key_expiry: String,
    pub expired: bool,
    pub last_seen: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PrefsView {
    pub want_running: bool,
    pub corp_dns: bool,
    pub route_all: bool,
    pub run_ssh: bool,
    pub shields_up: bool,
    pub exit_node_id: String,
    pub exit_node_ip: String,
    pub exit_node_allow_lan_access: bool,
    pub advertise_routes: Vec<String>,
    pub advertise_exit_node: bool,
    pub advertise_connector: bool,
    pub relay_server_port: String,
    pub webclient: bool,
    pub logged_out: bool,
    pub hostname: String,
    pub control_url: String,
    pub auto_update_check: bool,
    pub auto_update_apply: bool,
    /// Windows: keep running after user logoff (`ForceDaemon` / `--unattended`).
    pub unattended: bool,
    pub nickname: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AccountView {
    pub login_name: String,
    pub display_name: String,
    pub profile_pic_url: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StatusView {
    pub backend_state: String,
    pub version: String,
    pub self_host: String,
    pub self_dns: String,
    pub self_ips: Vec<String>,
    pub self_relay: String,
    pub magic_dns_suffix: String,
    pub peers: Vec<PeerView>,
    pub prefs: PrefsView,
    pub account: AccountView,
    pub path_summary: PathSummary,
    pub source: String,
    pub admin_url: String,
    /// Browser login URL when BackendState is NeedsLogin (same flow as official client).
    pub auth_url: String,
    pub self_tags: Vec<String>,
    pub self_key_expiry: String,
    pub self_expired: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct PathSummary {
    pub online: u32,
    pub direct: u32,
    pub derp: u32,
    pub peer_relay: u32,
    pub idle: u32,
    pub offline: u32,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ServeMappingView {
    pub id: String,
    pub host: String,
    pub listen_port: String,
    pub path: String,
    pub proxy: String,
    pub target_host: String,
    pub target_port: String,
    pub funnel: bool,
    pub kind: String,
    pub url: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct ServeStatusView {
    pub raw_json: String,
    pub summary: String,
    #[serde(default)]
    pub mappings: Vec<ServeMappingView>,
}

fn run_cli(args: &[&str]) -> Result<String, String> {
    let program = cli_program();
    let mut cmd = Command::new(&program);
    cmd.args(args);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let out = cmd.output().map_err(|e| {
        format!(
            "无法执行 {}：{e}。若刚安装，请用管理员权限重装一次，或点击「安装组网服务」。",
            program.display()
        )
    })?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        return Err(if !err.is_empty() {
            err
        } else if !stdout.is_empty() {
            stdout
        } else {
            format!("tailscale {:?} 失败", args)
        });
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

pub fn kernel_info() -> KernelInfo {
    let cli = cli_program();
    let daemon = daemon_program();
    let bundled = daemon.is_some()
        || (cli.is_absolute()
            && cli
                .metadata()
                .map(|m| m.len() > 64)
                .unwrap_or(false));
    let version_file = kernel_dir()
        .map(|d| d.join("VERSION.txt"))
        .filter(|p| p.is_file())
        .and_then(|p| std::fs::read_to_string(p).ok())
        .unwrap_or_default()
        .trim()
        .to_string();
    let cli_ok = probe().is_ok();
    let reachable = daemon_reachable();
    let service_image = windows_tailscale_image_path().unwrap_or_default();
    let service_ours = service_uses_bundled_daemon().unwrap_or(false);
    // UI "ready" = LocalAPI up (incl. NoState). IPN login is a separate step.
    let ready = reachable.is_ok();
    let detail = match &reachable {
        Ok(state) => {
            if !service_image.is_empty() && !service_ours {
                format!(
                    "服务在响应（{state}），但映像路径仍是官方/其它安装：{service_image}。请点「启动」强制改挂到 TailCN 内嵌内核，否则关掉官方窗口后会停在 NoState。"
                )
            } else if state == "NoState" {
                format!(
                    "服务正常 · NoState（守护进程已起，IPN 未上线）。请打开「连接」或「浏览器登录」，不必依赖官方桌面。"
                )
            } else {
                format!("服务正常 · {state}")
            }
        }
        Err(e) => {
            if cli_ok {
                e.clone()
            } else {
                format!("未找到可用 CLI。{e}")
            }
        }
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
        service_image,
        service_ours,
    }
}

/// Soft-start the Windows Tailscale service (no UAC). Safe to call on every launch.
pub fn wake_kernel() -> Result<String, String> {
    #[cfg(not(windows))]
    {
        return daemon_reachable();
    }
    #[cfg(windows)]
    {
        if daemon_reachable().is_ok() {
            return Ok("组网服务已在运行".into());
        }
        let _ = Command::new("net")
            .args(["start", "Tailscale"])
            .output();
        wait_daemon_reachable(8)
            .map(|_| "已启动组网服务".into())
            .map_err(|e| e)
    }
}

/// Stop the Windows Tailscale service (`net stop Tailscale`).
/// This is the system daemon — distinct from `tailscale down` (IPN 断开但仍保服务).
pub fn stop_kernel() -> Result<String, String> {
    #[cfg(not(windows))]
    {
        return Err("当前仅 Windows 支持停止组网服务".into());
    }
    #[cfg(windows)]
    {
        stop_kernel_windows()
    }
}

#[cfg(windows)]
fn stop_kernel_windows() -> Result<String, String> {
    if daemon_reachable().is_err() {
        return Ok("组网服务已停止".into());
    }

    let detail = run_service_ops(false)?;
    std::thread::sleep(std::time::Duration::from_millis(800));
    if daemon_reachable().is_err() {
        Ok(if detail.is_empty() {
            "已停止组网服务".into()
        } else {
            format!("已停止组网服务。{detail}")
        })
    } else {
        Err("已尝试停止，但服务仍在响应。请在 Windows「服务」里手动停止 Tailscale。".into())
    }
}

/// Install/start the bundled open-source daemon as the Windows "Tailscale" service.
/// Re-registers our bundled `tailscaled.exe` so closing the official GUI cannot strand us
/// on a missing/official-only ImagePath.
pub fn ensure_kernel() -> Result<String, String> {
    #[cfg(not(windows))]
    {
        return Err("当前仅 Windows 安装包内嵌组网服务".into());
    }
    #[cfg(windows)]
    {
        ensure_kernel_windows()
    }
}

#[cfg(windows)]
fn is_process_elevated() -> bool {
    // `net session` succeeds only for administrators.
    Command::new("net")
        .args(["session"])
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

#[cfg(windows)]
fn wait_daemon_reachable(attempts: u32) -> Result<String, String> {
    let mut last = "组网服务未响应".to_string();
    for i in 0..attempts {
        match daemon_reachable() {
            Ok(s) => return Ok(s),
            Err(e) => last = e,
        }
        if i + 1 < attempts {
            std::thread::sleep(std::time::Duration::from_millis(500));
        }
    }
    Err(last)
}

/// Query Windows service ImagePath for `Tailscale` (`sc qc`).
fn windows_tailscale_image_path() -> Option<String> {
    #[cfg(not(windows))]
    {
        return None;
    }
    #[cfg(windows)]
    {
        let out = Command::new("sc")
            .args(["qc", "Tailscale"])
            .output()
            .ok()?;
        if !out.status.success() && out.stdout.is_empty() {
            return None;
        }
        let text = String::from_utf8_lossy(&out.stdout);
        for line in text.lines() {
            let trimmed = line.trim();
            // BINARY_PATH_NAME   : "C:\Path\tailscaled.exe"
            if let Some(idx) = trimmed.find("BINARY_PATH_NAME") {
                let rest = trimmed[idx + "BINARY_PATH_NAME".len()..].trim();
                let rest = rest.trim_start_matches(':').trim();
                let path = rest.trim_matches('"').trim();
                if !path.is_empty() {
                    // Strip trailing service args if present.
                    let exe = if let Some(stripped) = path.strip_prefix('"') {
                        stripped.split('"').next().unwrap_or(stripped)
                    } else {
                        path.split_whitespace().next().unwrap_or(path)
                    };
                    return Some(exe.to_string());
                }
            }
        }
        None
    }
}

fn normalize_win_path(p: &str) -> String {
    p.trim()
        .trim_matches('"')
        .replace('/', "\\")
        .to_lowercase()
}

/// Whether the running Tailscale service binary is TailCN's bundled daemon.
fn service_uses_bundled_daemon() -> Option<bool> {
    let daemon = daemon_program()?;
    let image = windows_tailscale_image_path()?;
    let image_n = normalize_win_path(&image);
    let daemon_n = normalize_win_path(&daemon.to_string_lossy());
    if image_n.is_empty() || daemon_n.is_empty() {
        return None;
    }
    if image_n == daemon_n || image_n.contains(&daemon_n) {
        return Some(true);
    }
    // Same folder (kernel\tailscaled.exe under TailCN install).
    if let Some(parent) = daemon.parent() {
        let parent_n = normalize_win_path(&parent.to_string_lossy());
        if !parent_n.is_empty()
            && image_n.contains(&parent_n)
            && image_n.contains("tailscaled")
        {
            return Some(true);
        }
    }
    Some(false)
}

/// Start the IPN engine without requiring the official GUI (`tailscale up`).
/// On Windows, always prefer `--unattended`: without it, when the last LocalAPI
/// client (official tray) disconnects, tailscaled stops LocalBackend → NoState
/// (see tailscale/tailscale#6610, #7055).
/// `up` may block on browser auth — spawn and poll BackendState briefly.
fn kick_ipn() -> Result<String, String> {
    let state = daemon_reachable()?;
    if matches!(
        state.as_str(),
        "Running" | "NeedsLogin" | "Starting" | "NeedsMachineAuth"
    ) {
        // Still force server-mode so closing any GUI cannot drop the backend.
        let _ = run_cli(&["set", "--unattended=true"]);
        return Ok(state);
    }

    let program = cli_program();
    let mut cmd = Command::new(&program);
    #[cfg(windows)]
    {
        cmd.args(["up", "--unattended=true"]);
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    {
        cmd.args(["up"]);
    }
    let _ = cmd
        .spawn()
        .map_err(|e| format!("无法执行 tailscale up：{e}"))?;

    for _ in 0..24 {
        std::thread::sleep(std::time::Duration::from_millis(500));
        if let Ok(s) = daemon_reachable() {
            if s != "NoState" && !s.is_empty() {
                let _ = run_cli(&["set", "--unattended=true"]);
                return Ok(s);
            }
        }
    }
    daemon_reachable()
}

fn is_fully_logged_in() -> bool {
    let Ok(s) = get_status() else {
        return false;
    };
    if s.backend_state != "Running" || s.prefs.logged_out {
        return false;
    }
    !s.account.login_name.is_empty() || !s.self_ips.is_empty()
}

/// Run install-system-daemon + start, or stop. If already elevated, do it in-process
/// (no nested UAC — that often fails when user "以管理员运行" TailCN).
#[cfg(windows)]
fn run_service_ops(install_and_start: bool) -> Result<String, String> {
    let daemon = daemon_program().ok_or_else(|| {
        "安装包内未找到组网服务文件（kernel\\tailscaled.exe）。请用完整安装包重装 TailCN。".to_string()
    })?;
    let kernel_dir = daemon
        .parent()
        .ok_or_else(|| "无法解析内核目录".to_string())?;
    let wintun = kernel_dir.join("wintun.dll");
    if !wintun.is_file() {
        return Err(format!(
            "缺少 {}。请重装完整安装包。",
            wintun.display()
        ));
    }

    let daemon_str = daemon.display().to_string();
    let dir_str = kernel_dir.display().to_string();
    let elevated = is_process_elevated();

    if elevated {
        let mut log = String::from("已检测到管理员权限，直接注册服务（不再弹 UAC）。");
        if install_and_start {
            // Stop any existing Tailscale service so ImagePath can be rewritten.
            let _ = Command::new("net").args(["stop", "Tailscale"]).output();
            std::thread::sleep(std::time::Duration::from_millis(400));
            let install = Command::new(&daemon)
                .arg("install-system-daemon")
                .current_dir(kernel_dir)
                .output()
                .map_err(|e| format!("执行 install-system-daemon 失败：{e}"))?;
            let stderr = String::from_utf8_lossy(&install.stderr);
            let stdout = String::from_utf8_lossy(&install.stdout);
            if !install.status.success() {
                // Exit 1 sometimes means "already installed" — continue to start.
                log.push_str(&format!(
                    " install 退出码 {:?}：{} {}",
                    install.status.code(),
                    stdout.trim(),
                    stderr.trim()
                ));
            }
            let start = Command::new("net")
                .args(["start", "Tailscale"])
                .output()
                .map_err(|e| format!("net start 失败：{e}"))?;
            if !start.status.success() {
                let s_err = String::from_utf8_lossy(&start.stderr);
                let s_out = String::from_utf8_lossy(&start.stdout);
                // 1056 = already running — treat as ok
                let msg = format!("{} {}", s_out.trim(), s_err.trim());
                if !msg.contains("1056") && !msg.to_lowercase().contains("already") {
                    return Err(format!(
                        "net start Tailscale 失败。{msg}。可在「服务」里手动启动 Tailscale，确认映像路径为：{daemon_str}"
                    ));
                }
            }
        } else {
            let stop = Command::new("net")
                .args(["stop", "Tailscale"])
                .output()
                .map_err(|e| format!("net stop 失败：{e}"))?;
            if !stop.status.success() {
                let msg = format!(
                    "{} {}",
                    String::from_utf8_lossy(&stop.stdout).trim(),
                    String::from_utf8_lossy(&stop.stderr).trim()
                );
                if !msg.contains("1062") && !msg.to_lowercase().contains("not started") {
                    return Err(format!("net stop Tailscale 失败。{msg}"));
                }
            }
        }
        return Ok(log);
    }

    // Not elevated: one UAC prompt runs a script that stops → install → start.
    let daemon_ps = daemon_str.replace('\'', "''");
    let dir_ps = dir_str.replace('\'', "''");
    let body = if install_and_start {
        format!(
            "$ErrorActionPreference='Continue'; \
             Set-Location -LiteralPath '{dir_ps}'; \
             try {{ net stop Tailscale | Out-Null }} catch {{}}; \
             $p = Start-Process -FilePath '{daemon_ps}' -ArgumentList 'install-system-daemon' -WorkingDirectory '{dir_ps}' -Wait -PassThru -WindowStyle Hidden; \
             $s = Start-Process -FilePath 'net.exe' -ArgumentList 'start','Tailscale' -Wait -PassThru -WindowStyle Hidden; \
             if ($null -eq $p) {{ Write-Error 'install-system-daemon 未能启动'; exit 1 }}; \
             if ($p.ExitCode -ne 0 -and $p.ExitCode -ne $null) {{ Write-Output \"install exit=$($p.ExitCode)\"; }}; \
             if ($null -ne $s -and $s.ExitCode -ne 0 -and $s.ExitCode -ne 1056) {{ Write-Error \"net start exit=$($s.ExitCode)\"; exit $s.ExitCode }}; \
             exit 0"
        )
    } else {
        "try { net stop Tailscale } catch {}; exit 0".into()
    };
    // Wrap in elevated powershell only when needed.
    let outer = format!(
        "$ErrorActionPreference='Stop'; \
         $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator); \
         $script = @'\n{body}\n'@; \
         if ($isAdmin) {{ Invoke-Expression $script; exit $LASTEXITCODE }}; \
         $tmp = [IO.Path]::Combine($env:TEMP, 'tailcn-svc-' + [guid]::NewGuid().ToString('n') + '.ps1'); \
         Set-Content -LiteralPath $tmp -Value $script -Encoding UTF8; \
         try {{ \
           $p = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',$tmp) -Verb RunAs -Wait -PassThru; \
           if ($null -eq $p) {{ Write-Error '用户取消了管理员授权（UAC）'; exit 1 }}; \
           exit $p.ExitCode \
         }} finally {{ Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }}"
    );
    let out = Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &outer])
        .output()
        .map_err(|e| format!("无法启动提权脚本：{e}"))?;
    let stdout = String::from_utf8_lossy(&out.stdout);
    let stderr = String::from_utf8_lossy(&out.stderr);
    if !out.status.success() {
        return Err(format!(
            "注册/启停组网服务失败。若弹出 UAC 请点「是」；若已用管理员打开 TailCN 仍失败，请把下面详情发出来。\n{}\n{}",
            stdout.trim(),
            stderr.trim()
        ));
    }
    Ok(stdout.trim().to_string())
}

#[cfg(windows)]
fn ensure_kernel_windows() -> Result<String, String> {
    let ours = service_uses_bundled_daemon();
    let reachable = daemon_reachable();

    // LocalAPI up but still the official (or other) binary → must rebind.
    // Otherwise closing the official GUI leaves TailCN stuck on NoState.
    if reachable.is_ok() && ours == Some(true) {
        let state = reachable.unwrap_or_else(|_| "Unknown".into());
        let state = if state == "NoState" || state == "Stopped" {
            kick_ipn().unwrap_or(state)
        } else {
            state
        };
        return Ok(format!(
            "组网服务已用内嵌内核运行（{state}）。若未上线请打开「连接」或「浏览器登录」。"
        ));
    }

    if ours != Some(true) {
        // Soft start is not enough — ImagePath must become TailCN's tailscaled.
        let detail = run_service_ops(true)?;
        match wait_daemon_reachable(16) {
            Ok(state) => {
                let state = if state == "NoState" || state == "Stopped" {
                    kick_ipn().unwrap_or(state)
                } else {
                    state
                };
                let bound = match service_uses_bundled_daemon() {
                    Some(true) => "已挂到 TailCN 内嵌内核".to_string(),
                    Some(false) => format!(
                        "警告：服务映像仍非内嵌内核（{}）",
                        windows_tailscale_image_path().unwrap_or_default()
                    ),
                    None => "未能确认服务映像路径".to_string(),
                };
                return Ok(format!(
                    "已注册并启动组网服务（状态 {state}；{bound}）。{detail} 关掉官方桌面也应能用；若需登录请点「浏览器登录」。"
                ));
            }
            Err(e) => {
                return Err(format!(
                    "{e}\n{detail}\n可打开「services.msc」查看服务 Tailscale 是否正在运行、映像路径是否指向 TailCN\\kernel\\tailscaled.exe。"
                ));
            }
        }
    }

    // Soft start first (no UAC) when we already own the service binary.
    let _ = Command::new("net")
        .args(["start", "Tailscale"])
        .output();
    if let Ok(state) = wait_daemon_reachable(4) {
        let state = if state == "NoState" || state == "Stopped" {
            kick_ipn().unwrap_or(state)
        } else {
            state
        };
        return Ok(format!("已启动组网服务（{state}）"));
    }

    let detail = run_service_ops(true)?;
    match wait_daemon_reachable(12) {
        Ok(state) => {
            let state = if state == "NoState" || state == "Stopped" {
                kick_ipn().unwrap_or(state)
            } else {
                state
            };
            Ok(format!(
                "已用内嵌内核注册并启动组网服务（状态 {state}）。{detail}"
            ))
        }
        Err(e) => Err(format!(
            "{e}\n{detail}\n可打开「services.msc」查看服务 Tailscale 是否正在运行、映像路径是否指向 TailCN\\kernel\\tailscaled.exe。"
        )),
    }
}

#[allow(dead_code)]
fn path_exists(p: &Path) -> bool {
    p.is_file()
}

fn classify_path(
    online: bool,
    active: bool,
    cur_addr: &str,
    peer_relay: &str,
    is_self: bool,
) -> &'static str {
    if is_self {
        return "self";
    }
    if !online {
        return "offline";
    }
    if !peer_relay.is_empty() {
        return "peer-relay";
    }
    if !cur_addr.is_empty() {
        return "direct";
    }
    if active {
        return "derp";
    }
    "idle"
}

fn str_field(v: &Value, key: &str) -> String {
    v.get(key)
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string()
}

fn bool_field(v: &Value, key: &str) -> bool {
    v.get(key).and_then(|x| x.as_bool()).unwrap_or(false)
}

fn str_array_field(v: &Value, key: &str) -> Vec<String> {
    v.get(key)
        .and_then(|x| x.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|i| i.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default()
}

fn map_node(v: &Value, is_self: bool, user_name: &str) -> PeerView {
    let online = bool_field(v, "Online");
    let active = bool_field(v, "Active");
    let cur_addr = str_field(v, "CurAddr");
    let peer_relay = str_field(v, "PeerRelay");
    let ips = str_array_field(v, "TailscaleIPs");
    PeerView {
        id: str_field(v, "ID"),
        hostname: str_field(v, "HostName"),
        dns_name: str_field(v, "DNSName").trim_end_matches('.').to_string(),
        online,
        active,
        os: str_field(v, "OS"),
        ips,
        relay: str_field(v, "Relay"),
        cur_addr: cur_addr.clone(),
        peer_relay: peer_relay.clone(),
        path_kind: classify_path(online, active, &cur_addr, &peer_relay, is_self).to_string(),
        rx_bytes: v.get("RxBytes").and_then(|x| x.as_u64()).unwrap_or(0),
        tx_bytes: v.get("TxBytes").and_then(|x| x.as_u64()).unwrap_or(0),
        exit_node: bool_field(v, "ExitNode"),
        exit_node_option: bool_field(v, "ExitNodeOption"),
        user_name: user_name.to_string(),
        tags: str_array_field(v, "Tags"),
        key_expiry: str_field(v, "KeyExpiry"),
        expired: bool_field(v, "Expired"),
        last_seen: str_field(v, "LastSeen"),
    }
}

fn empty_prefs() -> PrefsView {
    PrefsView {
        want_running: false,
        corp_dns: false,
        route_all: false,
        run_ssh: false,
        shields_up: false,
        exit_node_id: String::new(),
        exit_node_ip: String::new(),
        exit_node_allow_lan_access: false,
        advertise_routes: vec![],
        advertise_exit_node: false,
        advertise_connector: false,
        relay_server_port: String::new(),
        webclient: false,
        logged_out: false,
        hostname: String::new(),
        control_url: String::new(),
        auto_update_check: false,
        auto_update_apply: false,
        unattended: false,
        nickname: String::new(),
    }
}

fn load_prefs() -> PrefsView {
    let Ok(text) = run_cli(&["debug", "prefs"]) else {
        return empty_prefs();
    };
    let Ok(v) = serde_json::from_str::<Value>(&text) else {
        return empty_prefs();
    };
    let advertise = v
        .get("AdvertiseRoutes")
        .and_then(|x| x.as_array())
        .map(|a| {
            a.iter()
                .filter_map(|i| i.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();
    let auto = v.get("AutoUpdate").cloned().unwrap_or(Value::Null);
    let relay_port = v
        .get("RelayServerPort")
        .and_then(|x| {
            if let Some(n) = x.as_u64() {
                Some(n.to_string())
            } else {
                x.as_str().map(|s| s.to_string())
            }
        })
        .unwrap_or_default();
    PrefsView {
        want_running: bool_field(&v, "WantRunning"),
        corp_dns: bool_field(&v, "CorpDNS"),
        route_all: bool_field(&v, "RouteAll"),
        run_ssh: bool_field(&v, "RunSSH"),
        shields_up: bool_field(&v, "ShieldsUp"),
        exit_node_id: str_field(&v, "ExitNodeID"),
        exit_node_ip: str_field(&v, "ExitNodeIP"),
        exit_node_allow_lan_access: bool_field(&v, "ExitNodeAllowLANAccess"),
        advertise_routes: advertise,
        advertise_exit_node: bool_field(&v, "AdvertiseExitNode"),
        advertise_connector: bool_field(&v, "AdvertiseConnector"),
        relay_server_port: relay_port,
        webclient: bool_field(&v, "RunWebClient") || bool_field(&v, "WebClient"),
        logged_out: bool_field(&v, "LoggedOut"),
        hostname: str_field(&v, "Hostname"),
        control_url: str_field(&v, "ControlURL"),
        auto_update_check: auto
            .get("Check")
            .and_then(|x| x.as_bool())
            .unwrap_or(false),
        auto_update_apply: auto
            .get("Apply")
            .and_then(|x| x.as_bool())
            .unwrap_or(false),
        unattended: bool_field(&v, "ForceDaemon") || bool_field(&v, "Unattended"),
        nickname: str_field(&v, "Nickname"),
    }
}

fn resolve_user(raw: &Value, user_id: Option<u64>) -> AccountView {
    let mut account = AccountView {
        login_name: String::new(),
        display_name: String::new(),
        profile_pic_url: String::new(),
    };
    if let Some(map) = raw.get("User").and_then(|x| x.as_object()) {
        let pick = if let Some(id) = user_id {
            map.values()
                .find(|u| u.get("ID").and_then(|x| x.as_u64()) == Some(id))
        } else {
            map.values().next()
        };
        if let Some(u) = pick {
            account.login_name = str_field(u, "LoginName");
            account.display_name = str_field(u, "DisplayName");
            account.profile_pic_url = str_field(u, "ProfilePicURL");
        }
    }
    account
}

fn summarize(peers: &[PeerView], self_online: bool) -> PathSummary {
    let mut s = PathSummary {
        online: if self_online { 1 } else { 0 },
        ..Default::default()
    };
    for p in peers {
        if p.online {
            s.online += 1;
        }
        match p.path_kind.as_str() {
            "direct" => s.direct += 1,
            "derp" => s.derp += 1,
            "peer-relay" => s.peer_relay += 1,
            "idle" => s.idle += 1,
            "offline" => s.offline += 1,
            _ => {}
        }
    }
    s
}

fn admin_console_url(control_url: &str) -> String {
    let base = if control_url.trim().is_empty() {
        "https://login.tailscale.com".to_string()
    } else {
        control_url.trim_end_matches('/').to_string()
    };
    if base.contains("login.tailscale.com") || base.contains("controlplane.tailscale.com") {
        "https://login.tailscale.com/admin/machines".into()
    } else {
        format!("{base}/admin")
    }
}

pub fn get_status() -> Result<StatusView, String> {
    let text = run_cli(&["status", "--json"])?;
    let raw: Value =
        serde_json::from_str(&text).map_err(|e| format!("解析 status JSON 失败：{e}"))?;

    let self_node = raw.get("Self").cloned().unwrap_or(Value::Null);
    let user_id = self_node.get("UserID").and_then(|x| x.as_u64());
    let account = resolve_user(&raw, user_id);
    let self_view = map_node(&self_node, true, &account.display_name);

    let mut peers = Vec::new();
    if let Some(map) = raw.get("Peer").and_then(|x| x.as_object()) {
        for (_k, v) in map {
            let uid = v.get("UserID").and_then(|x| x.as_u64());
            let name = resolve_user(&raw, uid).display_name;
            peers.push(map_node(v, false, &name));
        }
    }
    peers.sort_by(|a, b| {
        b.online
            .cmp(&a.online)
            .then(a.hostname.to_lowercase().cmp(&b.hostname.to_lowercase()))
    });

    let prefs = load_prefs();
    let self_online = raw.get("BackendState").and_then(|x| x.as_str()) == Some("Running");
    let path_summary = summarize(&peers, self_online);
    let admin_url = admin_console_url(&prefs.control_url);
    let auth_url = str_field(&raw, "AuthURL");

    Ok(StatusView {
        backend_state: str_field(&raw, "BackendState"),
        version: str_field(&raw, "Version"),
        self_host: self_view.hostname.clone(),
        self_dns: self_view.dns_name.clone(),
        self_ips: self_view.ips.clone(),
        self_relay: self_view.relay.clone(),
        magic_dns_suffix: str_field(&raw, "MagicDNSSuffix")
            .trim_end_matches('.')
            .to_string(),
        peers,
        prefs,
        account,
        path_summary,
        source: "cli".into(),
        admin_url,
        auth_url,
        self_tags: self_view.tags,
        self_key_expiry: self_view.key_expiry,
        self_expired: self_view.expired,
    })
}

pub fn set_running(want: bool) -> Result<String, String> {
    if want {
        // Official tray Exit often leaves the Windows service down or still
        // bound to the official ImagePath — reclaim bundled daemon when needed.
        let _ = wake_kernel();
        if daemon_reachable().is_err() || service_uses_bundled_daemon() == Some(false) {
            let _ = ensure_kernel();
        }
        // --unattended keeps LocalBackend after CLI/GUI LocalAPI clients disconnect.
        run_cli(&["up", "--unattended=true"])
            .or_else(|_| run_cli(&["up"]))
            .and_then(|out| {
                let _ = run_cli(&["set", "--unattended=true"]);
                Ok(out)
            })
            .or_else(|e| {
                Err(format!(
                    "{e}（若刚关掉官方客户端，请先在 TailCN 点「启动」把服务改挂到内嵌内核，并确认已开「无人值守」）"
                ))
            })
    } else {
        run_cli(&["down"])
    }
}

pub fn set_pref(flag: &str, value: bool) -> Result<String, String> {
    let allowed = [
        "accept-routes",
        "accept-dns",
        "ssh",
        "shields-up",
        "exit-node-allow-lan-access",
        "advertise-exit-node",
        "advertise-connector",
        "webclient",
        "update-check",
        "auto-update",
        "snat-subnet-routes",
        "stateful-filtering",
        "unattended",
    ];
    if !allowed.contains(&flag) {
        return Err(format!("不支持的偏好：{flag}"));
    }
    let arg = format!("--{flag}={}", if value { "true" } else { "false" });
    run_cli(&["set", &arg])
}

pub fn set_string_pref(flag: &str, value: String) -> Result<String, String> {
    let allowed = [
        "advertise-routes",
        "hostname",
        "relay-server-port",
        "relay-server-static-endpoints",
        "exit-node",
        "nickname",
    ];
    if !allowed.contains(&flag) {
        return Err(format!("不支持的字符串偏好：{flag}"));
    }
    let arg = format!("--{flag}={value}");
    run_cli(&["set", &arg])
}

pub fn set_exit_node(target: Option<String>) -> Result<String, String> {
    match target {
        Some(t) if !t.trim().is_empty() => {
            let arg = format!("--exit-node={}", t.trim());
            run_cli(&["set", &arg])
        }
        _ => run_cli(&["set", "--exit-node="]),
    }
}

pub fn ping_peer(target: &str) -> Result<String, String> {
    run_cli(&["ping", "-c", "1", "--timeout", "3s", target])
}

fn read_auth_url() -> String {
    let Ok(text) = run_cli(&["status", "--json"]) else {
        return String::new();
    };
    let Ok(v) = serde_json::from_str::<Value>(&text) else {
        return String::new();
    };
    str_field(&v, "AuthURL")
}

fn backend_state_quick() -> String {
    let Ok(text) = run_cli(&["status", "--json"]) else {
        return String::new();
    };
    let Ok(v) = serde_json::from_str::<Value>(&text) else {
        return String::new();
    };
    str_field(&v, "BackendState")
}

/// Start interactive login and return the browser AuthURL (official client flow).
/// Does not block until the user finishes signing in.
pub fn login() -> Result<String, String> {
    // Prefer owning the Windows service — official GUI must not be required.
    let _ = ensure_kernel();

    if is_fully_logged_in() {
        return Ok("已登录（本机已在组网中）".into());
    }

    let existing = read_auth_url();
    if !existing.is_empty() {
        return Ok(existing);
    }

    // NoState → kick IPN so `login` can produce AuthURL without the official tray.
    let state = backend_state_quick();
    if state == "NoState" || state.is_empty() {
        let _ = kick_ipn();
        let again = read_auth_url();
        if !again.is_empty() {
            return Ok(again);
        }
        if is_fully_logged_in() {
            return Ok("已登录（本机已在组网中）".into());
        }
    }

    // `tailscale login` waits for browser auth; spawn so the UI stays responsive.
    let program = cli_program();
    let mut cmd = Command::new(&program);
    cmd.args(["login"]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let _child = cmd
        .spawn()
        .map_err(|e| format!("无法发起登录：{e}"))?;

    for _ in 0..60 {
        std::thread::sleep(std::time::Duration::from_millis(400));
        let url = read_auth_url();
        if !url.is_empty() {
            return Ok(url);
        }
        if is_fully_logged_in() {
            return Ok("已登录（本机已在组网中）".into());
        }
    }

    let state = backend_state_quick();
    let image = windows_tailscale_image_path().unwrap_or_else(|| "（未知）".into());
    let ours = service_uses_bundled_daemon();
    Err(format!(
        "未能获取登录链接（当前状态 {state}；服务映像 {image}；内嵌内核={}）。请先关掉官方 Tailscale 桌面，在 TailCN 点「启动」强制改挂内嵌内核后再试「浏览器登录」。",
        match ours {
            Some(true) => "是",
            Some(false) => "否",
            None => "未知",
        }
    ))
}

pub fn logout() -> Result<String, String> {
    run_cli(&["logout"])
}

/// CLI binary present (does not mean the Windows service / IPN is up).
pub fn probe() -> Result<String, String> {
    run_cli(&["version", "--short"]).or_else(|_| {
        let v = run_cli(&["version"])?;
        Ok(v.lines().next().unwrap_or("ok").to_string())
    })
}

/// LocalAPI answers (service process is up). `NoState` still counts as reachable.
pub fn daemon_reachable() -> Result<String, String> {
    let text = run_cli(&["status", "--json"]).map_err(|e| {
        format!(
            "无法连接组网服务（{e}）。请点「启动」注册/拉起 Windows 服务 Tailscale。"
        )
    })?;
    let state = serde_json::from_str::<Value>(&text)
        .ok()
        .map(|v| str_field(&v, "BackendState"))
        .unwrap_or_else(|| "Unknown".into());
    Ok(if state.is_empty() {
        "Unknown".into()
    } else {
        state
    })
}

/// Daemon reachable with a meaningful BackendState (not empty / NoState).
#[allow(dead_code)]
pub fn daemon_health() -> Result<String, String> {
    let state = daemon_reachable()?;
    if state == "NoState" {
        return Err(
            "组网服务已在跑，但状态为 NoState（常见于刚启动）。可点总览「连接」或「浏览器登录」完成上线。".into(),
        );
    }
    Ok(state)
}

pub fn version() -> Result<String, String> {
    run_cli(&["version"])
}

pub fn netcheck() -> Result<String, String> {
    run_cli(&["netcheck"])
}

pub fn exit_node_suggest() -> Result<String, String> {
    run_cli(&["exit-node", "suggest"])
}

pub fn file_targets() -> Result<String, String> {
    run_cli(&["file", "cp", "--targets"])
}

pub fn file_send(paths: Vec<String>, target: String) -> Result<String, String> {
    if paths.is_empty() {
        return Err("请至少选择一个文件".into());
    }
    if target.trim().is_empty() {
        return Err("请指定目标设备".into());
    }
    let dest = if target.trim().ends_with(':') {
        target.trim().to_string()
    } else {
        format!("{}:", target.trim())
    };
    let mut args: Vec<String> = vec!["file".into(), "cp".into()];
    args.extend(paths);
    args.push(dest);
    let owned: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
    run_cli(&owned)
}

pub fn file_receive(dir: String, conflict: Option<String>) -> Result<String, String> {
    if dir.trim().is_empty() {
        return Err("请指定接收目录".into());
    }
    let conflict = conflict.unwrap_or_else(|| "rename".into());
    let cflag = format!("--conflict={conflict}");
    run_cli(&["file", "get", &cflag, dir.trim()])
}

fn parse_proxy(proxy: &str) -> (String, String) {
    let p = proxy.trim();
    if p.is_empty() {
        return ("—".into(), "—".into());
    }
    // 3000 | localhost:3000 | http://127.0.0.1:3000/
    let stripped = p
        .trim_start_matches("https://")
        .trim_start_matches("http://")
        .trim_end_matches('/');
    if let Some((host, port)) = stripped.rsplit_once(':') {
        if !port.is_empty() && port.chars().all(|c| c.is_ascii_digit()) {
            let host = if host.is_empty() { "127.0.0.1" } else { host };
            return (host.to_string(), port.to_string());
        }
    }
    if stripped.chars().all(|c| c.is_ascii_digit()) {
        return ("127.0.0.1".into(), stripped.to_string());
    }
    (stripped.to_string(), "—".into())
}

fn collect_serve_mappings(v: &Value) -> Vec<ServeMappingView> {
    let mut out = Vec::new();
    let allow = v
        .get("AllowFunnel")
        .and_then(|x| x.as_object())
        .cloned()
        .unwrap_or_default();

    if let Some(web) = v.get("Web").and_then(|x| x.as_object()) {
        for (host_port, cfg) in web {
            let funnel = allow
                .get(host_port)
                .and_then(|x| x.as_bool())
                .unwrap_or(false);
            let (host, listen_port) = host_port
                .rsplit_once(':')
                .map(|(h, p)| (h.to_string(), p.to_string()))
                .unwrap_or_else(|| (host_port.clone(), "443".into()));
            if let Some(handlers) = cfg.get("Handlers").and_then(|x| x.as_object()) {
                for (path, h) in handlers {
                    let proxy = h
                        .get("Proxy")
                        .and_then(|x| x.as_str())
                        .or_else(|| h.get("Path").and_then(|x| x.as_str()))
                        .unwrap_or("—")
                        .to_string();
                    let (target_host, target_port) = parse_proxy(&proxy);
                    let scheme = if listen_port == "80" { "http" } else { "https" };
                    let url = format!("{scheme}://{host}{path}");
                    out.push(ServeMappingView {
                        id: format!("{host_port}|{path}|{proxy}"),
                        host: host.clone(),
                        listen_port: listen_port.clone(),
                        path: path.clone(),
                        proxy: proxy.clone(),
                        target_host,
                        target_port,
                        funnel,
                        kind: if funnel { "公网".into() } else { "组网".into() },
                        url,
                    });
                }
            }
        }
    }

    // TCP forward entries (no HTTP handler)
    if let Some(tcp) = v.get("TCP").and_then(|x| x.as_object()) {
        for (port, cfg) in tcp {
            if let Some(fwd) = cfg.get("TCPForward").and_then(|x| x.as_str()) {
                let (target_host, target_port) = parse_proxy(fwd);
                out.push(ServeMappingView {
                    id: format!("tcp|{port}|{fwd}"),
                    host: "TCP".into(),
                    listen_port: port.clone(),
                    path: "—".into(),
                    proxy: fwd.to_string(),
                    target_host,
                    target_port,
                    funnel: false,
                    kind: "TCP".into(),
                    url: format!("tcp://*:{port}"),
                });
            }
        }
    }
    out
}

fn summarize_serve_mappings(mappings: &[ServeMappingView]) -> String {
    if mappings.is_empty() {
        "当前无 Serve/Funnel 映射".into()
    } else {
        mappings
            .iter()
            .map(|m| format!("{} {} → {} ({})", m.url, m.path, m.proxy, m.kind))
            .collect::<Vec<_>>()
            .join("\n")
    }
}

pub fn serve_status() -> Result<ServeStatusView, String> {
    let text = run_cli(&["serve", "status", "--json"]).or_else(|_| run_cli(&["serve", "status"]))?;
    let mappings = serde_json::from_str::<Value>(&text)
        .map(|v| collect_serve_mappings(&v))
        .unwrap_or_default();
    Ok(ServeStatusView {
        summary: summarize_serve_mappings(&mappings),
        raw_json: text,
        mappings,
    })
}

pub fn serve_set(target: String, funnel: bool) -> Result<String, String> {
    let t = target.trim();
    if t.is_empty() {
        return Err("请填写本地端口或 URL，例如 3000".into());
    }
    if funnel {
        run_cli(&["funnel", "--bg", t])
    } else {
        run_cli(&["serve", "--bg", t])
    }
}

/// Publish local service with optional mount path. `target` is port or URL.
pub fn serve_publish(target: String, path: String, funnel: bool) -> Result<String, String> {
    let t = target.trim();
    if t.is_empty() {
        return Err("请填写本地端口或目标，例如 5173 或 http://127.0.0.1:5173".into());
    }
    let mount = {
        let p = path.trim();
        if p.is_empty() {
            "/".to_string()
        } else if p.starts_with('/') {
            p.to_string()
        } else {
            format!("/{p}")
        }
    };
    // Normalize bare port → http://127.0.0.1:port for clearer proxy
    let dest = if t.chars().all(|c| c.is_ascii_digit()) {
        format!("http://127.0.0.1:{t}")
    } else {
        t.to_string()
    };
    if funnel {
        if mount == "/" {
            run_cli(&["funnel", "--bg", &dest])
        } else {
            run_cli(&["funnel", "--bg", &mount, &dest])
        }
    } else if mount == "/" {
        run_cli(&["serve", "--bg", &dest])
    } else {
        run_cli(&["serve", "--bg", &mount, &dest])
    }
}

pub fn serve_reset(funnel: bool) -> Result<String, String> {
    if funnel {
        run_cli(&["funnel", "reset"])
    } else {
        run_cli(&["serve", "reset"])
    }
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProfileView {
    pub id: String,
    pub nickname: String,
    pub tailnet: String,
    pub account: String,
    pub selected: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DriveShareView {
    pub name: String,
    pub path: String,
    pub as_user: String,
}

pub fn list_profiles() -> Result<Vec<ProfileView>, String> {
    let text = run_cli(&["switch", "--list", "--json"])?;
    let v: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    let arr = v
        .as_array()
        .ok_or_else(|| "账号列表格式不正确".to_string())?;
    Ok(arr
        .iter()
        .map(|p| ProfileView {
            id: str_field(p, "id"),
            nickname: str_field(p, "nickname"),
            tailnet: str_field(p, "tailnet"),
            account: str_field(p, "account"),
            selected: bool_field(p, "selected"),
        })
        .collect())
}

pub fn switch_profile(id: String) -> Result<String, String> {
    let id = id.trim();
    if id.is_empty() {
        return Err("请指定账号".into());
    }
    run_cli(&["switch", id])
}

pub fn remove_profile(id: String) -> Result<String, String> {
    let id = id.trim();
    if id.is_empty() {
        return Err("请指定账号".into());
    }
    run_cli(&["switch", "remove", id])
}

pub fn drive_list() -> Result<Vec<DriveShareView>, String> {
    let text = run_cli(&["drive", "list"]).unwrap_or_default();
    let mut out = Vec::new();
    for line in text.lines().skip(2) {
        let line = line.trim_end();
        if line.is_empty() {
            continue;
        }
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() < 2 {
            continue;
        }
        // name path [as...] — path may contain spaces rarely; use simple split
        let name = parts[0].to_string();
        let as_user = if parts.len() >= 3 {
            parts[parts.len() - 1].to_string()
        } else {
            String::new()
        };
        let path = if parts.len() >= 3 {
            parts[1..parts.len() - 1].join(" ")
        } else {
            parts[1].to_string()
        };
        out.push(DriveShareView {
            name,
            path,
            as_user,
        });
    }
    Ok(out)
}

pub fn drive_share(name: String, path: String) -> Result<String, String> {
    let name = name.trim();
    let path = path.trim();
    if name.is_empty() || path.is_empty() {
        return Err("请填写共享名和本地路径".into());
    }
    run_cli(&["drive", "share", name, path])
}

pub fn drive_unshare(name: String) -> Result<String, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("请填写共享名".into());
    }
    run_cli(&["drive", "unshare", name])
}

pub fn drive_rename(old_name: String, new_name: String) -> Result<String, String> {
    let old = old_name.trim();
    let new = new_name.trim();
    if old.is_empty() || new.is_empty() {
        return Err("请填写新旧共享名".into());
    }
    run_cli(&["drive", "rename", old, new])
}

pub fn lock_status() -> Result<String, String> {
    run_cli(&["lock", "status"]).or_else(|_| Ok("本机未启用 Tailnet Lock，或当前版本无 lock 子命令。".into()))
}

pub fn ip_addrs() -> Result<String, String> {
    let v4 = run_cli(&["ip", "-4"]).unwrap_or_default();
    let v6 = run_cli(&["ip", "-6"]).unwrap_or_default();
    Ok(format!("IPv4: {}\nIPv6: {}", v4.trim(), v6.trim()))
}

pub fn whois(target: String) -> Result<String, String> {
    let t = target.trim();
    if t.is_empty() {
        return Err("请填写设备名或 IP".into());
    }
    run_cli(&["whois", t])
}

pub fn open_webclient_hint(status: &StatusView) -> String {
    let dns = if status.self_dns.is_empty() {
        status.self_host.clone()
    } else {
        status.self_dns.trim_end_matches('.').to_string()
    };
    if dns.is_empty() {
        "http://100.x.y.z:5252".into()
    } else {
        format!("http://{dns}:5252")
    }
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct IpForwardHint {
    pub ok: bool,
    pub detail: String,
    pub steps: Vec<String>,
}

/// Windows: subnet / exit node need IP forwarding; give Chinese guidance.
pub fn ip_forward_hint() -> IpForwardHint {
    #[cfg(windows)]
    {
        let out = Command::new("powershell")
            .args([
                "-NoProfile",
                "-Command",
                "(Get-NetIPInterface | Where-Object {$_.Forwarding -eq 'Enabled'} | Measure-Object).Count",
            ])
            .output();
        let enabled = out
            .ok()
            .and_then(|o| {
                String::from_utf8_lossy(&o.stdout)
                    .trim()
                    .parse::<u32>()
                    .ok()
            })
            .unwrap_or(0)
            > 0;
        if enabled {
            return IpForwardHint {
                ok: true,
                detail: "已检测到至少一个网卡开启了 IP 转发。".into(),
                steps: vec![],
            };
        }
        return IpForwardHint {
            ok: false,
            detail: "本机尚未开启 IP 转发。作为子网路由器或出口节点时，局域网设备流量可能无法正确转发。".into(),
            steps: vec![
                "以管理员打开 PowerShell。".into(),
                "执行：Set-NetIPInterface -Forwarding Enabled".into(),
                "或在「注册表」启用 IPEnableRouter 后重启（企业环境请按 IT 规范操作）。".into(),
                "保存「分享本机子网」或开启「本机出口」后，还须在管理后台批准路由。".into(),
            ],
        };
    }
    #[cfg(not(windows))]
    {
        IpForwardHint {
            ok: false,
            detail: "当前非 Windows 构建：请在系统中确认已开启 IP 转发（如 net.ipv4.ip_forward=1）。".into(),
            steps: vec![
                "Linux：sysctl -w net.ipv4.ip_forward=1".into(),
                "持久化请写入 /etc/sysctl.conf".into(),
            ],
        }
    }
}

/// Resolve MagicDNS / query via CLI when available; fallback to ping.
pub fn dns_query(name: String) -> Result<String, String> {
    let n = name.trim();
    if n.is_empty() {
        return Err("请填写要解析的名字（如设备.尾巴域名）".into());
    }
    if let Ok(out) = run_cli(&["dns", "query", n]) {
        if !out.trim().is_empty() {
            return Ok(out);
        }
    }
    // Fallback: whois often shows identity; ping proves reachability on MagicDNS.
    let who = whois(n.to_string()).unwrap_or_default();
    let ping = ping_peer(n).unwrap_or_default();
    Ok(format!(
        "DNS 专用查询不可用，改用身份查询 + 连通测试：\n\n—— whois ——\n{}\n\n—— ping ——\n{}",
        who.trim(),
        ping.trim()
    ))
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LockGuide {
    pub raw_status: String,
    pub enabled_guess: bool,
    pub tips: Vec<String>,
}

pub fn lock_guide() -> LockGuide {
    let raw = lock_status().unwrap_or_default();
    let lower = raw.to_lowercase();
    let enabled_guess = lower.contains("enabled")
        || lower.contains("locked")
        || raw.contains("已启用")
        || (raw.contains("Signing") && !lower.contains("not enabled"));
    LockGuide {
        raw_status: raw,
        enabled_guess,
        tips: vec![
            "Tailnet Lock 用签名节点保证只有受信任设备能加入组网。".into(),
            "日常：在管理后台或「lock status」确认签名节点健康。".into(),
            "紧急：若所有签名节点丢失，需按官方「disable lock / recovery」流程，可能影响新设备入网——操作前备份密钥。".into(),
            "本客户端只做状态查看与中文说明，不代为执行破坏性 lock disable。".into(),
        ],
    }
}

pub fn client_update_check() -> Result<String, String> {
    // Prefer JSON/check flags when present; fall back to plain update help text.
    run_cli(&["update", "--check"]).or_else(|_| {
        Ok(
            "当前 CLI 不支持 update --check。组网内核更新请用「偏好 → 组网侧自动更新」，或重装带新内核的 TailCN 安装包。TailCN 界面更新走「关于 / 检查更新」。"
                .into(),
        )
    })
}

pub fn bugreport() -> Result<String, String> {
    run_cli(&["bugreport"])
}

pub fn force_reauth() -> Result<String, String> {
    // Non-blocking spawn similar to login: open browser for re-auth.
    let existing = read_auth_url();
    if !existing.is_empty() {
        return Ok(existing);
    }
    let program = cli_program();
    let mut cmd = Command::new(&program);
    cmd.args(["up", "--force-reauth"]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let _ = cmd.spawn().map_err(|e| format!("无法发起重新验证：{e}"))?;
    for _ in 0..40 {
        std::thread::sleep(std::time::Duration::from_millis(250));
        let url = read_auth_url();
        if !url.is_empty() {
            return Ok(url);
        }
        if backend_state_quick() == "Running" && read_auth_url().is_empty() {
            return Ok("已重新验证或无需浏览器".into());
        }
    }
    Ok("已发起重新验证；若浏览器未打开，请到账号页再点登录。".into())
}

pub fn exit_node_list() -> Result<String, String> {
    run_cli(&["exit-node", "list"]).or_else(|_| {
        // Fallback: summarize from status peers.
        let s = get_status()?;
        let mut lines = Vec::new();
        for p in s.peers.iter().filter(|p| p.exit_node_option) {
            lines.push(format!(
                "{}  {}  {}",
                if p.online { "online" } else { "offline" },
                p.hostname,
                p.ips.first().cloned().unwrap_or_default()
            ));
        }
        if lines.is_empty() {
            Ok("暂无可用出口节点".into())
        } else {
            Ok(lines.join("\n"))
        }
    })
}

pub fn metrics_print() -> Result<String, String> {
    run_cli(&["metrics", "print"]).or_else(|_| run_cli(&["metrics"]))
}

pub fn appc_routes() -> Result<String, String> {
    run_cli(&["appc-routes"]).or_else(|_| {
        Ok(
            "当前内核无 appc-routes 子命令。本机若已宣告连接器，域名列表请在管理后台 / 访问策略查看。"
                .into(),
        )
    })
}

//! 内嵌内核探测、Windows 服务路径解析、防火墙规则检查与通用防冲突 UAC 提权执行器。

use crate::tailscale::cli::{
    cli_program, daemon_program, hidden_std_command, invalidate_probe_cache, kernel_dir, probe,
    run_cli_async,
};
use crate::tailscale::localapi;
use crate::tailscale::status::invalidate_status_cache;
use crate::tailscale::types::{str_field, KernelInfo};
use serde_json::Value;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

#[derive(Clone, Default)]
struct CachedServiceMeta {
    service_image: String,
    firewall_ready: bool,
}

static SERVICE_META_CACHE: Mutex<Option<(Instant, CachedServiceMeta)>> = Mutex::new(None);
#[cfg(windows)]
static ELEVATE_SEQ: AtomicU64 = AtomicU64::new(1);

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

fn normalize_win_path(p: &str) -> String {
    p.trim()
        .trim_matches('"')
        .replace('/', "\\")
        .to_ascii_lowercase()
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
        let firewall_ready = fw_out.map(|o| o.status.success()).unwrap_or(false);

        CachedServiceMeta {
            service_image,
            firewall_ready,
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

pub async fn daemon_reachable() -> Result<String, String> {
    if let Ok(v) = localapi::get_json("/localapi/v0/status").await {
        let state = str_field(&v, "BackendState");
        return Ok(if state.is_empty() { "Unknown".into() } else { state });
    }
    let text = run_cli_async(&["status", "--json"]).await.map_err(|e| {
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

    let detail = match &reachable {
        Ok(state) => {
            if cfg!(windows) && !meta.service_image.is_empty() && !service_ours {
                format!(
                    "服务在响应（{state}），但当前指向外部安装：{}。点击「启动服务」可一键切换至 TailCN 内嵌内核并自动放行直连防火墙。",
                    meta.service_image
                )
            } else if state == "NoState" {
                "组网服务已就绪（未连接）。请打开「连接」开关或点击「浏览器登录」上线。".into()
            } else {
                format!("组网服务运行正常 · 状态 {state}")
            }
        }
        Err(e) => {
            if cli_res.is_ok() {
                e.clone()
            } else {
                format!("未检测到可用组网内核。{e}")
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
        service_image: meta.service_image,
        service_ours,
        wintun_present,
        firewall_ready: meta.firewall_ready,
        local_api_fast: localapi::is_fast_path_active(),
    }
}

async fn wait_daemon_reachable(attempts: u32) -> Result<String, String> {
    let mut last = "组网服务未响应".to_string();
    for i in 0..attempts {
        match daemon_reachable().await {
            Ok(s) => return Ok(s),
            Err(e) => last = e,
        }
        if i + 1 < attempts {
            tokio::time::sleep(Duration::from_millis(450)).await;
        }
    }
    Err(last)
}

pub async fn wake_kernel() -> Result<String, String> {
    #[cfg(not(windows))]
    {
        return daemon_reachable().await;
    }
    #[cfg(windows)]
    {
        if daemon_reachable().await.is_ok() {
            return Ok("组网服务已在运行".into());
        }
        let _ = tokio::task::spawn_blocking(|| {
            hidden_std_command("net").args(["start", "Tailscale"]).output()
        })
        .await;
        invalidate_kernel_cache();
        wait_daemon_reachable(8)
            .await
            .map(|_| "已启动组网服务".into())
    }
}

#[cfg(windows)]
fn is_process_elevated() -> bool {
    hidden_std_command("net")
        .arg("session")
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

/// 通用 Windows UAC 提权脚本执行器：使用单调序号防并发脚本名冲突、UTF-8 BOM 支持中文路径，并识别 NativeErrorCode=1223 多语言取消状态。
#[cfg(windows)]
pub fn run_elevated_powershell_blocking(tag: &str, script_body: &str, action_label: &str) -> Result<(), String> {
    let seq = ELEVATE_SEQ.fetch_add(1, Ordering::Relaxed);
    let temp_ps1 = std::env::temp_dir().join(format!(
        "tailcn-elev-{}-{tag}-{seq}.ps1",
        std::process::id()
    ));
    let mut bom_bytes = vec![0xEF, 0xBB, 0xBF];
    bom_bytes.extend_from_slice(script_body.as_bytes());
    std::fs::write(&temp_ps1, bom_bytes)
        .map_err(|e| format!("写入管理员维护脚本失败：{e}"))?;

    let ps1_str = temp_ps1.display().to_string().replace('\'', "''");
    let res = if is_process_elevated() {
        hidden_std_command("powershell")
            .args([
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                &temp_ps1.display().to_string(),
            ])
            .output()
    } else {
        let launcher = format!(
            "try {{\r\n\
               $p = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File','{ps1_str}') -Verb RunAs -WindowStyle Hidden -Wait -PassThru\r\n\
               if ($null -eq $p) {{ exit 1223 }}\r\n\
               exit $p.ExitCode\r\n\
             }} catch {{\r\n\
               if ($_.Exception.InnerException -and $_.Exception.InnerException.NativeErrorCode -eq 1223) {{ exit 1223 }}\r\n\
               if ($_.Exception.NativeErrorCode -eq 1223 -or $_.Exception.Message -match 'canceled|取消|1223') {{ exit 1223 }}\r\n\
               Write-Error $_\r\n\
               exit 1\r\n\
             }}"
        );
        hidden_std_command("powershell")
            .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &launcher])
            .output()
    };

    let _ = std::fs::remove_file(&temp_ps1);
    let out = res.map_err(|e| format!("无法启动管理员维护进程：{e}"))?;
    if !out.status.success() {
        if out.status.code() == Some(1223) {
            return Err(format!("已取消管理员权限授权（UAC），「{action_label}」未变更。"));
        }
        let detail = format!(
            "{} {}",
            String::from_utf8_lossy(&out.stdout).trim(),
            String::from_utf8_lossy(&out.stderr).trim()
        );
        return Err(format!(
            "{action_label}失败（退出码 {:?}）。请确认在弹出的 UAC 窗口点击「是」。{}",
            out.status.code(),
            if detail.trim().is_empty() {
                String::new()
            } else {
                format!("\n详情：{}", detail.trim())
            }
        ));
    }
    Ok(())
}

#[cfg(windows)]
fn run_service_ops_blocking(install_and_start: bool) -> Result<String, String> {
    let daemon = daemon_program().ok_or_else(|| {
        "安装包内未找到组网服务文件（kernel\\tailscaled.exe）。请使用完整安装包重装 TailCN。".to_string()
    })?;
    let kdir = daemon
        .parent()
        .ok_or_else(|| "无法解析内核目录".to_string())?;
    let wintun = kdir.join("wintun.dll");
    if !wintun.is_file() {
        return Err(format!(
            "缺少虚拟网卡驱动 {}，请使用完整安装包重装。",
            wintun.display()
        ));
    }

    let daemon_ps = daemon.display().to_string().replace('\'', "''");
    let dir_ps = kdir.display().to_string().replace('\'', "''");

    let script_body = if install_and_start {
        format!(
            "$ErrorActionPreference = 'Continue'\r\n\
             $daemonExe = '{daemon_ps}'\r\n\
             Set-Location -LiteralPath '{dir_ps}'\r\n\
             New-Item -ItemType Directory -Force -Path \"$env:ProgramData\\Tailscale\\Logs\" | Out-Null\r\n\
             sc.exe config Tailscale start= auto | Out-Null\r\n\
             net.exe stop Tailscale 2>$null | Out-Null\r\n\
             for ($i = 0; $i -lt 16; $i++) {{\r\n\
               $q = sc.exe query Tailscale | Out-String\r\n\
               if ($q -match 'STOPPED' -or $q -match '1060') {{ break }}\r\n\
               Start-Sleep -Milliseconds 350\r\n\
             }}\r\n\
             & $daemonExe install-system-daemon\r\n\
             sc.exe config Tailscale start= auto | Out-Null\r\n\
             netsh.exe advfirewall firewall delete rule name=\"TailCN tailscaled (In)\" | Out-Null\r\n\
             netsh.exe advfirewall firewall add rule name=\"TailCN tailscaled (In)\" dir=in action=allow program=$daemonExe enable=yes profile=any | Out-Null\r\n\
             netsh.exe advfirewall firewall delete rule name=\"TailCN WireGuard UDP 41641\" | Out-Null\r\n\
             netsh.exe advfirewall firewall add rule name=\"TailCN WireGuard UDP 41641\" dir=in action=allow protocol=UDP localport=41641 enable=yes profile=any | Out-Null\r\n\
             net.exe start Tailscale\r\n\
             if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne 2) {{ exit $LASTEXITCODE }}\r\n\
             exit 0\r\n"
        )
    } else {
        "net.exe stop Tailscale\r\nif ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne 2) { exit $LASTEXITCODE }\r\nexit 0\r\n"
            .to_string()
    };

    run_elevated_powershell_blocking(
        if install_and_start { "svc-start" } else { "svc-stop" },
        &script_body,
        if install_and_start { "注册并启动组网服务" } else { "停止组网服务" },
    )?;
    Ok("已完成内嵌组网服务与 UDP 41641 直连防火墙配置".into())
}

pub async fn ensure_kernel() -> Result<String, String> {
    #[cfg(not(windows))]
    {
        let state = daemon_reachable().await?;
        return Ok(format!("本机组网服务运行中（{state}）"));
    }
    #[cfg(windows)]
    {
        let meta = tokio::task::spawn_blocking(query_windows_service_meta)
            .await
            .unwrap_or_default();
        let ours = service_uses_bundled_daemon_with_image(&meta.service_image);
        if ours == Some(true) && meta.firewall_ready {
            if let Ok(state) = wake_kernel().await {
                invalidate_kernel_cache();
                return Ok(state);
            }
        }
        let detail = tokio::task::spawn_blocking(|| run_service_ops_blocking(true))
            .await
            .map_err(|e| e.to_string())??;
        invalidate_kernel_cache();
        let state = wait_daemon_reachable(16).await?;
        let _ = crate::tailscale::prefs::kick_ipn_nonblocking().await;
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
}

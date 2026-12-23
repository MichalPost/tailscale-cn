//! 内嵌内核探测、Windows 服务路径解析、防火墙规则检查与通用防冲突 UAC 提权执行器。

use crate::tailscale::cli::{
    cli_program, daemon_program, hidden_std_command, invalidate_probe_cache, kernel_dir, probe,
    run_cli_async, run_cli_timeout,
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
        let sc_out = hidden_std_command("sc").args(["qc", "Tailscale"]).output().ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).to_string()).unwrap_or_default();
        let service_image = extract_binary_path_from_sc_qc(&sc_out).unwrap_or_default();
        let fw_out = hidden_std_command("netsh")
            .args(["advfirewall", "firewall", "show", "rule", "name=TailCN WireGuard UDP 41641"])
            .output().ok();
        CachedServiceMeta { service_image, firewall_ready: fw_out.map(|o| o.status.success()).unwrap_or(false) }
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
        .map(|d| d.join("VERSION.txt")).filter(|p| p.is_file())
        .and_then(|p| std::fs::read_to_string(p).ok()).unwrap_or_default().trim().to_string();
    let (cli_res, reachable, meta) = tokio::join!(probe(), daemon_reachable(), tokio::task::spawn_blocking(query_windows_service_meta));
    let meta = meta.unwrap_or_default();
    let service_ours = service_uses_bundled_daemon_with_image(&meta.service_image).unwrap_or(!cfg!(windows));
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
        Ok(state) if !bundled => format!("当前使用系统已有 Tailscale 服务运行（状态：{state}；开发/未内嵌内核模式）"),
        Ok(state) if cfg!(windows) && !meta.service_image.is_empty() && !service_ours => format!(
            "服务在响应（{state}），但当前指向外部安装：{}。点击「启动服务」可一键切换至 TailCN 内嵌内核并自动放行直连防火墙。",
            meta.service_image
        ),
        Ok(state) if state == "NoState" => "组网服务已就绪（未连接）。请打开「连接」开关或点击「浏览器登录」上线。".into(),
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
    let text = run_cli_timeout(&["status", "--json"], Duration::from_secs(4))
        .await
        .map_err(|e| format!("无法连接组网服务（{e}）。请点击「启动服务」注册或拉起系统服务 Tailscale。"))?;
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
        if let Ok(state) = daemon_reachable().await {
            if state == "NoState" {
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
            hidden_std_command("sc").args(["start", "Tailscale"]).output()
        })
        .await;
        invalidate_kernel_cache();
        wait_daemon_reachable(Duration::from_secs(5))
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

#[cfg(windows)]
fn read_tail_utf8(path: &std::path::Path, max_chars: usize) -> String {
    let Ok(raw) = std::fs::read_to_string(path) else { return String::new() };
    let trimmed = raw.trim();
    let count = trimmed.chars().count();
    if count <= max_chars { trimmed.to_string() } else { trimmed.chars().skip(count - max_chars).collect() }
}

#[cfg(windows)]
fn wait_child_with_timeout(mut child: std::process::Child, timeout: Duration, action_label: &str) -> Result<std::process::ExitStatus, String> {
    let deadline = Instant::now() + timeout;
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return Ok(status),
            Ok(None) if Instant::now() >= deadline => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!("等待管理员权限授权或「{action_label}」超时（{} 秒）。请检查任务栏是否有闪烁的 UAC 授权弹窗后重试。", timeout.as_secs()));
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(150)),
            Err(e) => return Err(format!("监控管理员维护进程失败：{e}")),
        }
    }
}

/// 通用 Windows UAC 提权脚本执行器：单调序号防冲突、UTF-8 BOM、日志回传、75s 超时及 1223 取消识别。
#[cfg(windows)]
pub fn run_elevated_powershell_blocking(tag: &str, script_body: &str, action_label: &str) -> Result<(), String> {
    use std::io::Read;
    use std::process::Stdio;
    let seq = ELEVATE_SEQ.fetch_add(1, Ordering::Relaxed);
    let pid = std::process::id();
    let temp_ps1 = std::env::temp_dir().join(format!("tailcn-elev-{pid}-{tag}-{seq}.ps1"));
    let temp_log = std::env::temp_dir().join(format!("tailcn-elev-{pid}-{tag}-{seq}.log"));
    let log_ps = temp_log.display().to_string().replace('\'', "''");
    let mut bom = vec![0xEF, 0xBB, 0xBF];
    bom.extend_from_slice(format!("$script:TailcnLog = '{log_ps}'\r\n{script_body}").as_bytes());
    std::fs::write(&temp_ps1, bom).map_err(|e| format!("写入管理员维护脚本失败：{e}"))?;

    let ps1_str = temp_ps1.display().to_string().replace('\'', "''");
    let mut cmd = hidden_std_command("powershell");
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    if is_process_elevated() {
        cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", &temp_ps1.display().to_string()]);
    } else {
        let launcher = format!(
            "try {{ $p = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File','\"{ps1_str}\"') -Verb RunAs -WindowStyle Hidden -Wait -PassThru; if ($null -eq $p) {{ exit 1223 }}; exit $p.ExitCode }} catch {{ if ($_.Exception.InnerException -and $_.Exception.InnerException.NativeErrorCode -eq 1223) {{ exit 1223 }}; if ($_.Exception.NativeErrorCode -eq 1223 -or $_.Exception.Message -match 'canceled|取消|1223') {{ exit 1223 }}; Write-Error $_; exit 1 }}"
        );
        cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &launcher]);
    }

    let mut child = cmd.spawn().map_err(|e| {
        let _ = std::fs::remove_file(&temp_ps1);
        let _ = std::fs::remove_file(&temp_log);
        format!("无法启动管理员维护进程：{e}")
    })?;
    let mut stderr_pipe = child.stderr.take();
    let status = match wait_child_with_timeout(child, Duration::from_secs(75), action_label) {
        Ok(s) => s,
        Err(e) => {
            let _ = std::fs::remove_file(&temp_ps1);
            let _ = std::fs::remove_file(&temp_log);
            return Err(e);
        }
    };
    let mut stderr_text = String::new();
    if let Some(mut se) = stderr_pipe.take() {
        let _ = se.read_to_string(&mut stderr_text);
    }
    let log_tail = read_tail_utf8(&temp_log, 600);
    let _ = std::fs::remove_file(&temp_ps1);
    let _ = std::fs::remove_file(&temp_log);
    if !status.success() {
        if status.code() == Some(1223) {
            return Err(format!("已取消管理员权限授权（UAC），「{action_label}」未变更。"));
        }
        let detail = if !log_tail.is_empty() { log_tail } else { stderr_text.trim().to_string() };
        return Err(format!(
            "{action_label}失败（退出码 {:?}）。请确认在弹出的 UAC 窗口点击「是」。{}",
            status.code(),
            if detail.is_empty() { String::new() } else { format!("\n详情：{detail}") }
        ));
    }
    Ok(())
}

#[cfg(windows)]
fn run_service_ops_blocking(install_and_start: bool) -> Result<String, String> {
    let daemon = daemon_program().ok_or_else(|| {
        "安装包内未找到组网服务文件（kernel\\tailscaled.exe）。请使用完整安装包重装 TailCN。".to_string()
    })?;
    let kdir = daemon.parent().ok_or_else(|| "无法解析内核目录".to_string())?;
    let wintun = kdir.join("wintun.dll");
    if !wintun.is_file() {
        return Err(format!("缺少虚拟网卡驱动 {}，请使用完整安装包重装。", wintun.display()));
    }
    let daemon_ps = daemon.display().to_string().replace('\'', "''");
    let dir_ps = kdir.display().to_string().replace('\'', "''");
    let helper = concat!(
        "$ErrorActionPreference = 'Continue'\r\n",
        "function Write-Log([string]$msg) { if ($script:TailcnLog) { Add-Content -LiteralPath $script:TailcnLog -Value $msg -Encoding UTF8 -ErrorAction SilentlyContinue } }\r\n",
        "function Invoke-Sc([string]$argLine) {\r\n",
        "  $psi = New-Object System.Diagnostics.ProcessStartInfo; $psi.FileName = 'sc.exe'; $psi.Arguments = $argLine; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true\r\n",
        "  $p = [System.Diagnostics.Process]::Start($psi); $ot = $p.StandardOutput.ReadToEndAsync(); $et = $p.StandardError.ReadToEndAsync()\r\n",
        "  if (-not $p.WaitForExit(15000)) { try { $p.Kill() } catch {}; return @{ Code = 1460; Out = 'sc.exe timeout' } }\r\n",
        "  return @{ Code = $p.ExitCode; Out = (($ot.Result + ' ' + $et.Result).Trim()) }\r\n",
        "}\r\n"
    );
    let script_body = if install_and_start {
        format!(
            "{helper}$daemonExe = '{daemon_ps}'; Set-Location -LiteralPath '{dir_ps}'\r\n\
             New-Item -ItemType Directory -Force -Path \"$env:ProgramData\\Tailscale\\Logs\" | Out-Null\r\n\
             if ((Invoke-Sc 'query Tailscale').Code -ne 1060) {{\r\n\
               $st = Invoke-Sc 'stop Tailscale'; Write-Log (\"stop=$($st.Code) $($st.Out)\"); $stopped = $false\r\n\
               for ($i = 0; $i -lt 35; $i++) {{ $q = Invoke-Sc 'query Tailscale'; if ($q.Code -eq 1060 -or $q.Out -match 'STOPPED') {{ $stopped = $true; break }}; Start-Sleep -Milliseconds 300 }}\r\n\
               if (-not $stopped) {{ Stop-Service -Name Tailscale -Force -ErrorAction SilentlyContinue; for ($i = 0; $i -lt 10; $i++) {{ $q = Invoke-Sc 'query Tailscale'; if ($q.Code -eq 1060 -or $q.Out -match 'STOPPED') {{ break }}; Start-Sleep -Milliseconds 300 }} }}\r\n\
             }}\r\n\
             if ((Invoke-Sc 'query Tailscale').Code -eq 1060) {{\r\n\
               $inst = & $daemonExe install-system-daemon 2>&1 | Out-String; Write-Log (\"install=$LASTEXITCODE $inst\")\r\n\
               if ((Invoke-Sc 'query Tailscale').Code -eq 1060) {{ $cr = Invoke-Sc ('create Tailscale binPath= \"\\\"' + $daemonExe + '\\\"\" start= auto DisplayName= \"Tailscale\" depend= Dnscache/iphlpsvc/netprofm/WinHttpAutoProxySvc'); Write-Log (\"create=$($cr.Code) $($cr.Out)\"); if ($cr.Code -ne 0) {{ exit $cr.Code }} }}\r\n\
             }} else {{\r\n\
               $cfg = Invoke-Sc ('config Tailscale binPath= \"\\\"' + $daemonExe + '\\\"\" start= auto depend= Dnscache/iphlpsvc/netprofm/WinHttpAutoProxySvc'); Write-Log (\"config=$($cfg.Code) $($cfg.Out)\"); if ($cfg.Code -ne 0) {{ exit $cfg.Code }}\r\n\
             }}\r\n\
             netsh.exe advfirewall firewall delete rule name=\"TailCN tailscaled (In)\" | Out-Null\r\n\
             netsh.exe advfirewall firewall add rule name=\"TailCN tailscaled (In)\" dir=in action=allow program=$daemonExe enable=yes profile=any | Out-Null\r\n\
             netsh.exe advfirewall firewall delete rule name=\"TailCN WireGuard UDP 41641\" | Out-Null\r\n\
             netsh.exe advfirewall firewall add rule name=\"TailCN WireGuard UDP 41641\" dir=in action=allow protocol=UDP localport=41641 enable=yes profile=any | Out-Null\r\n\
             $sr = Invoke-Sc 'start Tailscale'; Write-Log (\"start=$($sr.Code) $($sr.Out)\")\r\n\
             if ($sr.Code -ne 0 -and $sr.Code -ne 1056) {{ exit $sr.Code }}\r\n\
             for ($i = 0; $i -lt 40; $i++) {{ $qr = Invoke-Sc 'query Tailscale'; if ($qr.Out -match 'RUNNING') {{ exit 0 }}; if ($i -gt 3 -and $qr.Out -match 'STOPPED') {{ Write-Log (\"stopped_after_start=$($qr.Out)\"); exit 1 }}; Start-Sleep -Milliseconds 300 }}\r\n\
             Write-Log 'Service did not reach RUNNING within 12s'; exit 1\r\n"
        )
    } else {
        format!(
            "{helper}$st = Invoke-Sc 'stop Tailscale'; Write-Log (\"stop=$($st.Code) $($st.Out)\")\r\n\
             if ($st.Code -ne 0 -and $st.Code -ne 1062 -and $st.Code -ne 1060) {{ exit $st.Code }}\r\n\
             for ($i = 0; $i -lt 30; $i++) {{ $q = Invoke-Sc 'query Tailscale'; if ($q.Code -eq 1060 -or $q.Out -match 'STOPPED') {{ exit 0 }}; Start-Sleep -Milliseconds 300 }}\r\nexit 0\r\n"
        )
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
}

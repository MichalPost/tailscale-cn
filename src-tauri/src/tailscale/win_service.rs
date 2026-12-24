//! Windows 提权脚本执行器与 `Tailscale` 系统服务注册/防火墙/自恢复配置。

#[cfg(windows)]
use crate::tailscale::cli::{daemon_program, hidden_std_command, strip_win_verbatim_prefix};
#[cfg(windows)]
use std::sync::atomic::{AtomicU64, Ordering};
#[cfg(windows)]
use std::time::{Duration, Instant};

#[cfg(windows)]
static ELEVATE_SEQ: AtomicU64 = AtomicU64::new(1);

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
    if count <= max_chars {
        trimmed.to_string()
    } else {
        trimmed.chars().skip(count - max_chars).collect()
    }
}

#[cfg(windows)]
fn wait_child_with_timeout(
    mut child: std::process::Child,
    timeout: Duration,
    action_label: &str,
) -> Result<std::process::ExitStatus, String> {
    let deadline = Instant::now() + timeout;
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return Ok(status),
            Ok(None) if Instant::now() >= deadline => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!(
                    "等待管理员权限授权或「{action_label}」超时（{} 秒）。请检查任务栏是否有闪烁的 UAC 授权弹窗后重试。",
                    timeout.as_secs()
                ));
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(150)),
            Err(e) => return Err(format!("监控管理员维护进程失败：{e}")),
        }
    }
}

/// 通用 Windows UAC 提权脚本执行器：单调序号防冲突、UTF-8 BOM、日志回传、75s 超时及 1223 取消识别。
#[cfg(windows)]
pub fn run_elevated_powershell_blocking(
    tag: &str,
    script_body: &str,
    action_label: &str,
) -> Result<(), String> {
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
        cmd.args([
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            &temp_ps1.display().to_string(),
        ]);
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
        let detail = if !log_tail.is_empty() {
            log_tail
        } else {
            stderr_text.trim().to_string()
        };
        return Err(format!(
            "{action_label}失败（退出码 {:?}）。请确认在弹出的 UAC 窗口点击「是」。{}",
            status.code(),
            if detail.is_empty() {
                String::new()
            } else {
                format!("\n详情：{detail}")
            }
        ));
    }
    Ok(())
}

#[cfg(windows)]
pub(crate) fn run_service_ops_blocking(install_and_start: bool) -> Result<String, String> {
    let daemon_raw = daemon_program().ok_or_else(|| {
        "安装包内未找到组网服务文件（kernel\\tailscaled.exe）。请使用完整安装包重装 TailCN。".to_string()
    })?;
    let daemon = strip_win_verbatim_prefix(daemon_raw);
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
             $qInit = Invoke-Sc 'query Tailscale'\r\n\
             $exists = ($qInit.Code -ne 1060)\r\n\
             $qcInit = if ($exists) {{ Invoke-Sc 'qc Tailscale' }} else {{ @{{ Out = '' }} }}\r\n\
             $isRunning = $exists -and ($qInit.Out -match 'RUNNING')\r\n\
             $hasVerbatim = $qcInit.Out -like '*\\\\?\\*'\r\n\
             $matchesOurs = $exists -and (-not $hasVerbatim) -and ($qcInit.Out.ToLowerInvariant().Contains($daemonExe.ToLowerInvariant()))\r\n\
             $skipRestart = $isRunning -and $matchesOurs\r\n\
             if (-not $skipRestart) {{\r\n\
               if ($exists) {{\r\n\
                 $st = Invoke-Sc 'stop Tailscale'; Write-Log (\"stop=$($st.Code) $($st.Out)\"); $stopped = $false\r\n\
                 for ($i = 0; $i -lt 35; $i++) {{ $q = Invoke-Sc 'query Tailscale'; if ($q.Code -eq 1060 -or $q.Out -match 'STOPPED') {{ $stopped = $true; break }}; Start-Sleep -Milliseconds 300 }}\r\n\
                 if (-not $stopped) {{ Stop-Service -Name Tailscale -Force -ErrorAction SilentlyContinue; for ($i = 0; $i -lt 10; $i++) {{ $q = Invoke-Sc 'query Tailscale'; if ($q.Code -eq 1060 -or $q.Out -match 'STOPPED') {{ break }}; Start-Sleep -Milliseconds 300 }} }}\r\n\
               }}\r\n\
               if (-not $exists -or (Invoke-Sc 'query Tailscale').Code -eq 1060) {{\r\n\
                 $inst = & $daemonExe install-system-daemon 2>&1 | Out-String; Write-Log (\"install=$LASTEXITCODE $inst\")\r\n\
                 if ((Invoke-Sc 'query Tailscale').Code -eq 1060) {{ $cr = Invoke-Sc ('create Tailscale binPath= \"\\\"' + $daemonExe + '\\\"\" start= auto DisplayName= \"Tailscale\" depend= Dnscache/iphlpsvc/netprofm/WinHttpAutoProxySvc'); Write-Log (\"create=$($cr.Code) $($cr.Out)\"); if ($cr.Code -ne 0) {{ exit $cr.Code }} }}\r\n\
               }}\r\n\
               $cfg = Invoke-Sc ('config Tailscale binPath= \"\\\"' + $daemonExe + '\\\"\" start= auto depend= Dnscache/iphlpsvc/netprofm/WinHttpAutoProxySvc'); Write-Log (\"config=$($cfg.Code) $($cfg.Out)\"); if ($cfg.Code -ne 0) {{ exit $cfg.Code }}\r\n\
             }} else {{\r\n\
               Invoke-Sc 'config Tailscale start= auto' | Out-Null\r\n\
             }}\r\n\
             Invoke-Sc 'failure Tailscale reset= 86400 actions= restart/3000/restart/5000/restart/10000' | Out-Null\r\n\
             netsh.exe advfirewall firewall delete rule name=\"TailCN tailscaled (In)\" | Out-Null\r\n\
             netsh.exe advfirewall firewall add rule name=\"TailCN tailscaled (In)\" dir=in action=allow \"program=$daemonExe\" enable=yes profile=any | Out-Null\r\n\
             netsh.exe advfirewall firewall delete rule name=\"TailCN WireGuard UDP 41641\" | Out-Null\r\n\
             netsh.exe advfirewall firewall add rule name=\"TailCN WireGuard UDP 41641\" dir=in action=allow protocol=UDP localport=41641 enable=yes profile=any | Out-Null\r\n\
             if (-not $skipRestart) {{\r\n\
               $sr = Invoke-Sc 'start Tailscale'; Write-Log (\"start=$($sr.Code) $($sr.Out)\")\r\n\
               if ($sr.Code -ne 0 -and $sr.Code -ne 1056) {{ exit $sr.Code }}\r\n\
               for ($i = 0; $i -lt 40; $i++) {{ $qr = Invoke-Sc 'query Tailscale'; if ($qr.Out -match 'RUNNING') {{ exit 0 }}; if ($i -gt 3 -and $qr.Out -match 'STOPPED') {{ Write-Log (\"stopped_after_start=$($qr.Out)\"); exit 1 }}; Start-Sleep -Milliseconds 300 }}\r\n\
               Write-Log 'Service did not reach RUNNING within 12s'; exit 1\r\n\
             }}\r\n\
             exit 0\r\n"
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

//! 组网运行态、偏好设置、原生 `winreg` IP 转发持久化检测与一键 UAC 开启系统 IP 转发。

use crate::tailscale::cli::{
    cli_program, daemon_program, hidden_std_command, hidden_tokio_command, run_cli_async,
};
use crate::tailscale::kernel::{daemon_reachable, ensure_kernel, wake_kernel};
use crate::tailscale::localapi;
use crate::tailscale::status::{get_status, invalidate_status_cache};
use crate::tailscale::types::{IpForwardHint, StatusView};
use serde_json::json;
use std::net::{Ipv4Addr, ToSocketAddrs};
use std::sync::Mutex;
use std::time::{Duration, Instant};

fn is_fake_ip_v4(ip: Ipv4Addr) -> bool {
    let o = ip.octets();
    o[0] == 198 && (o[1] == 18 || o[1] == 19)
}

fn control_host_from_url(control_url: &str) -> String {
    let trimmed = control_url.trim();
    if trimmed.is_empty() {
        return "controlplane.tailscale.com".to_string();
    }
    let no_scheme = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .unwrap_or(trimmed);
    let host_port = no_scheme.split('/').next().unwrap_or(no_scheme);
    let host = if let Some(rest) = host_port.strip_prefix('[') {
        rest.split(']').next().unwrap_or(rest)
    } else {
        host_port.split(':').next().unwrap_or(host_port)
    };
    if host.is_empty() { "controlplane.tailscale.com".to_string() } else { host.to_string() }
}

pub async fn detect_controlplane_fake_ip(control_url: &str) -> Option<String> {
    let host = control_host_from_url(control_url);
    let fut = tokio::task::spawn_blocking(move || {
        (host.as_str(), 443)
            .to_socket_addrs()
            .ok()?
            .find_map(|addr| match addr.ip() {
                std::net::IpAddr::V4(v4) if is_fake_ip_v4(v4) => Some(v4.to_string()),
                _ => None,
            })
    });
    tokio::time::timeout(Duration::from_millis(1200), fut)
        .await
        .ok()
        .and_then(Result::ok)
        .flatten()
}

async fn evaluate_connect_state(initial_state: &str, allow_auto_clash_fix: bool) -> Result<String, String> {
    let mut final_state = initial_state.to_string();
    if final_state == "NoState" || final_state == "Stopped" || final_state == "Starting" || final_state.is_empty() {
        for _ in 0..8 {
            tokio::time::sleep(Duration::from_millis(300)).await;
            invalidate_status_cache();
            if let Ok(s) = daemon_reachable().await {
                final_state = s;
                if matches!(final_state.as_str(), "Running" | "NeedsLogin" | "NeedsMachineAuth") {
                    break;
                }
            }
        }
    }
    match final_state.as_str() {
        "Running" => Ok("已连接到组网".into()),
        "NeedsLogin" => Err("当前设备需要登录，请点击「浏览器登录」完成验证。".into()),
        "NeedsMachineAuth" => Err("本机需要管理员在控制台审批授权后才能上线。".into()),
        _ => {
            invalidate_status_cache();
            let st = get_status().await.ok();
            let control_url = st.as_ref().map(|s| s.prefs.control_url.as_str()).unwrap_or("");
            let host = control_host_from_url(control_url);
            if let Some(fake_ip) = detect_controlplane_fake_ip(control_url).await {
                let mut fix_note = String::new();
                if allow_auto_clash_fix {
                    match crate::tailscale::clash::auto_fix_clash_tailscale_bypass(None, None).await {
                        Ok(_) => {
                            tokio::time::sleep(Duration::from_millis(350)).await;
                            let _ = kick_ipn_nonblocking().await;
                            let mut next_state = String::new();
                            for _ in 0..10 {
                                tokio::time::sleep(Duration::from_millis(350)).await;
                                invalidate_status_cache();
                                if let Ok(s) = daemon_reachable().await {
                                    next_state = s;
                                    if matches!(next_state.as_str(), "Running" | "Starting" | "NeedsLogin" | "NeedsMachineAuth") {
                                        break;
                                    }
                                }
                            }
                            match next_state.as_str() {
                                "Running" => return Ok("已自动添加 Clash 绕过规则并连接到组网".into()),
                                "Starting" => return Ok("已自动添加 Clash 绕过规则，正在建立组网连接…".into()),
                                "NeedsLogin" => return Err("已自动添加 Clash 绕过规则，当前设备需要登录，请点击「浏览器登录」完成验证。".into()),
                                _ => fix_note = format!("\n已尝试自动写入 Clash 绕过规则并重试，当前状态仍为 {next_state}。"),
                            }
                        }
                        Err(e) => fix_note = format!("\n自动修复 Clash 规则未成功：{e}"),
                    }
                }
                return Err(format!(
                    "无法连接 Tailscale 控制面：本机代理（Clash/Mihomo）将 {host} 解析为 Fake-IP（{fake_ip}），导致组网内核无法同步状态而停留在「未连接」。请在代理软件的 fake-ip-filter 中加入 *.tailscale.com、*.tailscale.io、*.ts.net（或关闭 TUN Fake-IP）后重试。{fix_note}"
                ));
            }
            if final_state == "Starting" {
                return Ok("正在建立组网连接，请稍候…".into());
            }
            if let Some(s) = st.filter(|x| !x.health.is_empty()) {
                return Err(format!(
                    "连接未生效（内核仍处于 {final_state}）：{}。请检查网络或代理设置后重试。",
                    s.health.join("；")
                ));
            }
            Err(format!("连接请求已发送，但组网内核仍处于 {final_state} 未上线。请前往「网络体检医生」排查控制面连通性。"))
        }
    }
}

static IP_FORWARD_CACHE: Mutex<Option<(Instant, IpForwardHint)>> = Mutex::new(None);

pub fn invalidate_ip_forward_cache() {
    if let Ok(mut g) = IP_FORWARD_CACHE.lock() {
        *g = None;
    }
}

pub async fn kick_ipn_nonblocking() -> Result<String, String> {
    let state = daemon_reachable().await?;
    if matches!(
        state.as_str(),
        "Running" | "NeedsLogin" | "Starting" | "NeedsMachineAuth"
    ) {
        return Ok(state);
    }

    let patch = if cfg!(windows) {
        json!({
            "WantRunning": true,
            "WantRunningSet": true,
            "ForceDaemon": true,
            "ForceDaemonSet": true
        })
    } else {
        json!({
            "WantRunning": true,
            "WantRunningSet": true
        })
    };
    let _ = localapi::request("PATCH", "/localapi/v0/prefs", Some(patch.to_string())).await;
    let _ = localapi::request("POST", "/localapi/v0/start", Some("{}".to_string())).await;
    invalidate_status_cache();
    tokio::time::sleep(Duration::from_millis(400)).await;
    if let Ok(next) = daemon_reachable().await {
        if next != "NoState" {
            return Ok(next);
        }
    }

    let program = cli_program();
    #[cfg(windows)]
    {
        let mut set_cmd = hidden_tokio_command(&program);
        set_cmd.args(["set", "--unattended=true"]);
        let _ = tokio::time::timeout(Duration::from_secs(4), set_cmd.output()).await;
    }
    let mut cmd = hidden_tokio_command(&program);
    #[cfg(windows)]
    cmd.args(["up", "--unattended=true", "--timeout=5s"]);
    #[cfg(not(windows))]
    cmd.args(["up", "--timeout=5s"]);

    let _ = tokio::time::timeout(Duration::from_secs(6), cmd.output()).await;
    invalidate_status_cache();
    daemon_reachable().await
}

pub async fn set_running(want: bool) -> Result<String, String> {
    if want {
        let _ = wake_kernel().await;
        if daemon_reachable().await.is_err() {
            ensure_kernel().await?;
        }

        if let Ok(cur) = get_status().await {
            if cur.backend_state == "NeedsLogin" || cur.prefs.logged_out {
                return Err(
                    "本机尚未登录账号，无法直接连接上线。请点击「浏览器登录」完成身份验证。".into(),
                );
            }
        }

        let patch = if cfg!(windows) {
            json!({
                "WantRunning": true,
                "WantRunningSet": true,
                "ForceDaemon": true,
                "ForceDaemonSet": true
            })
        } else {
            json!({
                "WantRunning": true,
                "WantRunningSet": true
            })
        };
        if localapi::request("PATCH", "/localapi/v0/prefs", Some(patch.to_string()))
            .await
            .is_ok()
        {
            tokio::time::sleep(Duration::from_millis(250)).await;
            invalidate_status_cache();
            let cur_state = daemon_reachable().await.unwrap_or_default();
            if cur_state == "NoState" {
                let next = kick_ipn_nonblocking().await?;
                return evaluate_connect_state(&next, true).await;
            }
            return evaluate_connect_state(&cur_state, true).await;
        }

        let state = kick_ipn_nonblocking().await?;
        evaluate_connect_state(&state, true).await
    } else {
        let patch = json!({
            "WantRunning": false,
            "WantRunningSet": true
        });
        if localapi::request("PATCH", "/localapi/v0/prefs", Some(patch.to_string()))
            .await
            .is_ok()
        {
            invalidate_status_cache();
            return Ok("已断开组网连接".into());
        }
        let out = run_cli_async(&["down"]).await?;
        invalidate_status_cache();
        Ok(out)
    }
}

pub async fn set_pref(flag: &str, value: bool) -> Result<String, String> {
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
        return Err(format!("不支持的组网偏好项：{flag}"));
    }

    if flag == "ssh" && value && cfg!(windows) {
        return Err(
            "Windows 平台上的 Tailscale 内核目前仅支持作为 SSH 客户端，不支持开启内置 Tailscale SSH 服务端。如需远程 SSH 登录本机，请启用 Windows 系统自带的 OpenSSH Server 并通过本机组网 IP 连接。"
                .into(),
        );
    }

    if (flag == "auto-update" || flag == "update-check") && value && daemon_program().is_some() {
        return Err(
            "当前使用的是 TailCN 安装包内嵌的开源编译版内核，不支持官方 MSI 通道自动更新。请在「偏好」或「关于」页通过「检查 TailCN 更新」随客户端升级内核。"
                .into(),
        );
    }

    let arg = format!("--{flag}={}", if value { "true" } else { "false" });
    let out = run_cli_async(&["set", &arg]).await?;
    invalidate_status_cache();
    Ok(out)
}

pub async fn set_string_pref(flag: &str, value: String) -> Result<String, String> {
    let allowed = [
        "advertise-routes",
        "hostname",
        "relay-server-port",
        "relay-server-static-endpoints",
        "exit-node",
        "nickname",
    ];
    if !allowed.contains(&flag) {
        return Err(format!("不支持的字符串偏好项：{flag}"));
    }
    let clean = value.trim();
    if clean.contains('\0') || clean.contains('\n') || clean.contains('\r') {
        return Err("输入参数包含非法换行或控制字符".into());
    }
    let arg = format!("--{flag}={clean}");
    let out = run_cli_async(&["set", &arg]).await?;
    invalidate_status_cache();
    Ok(out)
}

pub async fn set_exit_node(target: Option<String>) -> Result<String, String> {
    let out = match target {
        Some(t) if !t.trim().is_empty() => {
            let clean = t.trim();
            if clean.starts_with('-') || clean.contains(char::is_whitespace) {
                return Err("出口节点标识包含非法字符".into());
            }
            let arg = format!("--exit-node={clean}");
            run_cli_async(&["set", &arg]).await?
        }
        _ => run_cli_async(&["set", "--exit-node="]).await?,
    };
    invalidate_status_cache();
    Ok(out)
}

pub fn open_webclient_hint(status: &StatusView) -> String {
    if let Some(ip4) = status.self_ips.iter().find(|ip| ip.contains('.')) {
        return format!("http://{ip4}:5252");
    }
    let host = if !status.self_dns.is_empty() {
        status.self_dns.trim_end_matches('.')
    } else {
        status.self_host.as_str()
    };
    if host.is_empty() {
        "http://100.100.100.100:5252".into()
    } else {
        format!("http://{host}:5252")
    }
}

#[cfg(windows)]
pub fn is_ip_enable_router_reg_enabled() -> bool {
    use winreg::enums::HKEY_LOCAL_MACHINE;
    use winreg::RegKey;

    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    hklm.open_subkey(r"SYSTEM\CurrentControlSet\Services\Tcpip\Parameters")
        .and_then(|key| key.get_value::<u32, _>("IPEnableRouter"))
        .map(|v| v == 1)
        .unwrap_or(false)
}

pub async fn ip_forward_hint() -> IpForwardHint {
    if let Ok(guard) = IP_FORWARD_CACHE.lock() {
        if let Some((at, cached)) = guard.as_ref() {
            if at.elapsed() < Duration::from_secs(15) {
                return cached.clone();
            }
        }
    }

    #[cfg(windows)]
    let hint = {
        let reg_ok = is_ip_enable_router_reg_enabled();
        let iface_fut = tokio::task::spawn_blocking(|| {
            hidden_std_command("powershell")
                .args([
                    "-NoProfile",
                    "-NonInteractive",
                    "-Command",
                    "(Get-NetIPInterface -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {$_.Forwarding -eq 'Enabled'} | Measure-Object).Count",
                ])
                .output()
                .ok()
                .and_then(|o| String::from_utf8_lossy(&o.stdout).trim().parse::<u32>().ok())
                .unwrap_or(0)
                > 0
        });
        let iface_ok = tokio::time::timeout(Duration::from_secs(4), iface_fut)
            .await
            .ok()
            .and_then(Result::ok)
            .unwrap_or(false);

        if reg_ok || iface_ok {
            IpForwardHint {
                ok: true,
                registry_persistent: reg_ok,
                detail: if reg_ok {
                    "已启用系统网卡 IP 转发（且注册表 IPEnableRouter=1 已持久化），满足子网路由器与出口节点转发条件。".into()
                } else {
                    "当前网卡已开启 IP 转发（临时生效）。建议点击「一键持久化开启」写入 IPEnableRouter 注册表防重启失效。".into()
                },
                steps: vec![],
            }
        } else {
            IpForwardHint {
                ok: false,
                registry_persistent: false,
                detail: "本机尚未开启 Windows 系统 IP 转发，作为子网路由器或出口节点时其它设备的流量无法跨网卡转发。".into(),
                steps: vec![
                    "可直接点击右侧「一键开启 Windows IP 转发」自动完成注册表与网卡转发配置。".into(),
                    "最后在「云端管理 → 设备治理」一键批准本机宣告的子网路由或出口节点。".into(),
                ],
            }
        }
    };

    #[cfg(not(windows))]
    let hint = {
        let v4_ok = std::fs::read_to_string("/proc/sys/net/ipv4/ip_forward")
            .map(|s| s.trim() == "1")
            .unwrap_or(false);
        if v4_ok {
            IpForwardHint {
                ok: true,
                registry_persistent: true,
                detail: "已检测到本机 net.ipv4.ip_forward = 1，IP 转发已就绪。".into(),
                steps: vec![],
            }
        } else {
            IpForwardHint {
                ok: false,
                registry_persistent: false,
                detail: "当前系统未开启 IPv4 转发（net.ipv4.ip_forward != 1）。".into(),
                steps: vec![
                    "在终端执行：sudo sysctl -w net.ipv4.ip_forward=1".into(),
                    "持久化写入：/etc/sysctl.d/99-tailscale.conf".into(),
                ],
            }
        }
    };

    if let Ok(mut guard) = IP_FORWARD_CACHE.lock() {
        *guard = Some((Instant::now(), hint.clone()));
    }
    hint
}

pub async fn enable_ip_forward() -> Result<IpForwardHint, String> {
    #[cfg(not(windows))]
    {
        Err("非 Windows 平台请在终端执行：sudo sysctl -w net.ipv4.ip_forward=1".into())
    }
    #[cfg(windows)]
    {
        let script = "\
            $ErrorActionPreference = 'Stop'\r\n\
            Set-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters' -Name 'IPEnableRouter' -Value 1 -Type DWord\r\n\
            Get-NetIPInterface -AddressFamily IPv4 -ErrorAction SilentlyContinue | Set-NetIPInterface -Forwarding Enabled -ErrorAction SilentlyContinue\r\n\
            sc.exe config RemoteAccess start= auto 2>$null | Out-Null\r\n\
            net.exe start RemoteAccess 2>$null | Out-Null\r\n\
            exit 0\r\n";
        tokio::task::spawn_blocking(move || {
            crate::tailscale::kernel::run_elevated_powershell_blocking(
                "ip-forward",
                script,
                "开启 Windows IP 转发",
            )
        })
        .await
        .map_err(|e| e.to_string())??;

        invalidate_ip_forward_cache();
        Ok(ip_forward_hint().await)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_fake_ip_v4_range() {
        assert!(is_fake_ip_v4(Ipv4Addr::new(198, 18, 2, 190)));
        assert!(is_fake_ip_v4(Ipv4Addr::new(198, 19, 0, 1)));
        assert!(!is_fake_ip_v4(Ipv4Addr::new(198, 17, 255, 254)));
        assert!(!is_fake_ip_v4(Ipv4Addr::new(198, 20, 0, 1)));
        assert_eq!(control_host_from_url(""), "controlplane.tailscale.com");
        assert_eq!(control_host_from_url("https://hs.example.com:8443/api"), "hs.example.com");
    }
}

//! 登录认证、Headscale 自定义控制面（--login-server）与多账号档案切换（非阻塞子进程清理 + ControlURL 展示）。

use crate::tailscale::cli::{cli_program, hidden_std_command, run_cli_async};
use crate::tailscale::kernel::{daemon_reachable, wake_kernel};
use crate::tailscale::localapi::{self, IpnAuthEvent};
use crate::tailscale::prefs::detect_controlplane_fake_ip;
pub use crate::tailscale::profiles::{list_profiles, remove_profile, switch_profile};
use crate::tailscale::status::{get_status, invalidate_status_cache};
use serde_json::json;
use std::io::Read;
use std::process::{Child, Stdio};
use std::sync::{Arc, Mutex};
use std::time::Duration;

const MAX_AUTH_OUTPUT_BYTES: usize = 16 * 1024;

static ACTIVE_AUTH_CHILD: Mutex<Option<Child>> = Mutex::new(None);

fn replace_auth_child(next: Option<Child>) {
    let old = ACTIVE_AUTH_CHILD
        .lock()
        .ok()
        .and_then(|mut guard| {
            let prev = guard.take();
            *guard = next;
            prev
        });
    if let Some(mut child) = old {
        std::thread::spawn(move || {
            let _ = child.kill();
            let _ = child.wait();
        });
    }
}

fn validate_login_server(url: Option<&str>) -> Result<Option<String>, String> {
    let Some(raw) = url.map(str::trim).filter(|s| !s.is_empty()) else {
        return Ok(None);
    };
    if raw.starts_with('-') || raw.contains(char::is_whitespace) {
        return Err("控制服务器地址格式非法".into());
    }
    if !(raw.starts_with("https://") || raw.starts_with("http://")) {
        return Err("自定义控制服务器地址须以 https:// 或 http:// 开头".into());
    }
    Ok(Some(raw.trim_end_matches('/').to_string()))
}

fn push_capped(buf: &Arc<Mutex<String>>, chunk: &str) {
    if let Ok(mut g) = buf.lock() {
        if g.len() >= MAX_AUTH_OUTPUT_BYTES {
            return;
        }
        let remain = MAX_AUTH_OUTPUT_BYTES - g.len();
        if chunk.len() <= remain {
            g.push_str(chunk);
        } else {
            let end = chunk.floor_char_boundary(remain);
            g.push_str(&chunk[..end]);
        }
    }
}

fn take_exited_auth_child() -> Option<std::process::ExitStatus> {
    ACTIVE_AUTH_CHILD.lock().ok().and_then(|mut guard| {
        let status = guard.as_mut()?.try_wait().ok()??;
        let _ = guard.take();
        Some(status)
    })
}

fn spawn_pipe_reader<R: Read + Send + 'static>(pipe: Option<R>, buf: Arc<Mutex<String>>) {
    let Some(mut reader) = pipe else { return };
    std::thread::spawn(move || {
        let mut tmp = [0u8; 2048];
        while let Ok(n) = reader.read(&mut tmp) {
            if n == 0 { break; }
            push_capped(&buf, &String::from_utf8_lossy(&tmp[..n]));
        }
    });
}

fn spawn_output_drain(child: &mut Child) -> Arc<Mutex<String>> {
    let captured = Arc::new(Mutex::new(String::new()));
    spawn_pipe_reader(child.stdout.take(), Arc::clone(&captured));
    spawn_pipe_reader(child.stderr.take(), Arc::clone(&captured));
    captured
}

fn read_captured(buf: &Arc<Mutex<String>>) -> String {
    buf.lock().map(|g| g.trim().to_string()).unwrap_or_default()
}

pub fn extract_auth_url_from_text(text: &str) -> Option<String> {
    let mut fallback: Option<String> = None;
    for token in text.split_whitespace() {
        let trimmed = token.trim_matches(|c: char| matches!(c, '\'' | '"' | '<' | '>' | '(' | ')' | '[' | ']' | '{' | '}' | ',' | '.' | ';' | ':'));
        let pos = trimmed.find("https://").or_else(|| trimmed.find("http://"));
        let Some(idx) = pos else { continue };
        let url = trimmed[idx..].trim_end_matches(|c: char| matches!(c, '\'' | '"' | '<' | '>' | ')' | ']' | '}' | ',' | '.' | ';'));
        if url.len() <= 10 || !url.contains('.') {
            continue;
        }
        if url.contains("/a/") || url.contains("/login") || url.contains("/register") {
            return Some(url.to_string());
        }
        if fallback.is_none() {
            fallback = Some(url.to_string());
        }
    }
    fallback
}

pub fn extract_controlplane_health_hint(health: &[String]) -> Option<String> {
    let matched: Vec<&str> = health
        .iter()
        .map(String::as_str)
        .filter(|h| {
            let l = h.to_ascii_lowercase();
            l.contains("register request")
                || l.contains("context deadline exceeded")
                || l.contains("connection refused")
                || l.contains("no such host")
                || l.contains("coordination server")
                || l.contains("unable to connect")
        })
        .collect();
    if matched.is_empty() {
        return None;
    }
    let joined = matched.join("；");
    let lower = joined.to_ascii_lowercase();
    let proxy_tip = if lower.contains("deadline exceeded")
        || lower.contains("connection refused")
        || lower.contains("no such host")
        || lower.contains("unable to connect")
    {
        "（提示：若开启了 Clash/Mihomo TUN 或系统代理，LocalSystem 服务流量可能被拦截或超时，请将 controlplane.tailscale.com / login.tailscale.com 加入直连或 TUN 绕过）"
    } else {
        ""
    };
    Some(format!("{joined}{proxy_tip}"))
}

fn format_fake_ip_block_error(control_url: &str, fake_ip: &str) -> String {
    let target = if control_url.trim().is_empty() {
        "controlplane.tailscale.com".to_string()
    } else {
        control_url.trim().to_string()
    };
    format!(
        "无法连接 Tailscale 控制面：本机代理（Clash/Mihomo）正将 {target} 解析为 Fake-IP（{fake_ip}），订阅配置可能覆盖了 dns_config.yaml 的过滤规则。请点击下方「一键修复 Clash 绕过」写入全局扩展脚本 Script.js，然后在 Clash Verge 点击一次「重载配置」（或临时关闭 TUN 开关）后再试。"
    )
}

async fn format_controlplane_error(base: &str, control_url: &str, cli_out: &str) -> String {
    let mut msg = base.to_string();
    if !cli_out.trim().is_empty() {
        msg.push_str(&format!("\nCLI 输出：{}", cli_out.trim()));
    }
    if let Some(fake_ip) = detect_controlplane_fake_ip(control_url).await {
        msg.push_str(&format!(
            "\n代理劫持：检测到控制面域名被 Clash/Mihomo 解析为 Fake-IP（{fake_ip}），请前往「网络体检医生」写入 fake-ip-filter 绕过规则后重试。"
        ));
    }
    if let Ok(s) = get_status().await {
        if let Some(h) = extract_controlplane_health_hint(&s.health) {
            msg.push_str(&format!("\n内核告警：{h}"));
        }
    }
    msg
}

async fn current_auth_url_or_logged_in(
    allow_running_done: bool,
    ignore_url: Option<&str>,
) -> Option<Result<String, String>> {
    invalidate_status_cache();
    let Ok(s) = get_status().await else {
        return None;
    };
    if !s.auth_url.is_empty() && ignore_url != Some(s.auth_url.as_str()) {
        return Some(Ok(s.auth_url));
    }
    if allow_running_done
        && s.backend_state == "Running"
        && !s.prefs.logged_out
        && (!s.account.login_name.is_empty() || !s.self_ips.is_empty())
    {
        return Some(Ok("已登录（本机已在组网中）".into()));
    }
    None
}

async fn try_fast_ipn_login(
    start_if_nostate: bool,
    allow_running_done: bool,
    ignore_url: Option<String>,
) -> Option<Result<String, String>> {
    let watch = tokio::spawn(localapi::watch_ipn_bus_for_auth(
        Duration::from_secs(6),
        allow_running_done,
        ignore_url.clone(),
    ));
    tokio::time::sleep(Duration::from_millis(60)).await;
    if start_if_nostate {
        let patch = if cfg!(windows) {
            json!({
                "WantRunning": true,
                "WantRunningSet": true,
                "ForceDaemon": true,
                "ForceDaemonSet": true
            })
        } else {
            json!({ "WantRunning": true, "WantRunningSet": true })
        };
        let _ = localapi::request("PATCH", "/localapi/v0/prefs", Some(patch.to_string())).await;
        let _ = localapi::request("POST", "/localapi/v0/start", Some("{}".to_string())).await;
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    let _ = localapi::request("POST", "/localapi/v0/login-interactive", None).await;
    match watch.await.ok()? {
        Ok(IpnAuthEvent::AuthUrl(u)) => Some(Ok(u)),
        Ok(IpnAuthEvent::AlreadyRunning) => Some(Ok("已登录（本机已在组网中）".into())),
        Ok(IpnAuthEvent::ControlError(err)) => Some(Err(
            format_controlplane_error(&format!("控制面返回登录错误：{err}"), "", "").await,
        )),
        Ok(IpnAuthEvent::Timeout) | Err(_) => {
            current_auth_url_or_logged_in(allow_running_done, ignore_url.as_deref()).await
        }
    }
}

async fn run_cli_login_fallback(
    server: Option<String>,
    allow_running_done: bool,
    ignore_url: Option<String>,
) -> Result<String, String> {
    let control_url = server.as_deref().unwrap_or("");
    if let Some(fake_ip) = detect_controlplane_fake_ip(control_url).await {
        return Err(format_fake_ip_block_error(control_url, &fake_ip));
    }
    let mut watch = tokio::spawn(localapi::watch_ipn_bus_for_auth(
        Duration::from_secs(14),
        allow_running_done,
        ignore_url.clone(),
    ));
    let program = cli_program();
    let mut cmd = hidden_std_command(&program);
    cmd.args(["login", "--timeout=120s"])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    cmd.arg("--unattended=true");
    if let Some(ref srv) = server {
        cmd.arg(format!("--login-server={srv}"));
    }
    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            watch.abort();
            return Err(format!("无法发起登录进程：{e}"));
        }
    };
    let captured = spawn_output_drain(&mut child);
    replace_auth_child(Some(child));

    let control_url = server.as_deref().unwrap_or("");
    for tick in 0..70 {
        tokio::time::sleep(Duration::from_millis(200)).await;
        if watch.is_finished() {
            if let Ok(Ok(ev)) = (&mut watch).await {
                match ev {
                    IpnAuthEvent::AuthUrl(u) => return Ok(u),
                    IpnAuthEvent::AlreadyRunning => return Ok("已登录（本机已在组网中）".into()),
                    IpnAuthEvent::ControlError(err) => {
                        replace_auth_child(None);
                        return Err(format_controlplane_error(
                            &format!("控制面返回登录错误：{err}"),
                            control_url,
                            &read_captured(&captured),
                        )
                        .await);
                    }
                    IpnAuthEvent::Timeout => {}
                }
            }
        }
        if let Some(url) = extract_auth_url_from_text(&read_captured(&captured)) {
            watch.abort();
            return Ok(url);
        }
        if let Some(status) = take_exited_auth_child() {
            tokio::time::sleep(Duration::from_millis(80)).await;
            let final_out = read_captured(&captured);
            if let Some(url) = extract_auth_url_from_text(&final_out) {
                watch.abort();
                return Ok(url);
            }
            if let Some(done) =
                current_auth_url_or_logged_in(allow_running_done, ignore_url.as_deref()).await
            {
                watch.abort();
                return done;
            }
            watch.abort();
            if status.success() {
                return Ok(if final_out.is_empty() {
                    "登录命令已完成，若状态未刷新请点击「刷新」。".into()
                } else {
                    final_out
                });
            }
            return Err(format_controlplane_error(
                &format!("tailscale login 提前退出（状态码 {:?}）", status.code()),
                control_url,
                &final_out,
            )
            .await);
        }
        if tick % 5 == 4 {
            if let Some(done) =
                current_auth_url_or_logged_in(allow_running_done, ignore_url.as_deref()).await
            {
                watch.abort();
                return done;
            }
        }
    }

    watch.abort();
    replace_auth_child(None);
    let final_out = read_captured(&captured);
    Err(format_controlplane_error(
        "等待控制面返回登录链接超时。请检查本机能否访问 login.tailscale.com（或自建 Headscale 地址），或点击「启动服务」确保内嵌内核已就绪。",
        control_url,
        &final_out,
    )
    .await)
}

pub async fn login(login_server: Option<String>) -> Result<String, String> {
    let server = validate_login_server(login_server.as_deref())?;
    invalidate_status_cache();
    let mut initial = get_status().await.ok();
    if initial.is_none() {
        let _ = wake_kernel().await;
        if daemon_reachable().await.is_err() {
            return Err("组网服务尚未启动。请先在顶栏点击「启动服务」后再登录。".into());
        }
        invalidate_status_cache();
        initial = get_status().await.ok();
    }

    let was_running = initial
        .as_ref()
        .map(|s| s.backend_state == "Running" && !s.prefs.logged_out)
        .unwrap_or(false);

    if server.is_none() && !was_running {
        if let Some(ref s) = initial {
            if !s.auth_url.is_empty() {
                return Ok(s.auth_url.clone());
            }
        }
    }

    #[cfg(windows)]
    {
        let _ = localapi::request(
            "PATCH",
            "/localapi/v0/prefs",
            Some(json!({ "ForceDaemon": true, "ForceDaemonSet": true }).to_string()),
        )
        .await;
    }

    if server.is_none() && !was_running {
        let is_nostate = initial
            .as_ref()
            .map(|s| s.backend_state == "NoState")
            .unwrap_or(false);
        if let Some(done) = try_fast_ipn_login(is_nostate, true, None).await {
            return done;
        }
        if let Some(fake_ip) = detect_controlplane_fake_ip("").await {
            return Err(format_fake_ip_block_error("", &fake_ip));
        }
    }

    let ignore_url = if was_running {
        initial
            .as_ref()
            .map(|s| s.auth_url.clone())
            .filter(|u| !u.is_empty())
    } else {
        None
    };
    let allow_running_done = server.is_none() && !was_running;
    run_cli_login_fallback(server, allow_running_done, ignore_url).await
}

pub async fn force_reauth(login_server: Option<String>) -> Result<String, String> {
    let server = validate_login_server(login_server.as_deref())?;
    invalidate_status_cache();
    let ignore_url = get_status()
        .await
        .ok()
        .map(|s| s.auth_url)
        .filter(|u| !u.is_empty());

    if server.is_none() {
        if let Some(done) = try_fast_ipn_login(false, false, ignore_url.clone()).await {
            return done;
        }
    }

    run_cli_login_fallback(server, false, ignore_url).await
}

pub async fn logout() -> Result<String, String> {
    replace_auth_child(None);
    if localapi::request("POST", "/localapi/v0/logout", None)
        .await
        .is_ok()
    {
        invalidate_status_cache();
        return Ok("已登出当前账号".into());
    }
    let out = run_cli_async(&["logout"]).await?;
    invalidate_status_cache();
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_auth_url_from_cli_output() {
        let txt = "To authenticate, visit:\n\thttps://login.tailscale.com/a/12345abcde).\n";
        assert_eq!(
            extract_auth_url_from_text(txt).as_deref(),
            Some("https://login.tailscale.com/a/12345abcde")
        );
    }

    #[test]
    fn formats_controlplane_health_hint() {
        let health = vec![
            "You are logged out. The last login error was: register request: Post \"https://controlplane.tailscale.com/machine/register\": context deadline exceeded".to_string()
        ];
        let hint = extract_controlplane_health_hint(&health).unwrap_or_default();
        assert!(hint.contains("context deadline exceeded"));
        assert!(hint.contains("Clash/Mihomo"));
    }
}

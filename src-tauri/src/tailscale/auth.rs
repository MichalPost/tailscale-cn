//! 登录认证、Headscale 自定义控制面（--login-server）与多账号档案切换（非阻塞子进程清理 + ControlURL 展示）。

use crate::tailscale::cli::{cli_program, hidden_std_command, run_cli_async};
use crate::tailscale::kernel::{daemon_reachable, wake_kernel};
use crate::tailscale::localapi;
use crate::tailscale::prefs::kick_ipn_nonblocking;
use crate::tailscale::status::{get_status, invalidate_status_cache};
use crate::tailscale::types::{bool_field, str_field, ProfileView};
use serde_json::{json, Value};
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

fn validate_profile_id(raw: &str) -> Result<&str, String> {
    let clean = raw.trim();
    if clean.is_empty()
        || clean.len() > 64
        || clean.starts_with('-')
        || clean.contains("..")
        || !clean
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    {
        return Err("无效的账号档案标识符".into());
    }
    Ok(clean)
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

async fn current_auth_url_or_logged_in(allow_running_done: bool) -> Option<Result<String, String>> {
    invalidate_status_cache();
    let Ok(s) = get_status().await else {
        return None;
    };
    if !s.auth_url.is_empty() {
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

    if server.is_none() {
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

    let was_running = initial
        .as_ref()
        .map(|s| s.backend_state == "Running" && !s.prefs.logged_out)
        .unwrap_or(false);

    if server.is_none() && !was_running {
        if let Some(ref s) = initial {
            if s.backend_state == "NoState" {
                let _ = kick_ipn_nonblocking().await;
            }
        }
        let _ = localapi::request("POST", "/localapi/v0/login-interactive", None).await;
        for _ in 0..8 {
            tokio::time::sleep(Duration::from_millis(250)).await;
            if let Some(done) = current_auth_url_or_logged_in(true).await {
                return done;
            }
        }
    }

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
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("无法发起登录进程：{e}"))?;
    let captured = spawn_output_drain(&mut child);
    replace_auth_child(Some(child));

    let allow_running_done = server.is_none() && !was_running;
    for _ in 0..40 {
        tokio::time::sleep(Duration::from_millis(250)).await;
        let out_now = read_captured(&captured);
        if let Some(url) = extract_auth_url_from_text(&out_now) { return Ok(url); }

        if let Some(status) = take_exited_auth_child() {
            tokio::time::sleep(Duration::from_millis(if status.success() { 100 } else { 60 })).await;
            let final_out = read_captured(&captured);
            if let Some(url) = extract_auth_url_from_text(&final_out) { return Ok(url); }
            if let Some(done) = current_auth_url_or_logged_in(allow_running_done).await { return done; }
            if status.success() {
                return Ok(if final_out.is_empty() { "登录命令已完成，若状态未刷新请点击「刷新」。".into() } else { final_out });
            }
            let health_hint = get_status().await.ok().and_then(|s| extract_controlplane_health_hint(&s.health));
            let mut msg = format!("tailscale login 提前退出（状态码 {:?}）", status.code());
            if !final_out.is_empty() { msg.push_str(&format!("：{final_out}")); }
            if let Some(h) = health_hint { msg.push_str(&format!("\n内核告警：{h}")); }
            return Err(msg);
        }

        if let Some(done) = current_auth_url_or_logged_in(allow_running_done).await { return done; }
    }

    replace_auth_child(None);
    let final_out = read_captured(&captured);
    let health_hint = get_status().await.ok().and_then(|s| extract_controlplane_health_hint(&s.health));
    let mut msg = String::from("等待控制面返回登录链接超时。请检查本机能否访问 login.tailscale.com（或自建 Headscale 地址），或点击「启动服务」确保内嵌内核已就绪。");
    if !final_out.is_empty() { msg.push_str(&format!("\nCLI 输出：{final_out}")); }
    if let Some(h) = health_hint { msg.push_str(&format!("\n内核告警：{h}")); }
    Err(msg)
}

pub async fn force_reauth(login_server: Option<String>) -> Result<String, String> {
    let server = validate_login_server(login_server.as_deref())?;
    let mut cmd = hidden_std_command(cli_program());
    cmd.args(["up", "--force-reauth"]).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(windows)]
    cmd.arg("--unattended=true");
    if let Some(ref srv) = server { cmd.arg(format!("--login-server={srv}")); }
    let mut child = cmd.spawn().map_err(|e| format!("无法发起重新验证：{e}"))?;
    let captured = spawn_output_drain(&mut child);
    replace_auth_child(Some(child));

    for _ in 0..45 {
        tokio::time::sleep(Duration::from_millis(300)).await;
        if let Some(url) = extract_auth_url_from_text(&read_captured(&captured)) { return Ok(url); }
        if let Some(status) = take_exited_auth_child() {
            tokio::time::sleep(Duration::from_millis(80)).await;
            let final_out = read_captured(&captured);
            if let Some(url) = extract_auth_url_from_text(&final_out) { return Ok(url); }
            invalidate_status_cache();
            if let Ok(s) = get_status().await {
                if !s.auth_url.is_empty() { return Ok(s.auth_url); }
            }
            if !status.success() {
                return Err(format!("重新验证提前退出（状态码 {:?}）{}", status.code(), if final_out.is_empty() { String::new() } else { format!("：{final_out}") }));
            }
            return Ok("重新验证已完成。".into());
        }
        invalidate_status_cache();
        if let Ok(s) = get_status().await {
            if !s.auth_url.is_empty() { return Ok(s.auth_url); }
        }
    }
    Ok("已向组网服务发起重新验证请求；若浏览器未自动弹出，请点击「浏览器登录」。".into())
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

fn map_profile_json(p: &Value, current_id: &str) -> ProfileView {
    let id = {
        let a = str_field(p, "id");
        if !a.is_empty() { a } else { str_field(p, "ID") }
    };
    let nickname = {
        let a = str_field(p, "nickname");
        if !a.is_empty() { a } else { str_field(p, "Name") }
    };
    let tailnet = {
        let a = str_field(p, "tailnet");
        if !a.is_empty() {
            a
        } else {
            p.get("NetworkProfile")
                .map(|np| {
                    let d = str_field(np, "DisplayName");
                    if !d.is_empty() { d } else { str_field(np, "DomainName") }
                })
                .unwrap_or_default()
        }
    };
    let account = {
        let a = str_field(p, "account");
        if !a.is_empty() {
            a
        } else {
            p.get("UserProfile")
                .map(|up| str_field(up, "LoginName"))
                .unwrap_or_default()
        }
    };
    let control_url = {
        let a = str_field(p, "ControlURL");
        if !a.is_empty() { a } else { str_field(p, "controlUrl") }
    };
    let selected = bool_field(p, "selected") || (!current_id.is_empty() && id == current_id);
    ProfileView {
        id,
        nickname,
        tailnet,
        account,
        control_url,
        selected,
    }
}

pub async fn list_profiles() -> Result<Vec<ProfileView>, String> {
    if let (Ok(all_val), cur_res) = tokio::join!(
        localapi::get_json("/localapi/v0/profiles/"),
        localapi::get_json("/localapi/v0/profiles/current")
    ) {
        let current_id = cur_res
            .ok()
            .map(|c| {
                let id = str_field(&c, "ID");
                if !id.is_empty() { id } else { str_field(&c, "id") }
            })
            .unwrap_or_default();
        if let Some(arr) = all_val.as_array() {
            return Ok(arr
                .iter()
                .map(|p| map_profile_json(p, &current_id))
                .filter(|p| !p.id.is_empty())
                .collect());
        }
    }

    let text = match run_cli_async(&["switch", "--list", "--json"]).await {
        Ok(t) => t,
        Err(e) => {
            if e.to_lowercase().contains("not logged in")
                || e.to_lowercase().contains("no profiles")
            {
                return Ok(vec![]);
            }
            return Err(e);
        }
    };
    if text.trim().is_empty() || text.trim() == "null" {
        return Ok(vec![]);
    }
    let v: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    if v.is_null() {
        return Ok(vec![]);
    }
    if let Some(arr) = v.as_array() {
        return Ok(arr.iter().map(|p| map_profile_json(p, "")).collect());
    }
    Ok(vec![])
}

pub async fn switch_profile(id: String) -> Result<String, String> {
    let clean = validate_profile_id(&id)?;
    if localapi::request("POST", &format!("/localapi/v0/profiles/{clean}"), None)
        .await
        .is_ok()
    {
        invalidate_status_cache();
        return Ok("已切换账号档案".into());
    }
    let out = run_cli_async(&["switch", clean]).await?;
    invalidate_status_cache();
    Ok(out)
}

pub async fn remove_profile(id: String) -> Result<String, String> {
    let clean = validate_profile_id(&id)?;
    if localapi::request("DELETE", &format!("/localapi/v0/profiles/{clean}"), None)
        .await
        .is_ok()
    {
        invalidate_status_cache();
        return Ok("已移除本地账号档案".into());
    }
    let out = run_cli_async(&["switch", "remove", clean]).await?;
    invalidate_status_cache();
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_unsafe_profile_ids() {
        assert!(validate_profile_id("1a2b_profile").is_ok());
        assert!(validate_profile_id("../logout").is_err());
        assert!(validate_profile_id("-flag").is_err());
        assert!(validate_profile_id("a/b").is_err());
    }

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

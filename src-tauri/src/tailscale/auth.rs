//! 登录认证、Headscale 自定义控制面（--login-server）与多账号档案切换（非阻塞子进程清理 + ControlURL 展示）。

use crate::tailscale::cli::{cli_program, hidden_std_command, run_cli_async};
use crate::tailscale::kernel::{daemon_reachable, wake_kernel};
use crate::tailscale::localapi;
use crate::tailscale::prefs::kick_ipn_nonblocking;
use crate::tailscale::status::{get_status, invalidate_status_cache};
use crate::tailscale::types::{bool_field, str_field, ProfileView};
use serde_json::Value;
use std::process::Child;
use std::sync::Mutex;
use std::time::Duration;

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

async fn current_auth_url_or_logged_in(custom_server: bool) -> Option<Result<String, String>> {
    invalidate_status_cache();
    let Ok(s) = get_status().await else {
        return None;
    };
    if !s.auth_url.is_empty() {
        return Some(Ok(s.auth_url));
    }
    if !custom_server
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
    let _ = wake_kernel().await;
    if daemon_reachable().await.is_err() {
        return Err("组网服务尚未启动。请先在顶栏点击「启动服务」后再登录。".into());
    }

    if server.is_none() {
        if let Some(done) = current_auth_url_or_logged_in(false).await {
            return done;
        }
        let _ = kick_ipn_nonblocking().await;
        let _ = localapi::request("POST", "/localapi/v0/login-interactive", None).await;
        tokio::time::sleep(Duration::from_millis(300)).await;
        if let Some(done) = current_auth_url_or_logged_in(false).await {
            return done;
        }
    }

    let program = cli_program();
    let mut cmd = hidden_std_command(&program);
    cmd.arg("login");
    if let Some(ref srv) = server {
        cmd.arg(format!("--login-server={srv}"));
    }
    let child = cmd
        .spawn()
        .map_err(|e| format!("无法发起登录进程：{e}"))?;
    replace_auth_child(Some(child));

    for _ in 0..45 {
        tokio::time::sleep(Duration::from_millis(350)).await;
        let exited_fail = ACTIVE_AUTH_CHILD
            .lock()
            .ok()
            .and_then(|mut guard| {
                let c = guard.as_mut()?;
                match c.try_wait() {
                    Ok(Some(status)) => {
                        let _ = guard.take();
                        if status.success() { None } else { Some(status.code()) }
                    }
                    _ => None,
                }
            });

        if let Some(code) = exited_fail {
            if let Some(done) = current_auth_url_or_logged_in(server.is_some()).await {
                return done;
            }
            return Err(format!(
                "tailscale login 提前退出（状态码 {code:?}），请检查网络或控制服务器地址。"
            ));
        }

        if let Some(done) = current_auth_url_or_logged_in(server.is_some()).await {
            return done;
        }
    }

    replace_auth_child(None);
    Err("等待控制面返回登录链接超时。请检查本机能否访问 login.tailscale.com（或自建 Headscale 地址），或点击「启动服务」确保内嵌内核已就绪。".into())
}

pub async fn force_reauth(login_server: Option<String>) -> Result<String, String> {
    let server = validate_login_server(login_server.as_deref())?;
    let program = cli_program();
    let mut cmd = hidden_std_command(&program);
    cmd.args(["up", "--force-reauth"]);
    #[cfg(windows)]
    cmd.arg("--unattended=true");
    if let Some(ref srv) = server {
        cmd.arg(format!("--login-server={srv}"));
    }
    let child = cmd
        .spawn()
        .map_err(|e| format!("无法发起重新验证：{e}"))?;
    replace_auth_child(Some(child));

    for _ in 0..35 {
        tokio::time::sleep(Duration::from_millis(300)).await;
        invalidate_status_cache();
        if let Ok(s) = get_status().await {
            if !s.auth_url.is_empty() {
                return Ok(s.auth_url);
            }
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
}

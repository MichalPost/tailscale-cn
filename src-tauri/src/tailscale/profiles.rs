//! 多账号档案列表查询、切换与移除（含标识符安全校验）。

use crate::tailscale::cli::run_cli_async;
use crate::tailscale::localapi;
use crate::tailscale::status::invalidate_status_cache;
use crate::tailscale::types::{bool_field, str_field, ProfileView};
use serde_json::Value;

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

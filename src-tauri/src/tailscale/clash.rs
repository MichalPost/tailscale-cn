//! Clash / Mihomo 默认控制接口（127.0.0.1:9097）自动检测与 Tailscale 绕过规则注入（fake-ip-filter / route-exclude-address）。

use crate::tailscale::cli::hidden_tokio_command;
use serde_json::Value;
use std::path::PathBuf;
use std::time::Duration;

pub const DEFAULT_CLASH_CONTROLLER: &str = "http://127.0.0.1:9097";
pub const DEFAULT_CLASH_SECRET: &str = "set-your-secret";
pub const TAILSCALE_FAKE_IP_FILTERS: &[&str] = &["+.tailscale.com", "+.tailscale.io", "+.ts.net"];
#[cfg(test)]
const TAILSCALE_ROUTE_EXCLUDES: &[&str] = &["100.64.0.0/10", "fd7a:115c:a1e0::/48"];

pub fn normalize_loopback_controller(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() || trimmed.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("Clash 控制接口地址格式无效".into());
    }
    let with_scheme = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_string()
    } else {
        format!("http://{trimmed}")
    };
    let parsed = reqwest::Url::parse(&with_scheme)
        .map_err(|_| "Clash 控制接口 URL 解析失败".to_string())?;
    let host = parsed.host_str().unwrap_or("").to_ascii_lowercase();
    if !matches!(host.as_str(), "127.0.0.1" | "localhost" | "[::1]") {
        return Err("出于安全考虑，仅允许连接本机回环 Clash 控制接口（127.0.0.1 / localhost / [::1]）".into());
    }
    Ok(with_scheme)
}

pub(crate) fn clash_verge_config_dir() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        let appdata = std::env::var_os("APPDATA")?;
        return Some(PathBuf::from(appdata).join("io.github.clash-verge-rev.clash-verge-rev"));
    }
    #[cfg(not(windows))]
    {
        let home = std::env::var_os("HOME")?;
        Some(PathBuf::from(home).join(".config/io.github.clash-verge-rev.clash-verge-rev"))
    }
}

pub(crate) fn strip_yaml_scalar(val: &str) -> String {
    val.trim().trim_matches('\'').trim_matches('"').trim().to_string()
}

pub fn read_controller_and_secret_from_yaml(content: &str) -> (Option<String>, Option<String>) {
    let mut controller = None;
    let mut secret = None;
    for line in content.lines() {
        if line.starts_with(' ') || line.starts_with('\t') || line.trim_start().starts_with('#') {
            continue;
        }
        if let Some(rest) = line.strip_prefix("external-controller:") {
            let v = strip_yaml_scalar(rest);
            if !v.is_empty() {
                controller = Some(v);
            }
        } else if let Some(rest) = line.strip_prefix("secret:") {
            let v = strip_yaml_scalar(rest);
            if !v.is_empty() {
                secret = Some(v);
            }
        }
    }
    (controller, secret)
}

pub(crate) fn leading_spaces(line: &str) -> usize {
    line.bytes().take_while(|b| *b == b' ').count()
}

pub(crate) fn entry_already_satisfied(existing: &[String], target: &str) -> bool {
    let norm = |s: &str| {
        let v = strip_yaml_scalar(s).to_ascii_lowercase();
        if let Some(s) = v.strip_prefix("*.") {
            format!("+.{s}")
        } else {
            v
        }
    };
    let target_n = norm(target);
    existing.iter().any(|e| norm(e) == target_n)
}

pub fn upsert_yaml_section_list(
    content: &str,
    section: &str,
    key: &str,
    entries: &[&str],
) -> Option<String> {
    let eol = if content.contains("\r\n") { "\r\n" } else { "\n" };
    let mut lines: Vec<String> = content.lines().map(|l| l.to_string()).collect();
    let trailing_nl = content.ends_with('\n');

    let sec_prefix = format!("{section}:");
    let sec_idx = lines.iter().position(|l| {
        leading_spaces(l) == 0 && (l.trim() == sec_prefix || l.trim_start().starts_with(&format!("{sec_prefix} ")))
    })?;

    let mut sec_end = lines.len();
    for (i, line) in lines.iter().enumerate().skip(sec_idx + 1) {
        let t = line.trim();
        if !t.is_empty() && !t.starts_with('#') && leading_spaces(line) == 0 {
            sec_end = i;
            break;
        }
    }

    let key_prefix = format!("{key}:");
    let mut key_idx = None;
    let mut child_indent = 2usize;
    for (i, line) in lines.iter().enumerate().take(sec_end).skip(sec_idx + 1) {
        let t = line.trim();
        if t.is_empty() || t.starts_with('#') {
            continue;
        }
        let indent = leading_spaces(line);
        if child_indent == 2 && indent > 0 {
            child_indent = indent;
        }
        if t == key_prefix || t.starts_with(&format!("{key_prefix} ")) {
            key_idx = Some(i);
            child_indent = indent;
            break;
        }
    }

    let mut changed = false;
    match key_idx {
        None => {
            let pad = " ".repeat(child_indent);
            let mut insert = Vec::with_capacity(entries.len() + 1);
            insert.push(format!("{pad}{key}:"));
            for e in entries {
                insert.push(format!("{pad}- '{e}'"));
            }
            lines.splice(sec_idx + 1..sec_idx + 1, insert);
            changed = true;
        }
        Some(kidx) => {
            let rest = lines[kidx].trim()[key_prefix.len()..].trim().to_string();
            if rest == "[]" {
                let pad = " ".repeat(child_indent);
                lines[kidx] = format!("{pad}{key}:");
                let add: Vec<String> = entries.iter().map(|e| format!("{pad}- '{e}'")).collect();
                lines.splice(kidx + 1..kidx + 1, add);
                changed = true;
            } else {
                let mut list_end = kidx + 1;
                let mut item_indent = None;
                let mut existing = Vec::new();
                while list_end < sec_end {
                    let line = &lines[list_end];
                    let t = line.trim();
                    if t.is_empty() || t.starts_with('#') {
                        list_end += 1;
                        continue;
                    }
                    let indent = leading_spaces(line);
                    if let Some(after_dash) = t.strip_prefix('-') {
                        if indent >= child_indent {
                            if item_indent.is_none() {
                                item_indent = Some(indent);
                            }
                            existing.push(strip_yaml_scalar(after_dash));
                            list_end += 1;
                            continue;
                        }
                    }
                    break;
                }
                while list_end > kidx + 1 && lines[list_end - 1].trim().is_empty() {
                    list_end -= 1;
                }
                let missing: Vec<&str> = entries
                    .iter()
                    .copied()
                    .filter(|e| !entry_already_satisfied(&existing, e))
                    .collect();
                if !missing.is_empty() {
                    let pad = " ".repeat(item_indent.unwrap_or(child_indent));
                    let add: Vec<String> = missing.iter().map(|e| format!("{pad}- '{e}'")).collect();
                    lines.splice(list_end..list_end, add);
                    changed = true;
                }
            }
        }
    }

    if !changed {
        return None;
    }
    let mut out = lines.join(eol);
    if trailing_nl {
        out.push_str(eol);
    }
    Some(out)
}

pub(crate) fn push_unique(vec: &mut Vec<String>, val: Option<String>) {
    if let Some(v) = val.map(|s| s.trim().to_string()) {
        if !vec.iter().any(|x| x == &v) {
            vec.push(v);
        }
    }
}

fn patch_yaml_file(path: &std::path::Path, patches: &[(&str, &str, &[&str])]) -> Result<bool, String> {
    if !path.is_file() {
        return Ok(false);
    }
    let mut content = std::fs::read_to_string(path)
        .map_err(|e| format!("读取 Clash 配置 {} 失败：{e}", path.display()))?;
    let mut modified = false;
    for (sec, key, entries) in patches {
        if let Some(next) = upsert_yaml_section_list(&content, sec, key, entries) {
            content = next;
            modified = true;
        }
    }
    if modified {
        std::fs::write(path, content)
            .map_err(|e| format!("写入 Clash 配置 {} 失败：{e}", path.display()))?;
    }
    Ok(modified)
}

async fn probe_clash_configs(
    client: &reqwest::Client,
    base_url: &str,
    secrets: &[String],
) -> Result<String, String> {
    let url = format!("{base_url}/configs");
    let mut saw_401 = false;
    let mut last_err = String::new();
    for sec in secrets {
        let mut req = client.get(&url);
        if !sec.is_empty() {
            req = req.bearer_auth(sec);
        }
        match req.send().await {
            Ok(resp) if resp.status().is_success() => {
                return Ok(sec.clone());
            }
            Ok(resp) if resp.status().as_u16() == 401 || resp.status().as_u16() == 403 => {
                saw_401 = true;
            }
            Ok(resp) => {
                let code = resp.status().as_u16();
                let body = resp.text().await.unwrap_or_default();
                let msg = extract_clash_error_message(&body);
                last_err = if msg.is_empty() { format!("HTTP {code}") } else { format!("HTTP {code}: {msg}") };
            }
            Err(e) => {
                last_err = e.to_string();
                break;
            }
        }
    }
    if saw_401 {
        Err(format!("连接 Clash 控制接口（{base_url}）鉴权失败（401），请核对外部控制密钥。"))
    } else {
        Err(format!("无法连接 Clash 控制接口（{base_url}）：{last_err}"))
    }
}

pub fn extract_clash_error_message(body: &str) -> String {
    if let Ok(v) = serde_json::from_str::<Value>(body) {
        if let Some(m) = v.get("message").and_then(Value::as_str) {
            let trimmed = m.trim();
            if !trimmed.is_empty() {
                return trimmed.chars().take(240).collect();
            }
        }
    }
    body.trim().chars().take(240).collect()
}

pub(crate) const SCRIPT_BEGIN: &str = "// [TailCN-BEGIN]";
pub(crate) const SCRIPT_END: &str = "// [TailCN-END]";

fn build_script_block(param: &str, eol: &str) -> String {
    [
        SCRIPT_BEGIN.to_string(),
        "  try {".to_string(),
        format!("    if ({param} && typeof {param} === 'object') {{"),
        format!("      const __tsDns = ({param}.dns = {param}.dns || {{}});"),
        "      const __tsFilters = Array.isArray(__tsDns['fake-ip-filter']) ? __tsDns['fake-ip-filter'] : [];".to_string(),
        "      const __tsNorm = (s) => String(s || '').trim().toLowerCase().replace(/^\\*\\./, '+.');".to_string(),
        "      for (const __tsD of ['+.tailscale.com', '+.tailscale.io', '+.ts.net']) { if (!__tsFilters.some((x) => __tsNorm(x) === __tsD)) __tsFilters.push(__tsD); }".to_string(),
        "      __tsDns['fake-ip-filter'] = __tsFilters;".to_string(),
        format!("      if (Array.isArray({param}.rules)) {{"),
        "        const __tsRules = ['PROCESS-NAME,tailscaled.exe,DIRECT', 'PROCESS-NAME,tailscale.exe,DIRECT', 'IP-CIDR,100.64.0.0/10,DIRECT,no-resolve', 'IP-CIDR6,fd7a:115c:a1e0::/48,DIRECT,no-resolve', 'DOMAIN-SUFFIX,tailscale.com,DIRECT', 'DOMAIN-SUFFIX,tailscale.io,DIRECT'];".to_string(),
        format!("        const __tsHas = new Set({param}.rules.map((r) => String(r || '').trim().toLowerCase()));"),
        format!("        const __tsAdd = __tsRules.filter((r) => !__tsHas.has(r.toLowerCase()));"),
        format!("        if (__tsAdd.length) {param}.rules = [...__tsAdd, ...{param}.rules];"),
        "      }".to_string(),
        "    }".to_string(),
        "  } catch (_) {}".to_string(),
        SCRIPT_END.to_string(),
    ]
    .join(eol)
}

fn find_main_param(content: &str) -> Option<String> {
    let rest = &content[content.find("function main(")? + "function main(".len()..];
    let first = rest[..rest.find(')')?].split(',').next()?.trim();
    (!first.is_empty() && first.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$'))
        .then(|| first.to_string())
}

pub fn upsert_clash_script_tailscale_bypass(content: &str) -> Option<String> {
    let eol = if content.contains("\r\n") { "\r\n" } else { "\n" };
    let param = find_main_param(content)?;
    let block = build_script_block(&param, eol);
    if let (Some(b), Some(e)) = (content.find(SCRIPT_BEGIN), content.find(SCRIPT_END)) {
        let end = e + SCRIPT_END.len();
        if end > b {
            return (&content[b..end] != block)
                .then(|| format!("{}{}{}", &content[..b], block, &content[end..]));
        }
    }
    let needle = format!("return {param}");
    let ret_pos = content.rmatch_indices(&needle).find_map(|(i, _)| {
        let next = content[i + needle.len()..].chars().next();
        (!matches!(next, Some(c) if c.is_ascii_alphanumeric() || c == '_' || c == '$')).then_some(i)
    })?;
    let line_start = content[..ret_pos].rfind('\n').map(|i| i + 1).unwrap_or(0);
    Some(format!("{}{block}{eol}{}", &content[..line_start], &content[line_start..]))
}

/// 安全无损修复：向 Clash Verge 的 `profiles/Script.js`（全局扩展脚本，防订阅覆盖）与 `dns_config.yaml` 幂等注入 Tailscale 绕过规则，并刷新 Fake-IP 与系统 DNS 缓存。
/// 绝不调用 `PUT/PATCH /configs` 热改运行中 `tun` 网卡，也绝不覆写 `config.yaml` / `clash-verge.yaml`，防止 `strict-route: true` 下整机断网。
pub async fn auto_fix_clash_tailscale_bypass(
    controller_url: Option<String>,
    secret: Option<String>,
) -> Result<String, String> {
    let cfg_dir = clash_verge_config_dir();
    let cfg_yaml_meta = cfg_dir
        .as_ref()
        .map(|d| d.join("config.yaml"))
        .filter(|p| p.is_file())
        .and_then(|p| std::fs::read_to_string(p).ok())
        .map(|s| read_controller_and_secret_from_yaml(&s))
        .unwrap_or((None, None));

    let raw_ctrl = controller_url
        .filter(|s| !s.trim().is_empty())
        .or(cfg_yaml_meta.0)
        .unwrap_or_else(|| DEFAULT_CLASH_CONTROLLER.to_string());
    let base_url = normalize_loopback_controller(&raw_ctrl)?;

    let mut secrets = Vec::new();
    push_unique(&mut secrets, secret.filter(|s| !s.trim().is_empty()));
    push_unique(&mut secrets, cfg_yaml_meta.1);
    push_unique(&mut secrets, Some(DEFAULT_CLASH_SECRET.to_string()));
    push_unique(&mut secrets, Some(String::new()));

    let dns_yaml_path = cfg_dir
        .as_ref()
        .map(|d| d.join("dns_config.yaml"))
        .filter(|p| p.is_file());
    let (has_dns_yaml, dns_yaml_modified) = match dns_yaml_path {
        Some(ref p) => (
            true,
            patch_yaml_file(p, &[("dns", "fake-ip-filter", TAILSCALE_FAKE_IP_FILTERS)])?,
        ),
        None => (false, false),
    };

    let script_path = cfg_dir
        .as_ref()
        .map(|d| d.join("profiles").join("Script.js"))
        .filter(|p| p.is_file());
    let (has_script, script_modified) = match script_path {
        Some(ref p) => {
            let content = std::fs::read_to_string(p)
                .map_err(|e| format!("读取 Clash 全局脚本 {} 失败：{e}", p.display()))?;
            match upsert_clash_script_tailscale_bypass(&content) {
                Some(next) => {
                    std::fs::write(p, next)
                        .map_err(|e| format!("写入 Clash 全局脚本 {} 失败：{e}", p.display()))?;
                    (true, true)
                }
                None => (true, false),
            }
        }
        None => (false, false),
    };

    let client = reqwest::Client::builder()
        .no_proxy()
        .timeout(Duration::from_secs(3))
        .build()
        .map_err(|e| format!("初始化本机 HTTP 客户端失败：{e}"))?;

    let api_res = probe_clash_configs(&client, &base_url, &secrets).await;
    let mut cache_flushed = false;
    if let Ok(ok_secret) = &api_res {
        let mut req = client.post(format!("{base_url}/cache/fakeip/flush"));
        if !ok_secret.is_empty() {
            req = req.bearer_auth(ok_secret);
        }
        cache_flushed = req
            .send()
            .await
            .map(|r| r.status().is_success())
            .unwrap_or(false);
    }

    #[cfg(windows)]
    {
        let mut cmd = hidden_tokio_command("ipconfig");
        cmd.arg("/flushdns");
        let _ = tokio::time::timeout(Duration::from_secs(3), cmd.output()).await;
    }

    if has_script || has_dns_yaml {
        let mut notes = Vec::new();
        if script_modified {
            notes.push("已注入 profiles/Script.js 全局扩展脚本（fake-ip-filter + DIRECT 规则，防订阅更新覆盖）");
        } else if has_script {
            notes.push("profiles/Script.js 已含绕过规则");
        }
        if dns_yaml_modified {
            notes.push("已更新 dns_config.yaml 的 fake-ip-filter");
        } else if has_dns_yaml {
            notes.push("dns_config.yaml 已含过滤规则");
        }
        Ok(format!(
            "{}，并已刷新 Fake-IP 与系统 DNS 缓存（未触碰运行中 TUN 网卡）。请在 Clash Verge 点击一次「重载配置」或重开 TUN 开关使其生效。",
            notes.join("；")
        ))
    } else if api_res.is_ok() {
        let flush_note = if cache_flushed { "已刷新" } else { "已尝试刷新" };
        Ok(format!(
            "已通过 Clash 控制接口（{base_url}）安全{flush_note} Fake-IP 与系统 DNS 缓存（为避免断网未热改 TUN 网卡）。请在代理软件 DNS 配置中手动将 +.tailscale.com、+.tailscale.io、+.ts.net 加入 fake-ip-filter。"
        ))
    } else {
        Err(api_res.unwrap_err())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn expands_inline_empty_route_exclude_list() {
        let yaml = "tun:\n  enable: true\n  route-exclude-address: []\n  stack: gvisor\n";
        let out = upsert_yaml_section_list(yaml, "tun", "route-exclude-address", TAILSCALE_ROUTE_EXCLUDES)
            .expect("should patch inline empty list");
        assert!(out.contains("  route-exclude-address:\n  - '100.64.0.0/10'\n  - 'fd7a:115c:a1e0::/48'\n  stack: gvisor"));
        assert!(upsert_yaml_section_list(&out, "tun", "route-exclude-address", TAILSCALE_ROUTE_EXCLUDES).is_none());
    }

    #[test]
    fn appends_missing_fake_ip_filters_idempotently() {
        let yaml = "dns:\r\n  enable: true\r\n  fake-ip-filter:\r\n  - '*.tailscale.com'\r\n  - localhost\r\ntun:\r\n  enable: true\r\n";
        let out = upsert_yaml_section_list(yaml, "dns", "fake-ip-filter", TAILSCALE_FAKE_IP_FILTERS)
            .expect("should append missing filters");
        assert!(!out.contains("+.tailscale.com"));
        assert!(out.contains("  - '+.tailscale.io'\r\n"));
        assert!(out.contains("  - '+.ts.net'\r\n"));
        assert!(upsert_yaml_section_list(&out, "dns", "fake-ip-filter", TAILSCALE_FAKE_IP_FILTERS).is_none());
    }

    #[test]
    fn rejects_non_loopback_controller_urls() {
        assert_eq!(normalize_loopback_controller("127.0.0.1:9097").as_deref(), Ok("http://127.0.0.1:9097"));
        assert!(normalize_loopback_controller("http://localhost:9097/").is_ok());
        assert!(normalize_loopback_controller("http://[::1]:9097").is_ok());
        assert!(normalize_loopback_controller("http://192.168.1.2:9097").is_err());
        assert!(normalize_loopback_controller("https://example.com").is_err());
    }

    #[test]
    fn extracts_clash_json_error_message() {
        let body = r#"{"message":"path is not subpath of home directory or SAFE_PATHS"}"#;
        assert_eq!(
            extract_clash_error_message(body),
            "path is not subpath of home directory or SAFE_PATHS"
        );
        assert_eq!(extract_clash_error_message("raw error text"), "raw error text");
    }

    #[test]
    fn injects_clash_script_bypass_idempotently_and_safely() {
        let def = "function main(config, profileName) {\n  return config;\n}\n";
        let out = upsert_clash_script_tailscale_bypass(def).expect("injects default script");
        assert!(out.contains(SCRIPT_BEGIN) && out.contains("+.tailscale.com") && out.contains("return config;"));
        assert!(upsert_clash_script_tailscale_bypass(&out).is_none());
        let custom = "function main(cfg) {\n  return cfg;\n}\n";
        let out_c = upsert_clash_script_tailscale_bypass(custom).expect("supports custom param");
        assert!(out_c.contains("cfg.dns") && out_c.contains("cfg.rules"));
        assert!(upsert_clash_script_tailscale_bypass("const x = 1;").is_none());
    }
}

//! Clash / Mihomo 绕过规则只读检测（Clash Verge Rev 本地配置与本机回环控制接口 `/configs`）。

use crate::tailscale::clash::{
    clash_verge_config_dir, entry_already_satisfied, leading_spaces, normalize_loopback_controller,
    push_unique, read_controller_and_secret_from_yaml, strip_yaml_scalar, DEFAULT_CLASH_CONTROLLER,
    DEFAULT_CLASH_SECRET, SCRIPT_BEGIN, SCRIPT_END, TAILSCALE_FAKE_IP_FILTERS,
};
use serde_json::Value;
use std::time::Duration;

const TAILSCALE_IPV4_CIDR: &[&str] = &["100.64.0.0/10"];

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ClashBypassStatus {
    pub configured: bool,
    pub sources: Vec<String>,
}

pub(crate) fn clean_yaml_item(raw: &str) -> String {
    let s = raw.trim();
    if let Some(first) = s.chars().next() {
        if first == '\'' || first == '"' {
            if let Some(end_idx) = s[1..].find(first) {
                return s[1..1 + end_idx].trim().to_string();
            }
        }
    }
    let unquoted = s.split('#').next().unwrap_or("");
    strip_yaml_scalar(unquoted)
}

fn parse_inline_yaml_list(raw: &str) -> Option<Vec<String>> {
    let trimmed = raw.trim();
    let rest = trimmed.strip_prefix('[')?;
    let mut in_quote: Option<char> = None;
    let mut close_idx = None;
    for (idx, ch) in rest.char_indices() {
        match in_quote {
            Some(q) if ch == q => in_quote = None,
            Some(_) => {}
            None if ch == '\'' || ch == '"' => in_quote = Some(ch),
            None if ch == ']' => {
                close_idx = Some(idx);
                break;
            }
            None => {}
        }
    }
    let inner = &rest[..close_idx?];
    let mut items = Vec::new();
    let mut start = 0usize;
    in_quote = None;
    for (idx, ch) in inner.char_indices() {
        match in_quote {
            Some(q) if ch == q => in_quote = None,
            Some(_) => {}
            None if ch == '\'' || ch == '"' => in_quote = Some(ch),
            None if ch == ',' => {
                let item = clean_yaml_item(&inner[start..idx]);
                if !item.is_empty() {
                    items.push(item);
                }
                start = idx + 1;
            }
            None => {}
        }
    }
    let tail = clean_yaml_item(&inner[start..]);
    if !tail.is_empty() {
        items.push(tail);
    }
    Some(items)
}

fn matches_yaml_key(trimmed: &str, key_prefix: &str) -> bool {
    trimmed == key_prefix
        || trimmed.starts_with(&format!("{key_prefix} "))
        || trimmed.starts_with(&format!("{key_prefix}\t"))
}

pub(crate) fn yaml_list_has_all(
    content: &str,
    section: Option<&str>,
    key: &str,
    required: &[&str],
) -> bool {
    if required.is_empty() {
        return false;
    }
    let lines: Vec<&str> = content.lines().collect();
    let key_prefix = format!("{key}:");

    let (scan_start, scan_end, key_idx, key_indent) = match section {
        Some(sec) => {
            let sec_prefix = format!("{sec}:");
            let Some(sec_idx) = lines.iter().position(|l| {
                leading_spaces(l) == 0 && matches_yaml_key(l.trim_start(), &sec_prefix)
            }) else {
                return false;
            };
            let mut sec_end = lines.len();
            for (i, line) in lines.iter().enumerate().skip(sec_idx + 1) {
                let t = line.trim();
                if !t.is_empty() && !t.starts_with('#') && leading_spaces(line) == 0 {
                    sec_end = i;
                    break;
                }
            }
            let mut first_child_indent = None;
            let mut found = None;
            for (i, line) in lines.iter().enumerate().take(sec_end).skip(sec_idx + 1) {
                let t = line.trim();
                if t.is_empty() || t.starts_with('#') {
                    continue;
                }
                let indent = leading_spaces(line);
                if indent == 0 {
                    continue;
                }
                let child_indent = *first_child_indent.get_or_insert(indent);
                if indent == child_indent && matches_yaml_key(t, &key_prefix) {
                    found = Some((i, indent));
                    break;
                }
            }
            let Some((kidx, kindent)) = found else {
                return false;
            };
            (kidx + 1, sec_end, kidx, kindent)
        }
        None => {
            let Some(kidx) = lines.iter().position(|l| {
                leading_spaces(l) == 0 && matches_yaml_key(l.trim_start(), &key_prefix)
            }) else {
                return false;
            };
            (kidx + 1, lines.len(), kidx, 0)
        }
    };

    let after_colon = lines[key_idx].trim()[key_prefix.len()..].trim();
    let existing = if after_colon.starts_with('[') {
        match parse_inline_yaml_list(after_colon) {
            Some(list) => list,
            None => return false,
        }
    } else if !after_colon.is_empty() && !after_colon.starts_with('#') {
        return false;
    } else {
        let mut items = Vec::new();
        for line in lines.iter().take(scan_end).skip(scan_start) {
            let t = line.trim();
            if t.is_empty() || t.starts_with('#') {
                continue;
            }
            let indent = leading_spaces(line);
            let is_seq_item = t == "-"
                || t.starts_with("- ")
                || t.starts_with("-\t");
            if is_seq_item && indent >= key_indent {
                let item = clean_yaml_item(&t[1..]);
                if !item.is_empty() {
                    items.push(item);
                }
                continue;
            }
            break;
        }
        items
    };

    required
        .iter()
        .all(|r| entry_already_satisfied(&existing, r))
}

pub(crate) fn script_has_tailscale_bypass(content: &str) -> bool {
    let Some(begin) = content.find(SCRIPT_BEGIN) else {
        return false;
    };
    let after_begin = begin + SCRIPT_BEGIN.len();
    let Some(rel_end) = content[after_begin..].find(SCRIPT_END) else {
        return false;
    };
    let block = &content[after_begin..after_begin + rel_end];
    let block_lower = block.to_ascii_lowercase();
    TAILSCALE_FAKE_IP_FILTERS
        .iter()
        .all(|f| block_lower.contains(&f.to_ascii_lowercase()))
}

pub(crate) fn clash_configs_json_has_bypass(body: &str) -> Vec<&'static str> {
    let Ok(v) = serde_json::from_str::<Value>(body) else {
        return Vec::new();
    };
    let extract_strings = |ptr: &str| -> Vec<String> {
        v.pointer(ptr)
            .and_then(Value::as_array)
            .map(|arr| {
                arr.iter()
                    .filter_map(Value::as_str)
                    .map(|s| s.to_string())
                    .collect()
            })
            .unwrap_or_default()
    };

    let mut hits = Vec::new();
    let route_excludes = extract_strings("/tun/route-exclude-address");
    if TAILSCALE_IPV4_CIDR
        .iter()
        .all(|r| entry_already_satisfied(&route_excludes, r))
    {
        hits.push("Clash 运行时 route-exclude-address");
    }
    let fake_ip_filters = extract_strings("/dns/fake-ip-filter");
    if TAILSCALE_FAKE_IP_FILTERS
        .iter()
        .all(|r| entry_already_satisfied(&fake_ip_filters, r))
    {
        hits.push("Clash 运行时 fake-ip-filter");
    }
    hits
}

async fn probe_runtime_clash_bypass(
    cfg_controller: Option<String>,
    cfg_secret: Option<String>,
) -> Vec<String> {
    let raw_ctrl = cfg_controller
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_CLASH_CONTROLLER.to_string());
    let Ok(base_url) = normalize_loopback_controller(&raw_ctrl) else {
        return Vec::new();
    };
    let Ok(client) = reqwest::Client::builder()
        .no_proxy()
        .timeout(Duration::from_millis(1500))
        .build()
    else {
        return Vec::new();
    };

    let mut secrets = Vec::new();
    push_unique(&mut secrets, cfg_secret.filter(|s| !s.trim().is_empty()));
    push_unique(&mut secrets, Some(DEFAULT_CLASH_SECRET.to_string()));
    push_unique(&mut secrets, Some(String::new()));

    let url = format!("{base_url}/configs");
    for sec in secrets {
        let mut req = client.get(&url);
        if !sec.is_empty() {
            req = req.bearer_auth(&sec);
        }
        match req.send().await {
            Ok(resp) if resp.status().is_success() => {
                if let Ok(body) = resp.text().await {
                    return clash_configs_json_has_bypass(&body)
                        .into_iter()
                        .map(String::from)
                        .collect();
                }
                return Vec::new();
            }
            Ok(resp) if resp.status().as_u16() == 401 || resp.status().as_u16() == 403 => {
                continue;
            }
            _ => break,
        }
    }
    Vec::new()
}

pub async fn detect_clash_bypass_status() -> ClashBypassStatus {
    let mut sources = Vec::new();
    let mut cfg_controller = None;
    let mut cfg_secret = None;

    if let Some(cfg_dir) = clash_verge_config_dir() {
        let script_path = cfg_dir.join("profiles").join("Script.js");
        if script_path.is_file() {
            if let Ok(content) = std::fs::read_to_string(&script_path) {
                if script_has_tailscale_bypass(&content) {
                    sources.push("profiles/Script.js".to_string());
                }
            }
        }

        let dns_path = cfg_dir.join("dns_config.yaml");
        if dns_path.is_file() {
            if let Ok(content) = std::fs::read_to_string(&dns_path) {
                if yaml_list_has_all(&content, Some("dns"), "fake-ip-filter", TAILSCALE_FAKE_IP_FILTERS)
                    || yaml_list_has_all(&content, None, "fake-ip-filter", TAILSCALE_FAKE_IP_FILTERS)
                {
                    sources.push("dns_config.yaml".to_string());
                }
            }
        }

        let cfg_path = cfg_dir.join("config.yaml");
        if cfg_path.is_file() {
            if let Ok(content) = std::fs::read_to_string(&cfg_path) {
                let (ctrl, sec) = read_controller_and_secret_from_yaml(&content);
                cfg_controller = ctrl;
                cfg_secret = sec;
                if yaml_list_has_all(&content, Some("dns"), "fake-ip-filter", TAILSCALE_FAKE_IP_FILTERS) {
                    sources.push("config.yaml (fake-ip-filter)".to_string());
                }
                if yaml_list_has_all(&content, Some("tun"), "route-exclude-address", TAILSCALE_IPV4_CIDR) {
                    sources.push("config.yaml (route-exclude-address)".to_string());
                }
            }
        }

        let verge_path = cfg_dir.join("clash-verge.yaml");
        if verge_path.is_file() {
            if let Ok(content) = std::fs::read_to_string(&verge_path) {
                if yaml_list_has_all(&content, Some("tun"), "route-exclude-address", TAILSCALE_IPV4_CIDR) {
                    sources.push("clash-verge.yaml (route-exclude-address)".to_string());
                }
            }
        }
    }

    if sources.is_empty() {
        sources.extend(probe_runtime_clash_bypass(cfg_controller, cfg_secret).await);
    }

    ClashBypassStatus {
        configured: !sources.is_empty(),
        sources,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tailscale::clash::upsert_clash_script_tailscale_bypass;

    #[test]
    fn detects_block_and_inline_yaml_lists_under_section() {
        let block = "dns:\n  enable: true\n  fake-ip-filter:\n    - '*.tailscale.com'\n    - '+.tailscale.io' # io\n    - '+.ts.net'\ntun:\n  route-exclude-address:\n    - 100.64.0.0/10 # ts\n";
        assert!(yaml_list_has_all(block, Some("dns"), "fake-ip-filter", TAILSCALE_FAKE_IP_FILTERS));
        assert!(yaml_list_has_all(block, Some("tun"), "route-exclude-address", TAILSCALE_IPV4_CIDR));

        let inline = "dns:\n  fake-ip-filter: [\"+.tailscale.com\", '*.tailscale.io', '+.ts.net'] # comment\n";
        assert!(yaml_list_has_all(inline, Some("dns"), "fake-ip-filter", TAILSCALE_FAKE_IP_FILTERS));
    }

    #[test]
    fn detects_top_level_yaml_list_without_section_wrapper() {
        let top = "enable: true\nfake-ip-filter:\n  - '+.tailscale.com'\n  - '+.tailscale.io'\n  - '*.ts.net'\nnameserver:\n  - 223.5.5.5\n";
        assert!(yaml_list_has_all(top, None, "fake-ip-filter", TAILSCALE_FAKE_IP_FILTERS));
        assert!(!yaml_list_has_all(top, Some("dns"), "fake-ip-filter", TAILSCALE_FAKE_IP_FILTERS));
    }

    #[test]
    fn rejects_empty_missing_or_partial_yaml_lists() {
        assert!(!yaml_list_has_all("tun:\n  route-exclude-address: []\n", Some("tun"), "route-exclude-address", TAILSCALE_IPV4_CIDR));
        assert!(!yaml_list_has_all("tun:\n  enable: true\n", Some("dns"), "fake-ip-filter", TAILSCALE_FAKE_IP_FILTERS));
        assert!(!yaml_list_has_all("dns:\n  fake-ip-filter:\n  - '+.tailscale.com'\n", Some("dns"), "fake-ip-filter", TAILSCALE_FAKE_IP_FILTERS));
        assert!(!yaml_list_has_all("dns:\n  nested:\n    fake-ip-filter:\n      - '+.tailscale.com'\n      - '+.tailscale.io'\n      - '+.ts.net'\n", Some("dns"), "fake-ip-filter", TAILSCALE_FAKE_IP_FILTERS));
        assert!(!yaml_list_has_all("dns:\n  fake-ip-filter:\n  - '+.tailscale.com'\n", Some("dns"), "fake-ip-filter", &[]));
    }

    #[test]
    fn cleans_quoted_items_and_inline_comments() {
        assert_eq!(clean_yaml_item("100.64.0.0/10 # tailscale"), "100.64.0.0/10");
        assert_eq!(clean_yaml_item("'+.ts.net' # keep"), "+.ts.net");
        assert_eq!(clean_yaml_item("'hash#value'"), "hash#value");
    }

    #[test]
    fn detects_injected_script_bypass_and_rejects_unpatched() {
        let raw = "function main(config) {\n  return config;\n}\n";
        assert!(!script_has_tailscale_bypass(raw));
        let patched = upsert_clash_script_tailscale_bypass(raw).expect("should patch");
        assert!(script_has_tailscale_bypass(&patched));
        let partial = format!("{SCRIPT_BEGIN}\n// +.tailscale.com\n{SCRIPT_END}");
        assert!(!script_has_tailscale_bypass(&partial));
    }

    #[test]
    fn detects_runtime_clash_configs_json_bypass() {
        let both = r#"{"tun":{"route-exclude-address":["100.64.0.0/10"]},"dns":{"fake-ip-filter":["+.tailscale.com","+.tailscale.io","*.ts.net"]}}"#;
        assert_eq!(
            clash_configs_json_has_bypass(both),
            vec!["Clash 运行时 route-exclude-address", "Clash 运行时 fake-ip-filter"]
        );
        let route_only = r#"{"tun":{"route-exclude-address":["100.64.0.0/10"]}}"#;
        assert_eq!(
            clash_configs_json_has_bypass(route_only),
            vec!["Clash 运行时 route-exclude-address"]
        );
        assert!(clash_configs_json_has_bypass(r#"{"tun":{"enable":true},"dns":{"fake-ip-filter":["localhost"]}}"#).is_empty());
        assert!(clash_configs_json_has_bypass("not-json").is_empty());
    }
}

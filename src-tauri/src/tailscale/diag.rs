//! 网络诊断、连通性探测（支持 µs/ms/s 结构化 Ping）、出口建议与交互式 Tailnet Lock 密钥治理。

use crate::tailscale::cli::{run_cli_async, run_cli_timeout, SLOW_CLI_TIMEOUT};
use crate::tailscale::status::get_status;
use crate::tailscale::types::{LockGuide, PingResultView};
use std::time::Duration;

pub fn parse_ping_output(target: &str, raw: &str) -> PingResultView {
    let line = raw
        .lines()
        .find(|l| l.contains("pong from"))
        .unwrap_or_else(|| raw.lines().next().unwrap_or(""));

    let latency_ms = line.rsplit(" in ").next().and_then(|tail| {
        let s = tail.trim();
        if let Some(num) = s.strip_suffix("ms") {
            num.trim().parse::<f64>().ok()
        } else if let Some(num) = s.strip_suffix("µs").or_else(|| s.strip_suffix("us")) {
            num.trim().parse::<f64>().ok().map(|us| us / 1000.0)
        } else if let Some(num) = s.strip_suffix('s') {
            num.trim().parse::<f64>().ok().map(|sec| sec * 1000.0)
        } else {
            None
        }
    });

    let via_part = line
        .split(" via ")
        .nth(1)
        .and_then(|v| v.split(" in ").next())
        .unwrap_or("")
        .trim();

    let is_derp = via_part.starts_with("DERP(") || via_part.to_ascii_lowercase().contains("derp");
    let relay = if let Some(inner) = via_part.strip_prefix("DERP(") {
        inner.trim_end_matches(')').to_string()
    } else {
        String::new()
    };
    let endpoint = if !is_derp {
        via_part.to_string()
    } else {
        String::new()
    };

    PingResultView {
        target: target.to_string(),
        latency_ms,
        direct: !via_part.is_empty() && !is_derp,
        endpoint,
        relay,
        raw: raw.trim().to_string(),
    }
}

pub async fn ping_peer(target: &str) -> Result<String, String> {
    let clean = target.trim();
    if clean.is_empty() || clean.starts_with('-') {
        return Err("无效的探测目标".into());
    }
    run_cli_timeout(
        &["ping", "-c", "1", "--timeout", "3s", clean],
        Duration::from_secs(5),
    )
    .await
}

pub async fn ping_peer_detailed(target: &str) -> Result<PingResultView, String> {
    let raw = ping_peer(target).await?;
    Ok(parse_ping_output(target.trim(), &raw))
}

pub async fn netcheck() -> Result<String, String> {
    run_cli_timeout(&["netcheck"], SLOW_CLI_TIMEOUT).await
}

pub async fn exit_node_suggest() -> Result<String, String> {
    run_cli_async(&["exit-node", "suggest"]).await
}

pub async fn exit_node_list() -> Result<String, String> {
    match run_cli_async(&["exit-node", "list"]).await {
        Ok(out) => Ok(out),
        Err(_) => {
            let s = get_status().await?;
            let lines: Vec<String> = s
                .peers
                .iter()
                .filter(|p| p.exit_node_option)
                .map(|p| {
                    format!(
                        "{:<8} {:<24} {}",
                        if p.online { "在线" } else { "离线" },
                        p.hostname,
                        p.ips.first().cloned().unwrap_or_default()
                    )
                })
                .collect();
            if lines.is_empty() {
                Ok("组网内暂无已宣告的出口节点".into())
            } else {
                Ok(lines.join("\n"))
            }
        }
    }
}

pub async fn lock_status() -> Result<String, String> {
    run_cli_async(&["lock", "status"]).await
}

fn extract_prefixed_tokens(raw: &str, prefix: &str) -> Vec<String> {
    let mut found = Vec::new();
    for word in raw.split_whitespace() {
        let clean = word.trim_matches(|c: char| matches!(c, ',' | ';' | '(' | ')' | '[' | ']' | '"'));
        if clean.starts_with(prefix) && !found.iter().any(|x| x == clean) {
            found.push(clean.to_string());
        }
    }
    found
}

pub async fn lock_guide() -> LockGuide {
    let (raw_status, enabled_guess) = match lock_status().await {
        Ok(raw) => {
            let lower = raw.to_ascii_lowercase();
            let enabled = (lower.contains("enabled")
                || lower.contains("locked")
                || raw.contains("Signing"))
                && !lower.contains("not enabled")
                && !lower.contains("disabled");
            (raw, enabled)
        }
        Err(e) => (format!("读取 Tailnet Lock 状态失败：{e}"), false),
    };

    let tlpub_keys = extract_prefixed_tokens(&raw_status, "tlpub:");
    let node_keys = extract_prefixed_tokens(&raw_status, "nodekey:");
    let node_key = tlpub_keys.first().cloned().unwrap_or_default();

    LockGuide {
        raw_status,
        enabled_guess,
        node_key,
        signing_keys: tlpub_keys,
        filtered_peers: node_keys,
        tips: vec![
            "Tailnet Lock 通过受信任的签名节点（tlpub:...）对新接入设备（nodekey:...）进行端到端加密背书，彻底免疫控制面劫持。".into(),
            "日常运维：组网内请至少保留 2 台在线受信任签名节点，避免单台设备损坏导致无法签发新节点。".into(),
            "下方工作台支持直接对等待放行的 nodekey 执行签名放行，或增删 tlpub 信任公钥。".into(),
        ],
    }
}

fn validate_lock_token(raw: &str, expected_prefix: &str, label: &str) -> Result<String, String> {
    let clean = raw.trim();
    if clean.is_empty()
        || clean.starts_with('-')
        || clean.contains(char::is_whitespace)
        || clean.contains('\0')
    {
        return Err(format!("{label}格式不合法"));
    }
    if !expected_prefix.is_empty() && !clean.starts_with(expected_prefix) {
        return Err(format!("{label}必须以 `{expected_prefix}` 开头"));
    }
    Ok(clean.to_string())
}

pub async fn lock_action(action: String, key_arg: String) -> Result<String, String> {
    match action.trim() {
        "sign" => {
            let nk = validate_lock_token(&key_arg, "nodekey:", "待签名节点公钥")?;
            run_cli_timeout(&["lock", "sign", &nk], SLOW_CLI_TIMEOUT).await
        }
        "add" => {
            let tk = validate_lock_token(&key_arg, "tlpub:", "受信任签名公钥")?;
            run_cli_timeout(&["lock", "add", &tk], SLOW_CLI_TIMEOUT).await
        }
        "remove" => {
            let tk = validate_lock_token(&key_arg, "tlpub:", "待移除签名公钥")?;
            run_cli_timeout(&["lock", "remove", &tk], SLOW_CLI_TIMEOUT).await
        }
        "init" => {
            let keys: Result<Vec<String>, String> = key_arg
                .split(',')
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(|k| validate_lock_token(k, "tlpub:", "初始信任签名公钥"))
                .collect();
            let valid_keys = keys?;
            if valid_keys.is_empty() {
                return Err("初始化 Tailnet Lock 至少需要填写 1 个以 tlpub: 开头的签名公钥".into());
            }
            let mut argv = vec!["lock", "init", "--confirm"];
            for k in &valid_keys {
                argv.push(k.as_str());
            }
            run_cli_timeout(&argv, SLOW_CLI_TIMEOUT).await
        }
        "local-disable" => run_cli_timeout(&["lock", "local-disable"], SLOW_CLI_TIMEOUT).await,
        other => Err(format!("不支持的 Tailnet Lock 操作：{other}")),
    }
}

pub async fn ip_addrs() -> Result<String, String> {
    let (v4, v6) = tokio::join!(run_cli_async(&["ip", "-4"]), run_cli_async(&["ip", "-6"]));
    if v4.is_err() && v6.is_err() {
        return Err(v4.err().unwrap_or_else(|| "无法读取本机组网 IP".into()));
    }
    Ok(format!(
        "IPv4: {}\nIPv6: {}",
        v4.unwrap_or_else(|_| "未分配".into()).trim(),
        v6.unwrap_or_else(|_| "未分配".into()).trim()
    ))
}

pub async fn whois(target: String) -> Result<String, String> {
    let t = target.trim();
    if t.is_empty() || t.starts_with('-') {
        return Err("请填写设备名或组网 IP".into());
    }
    run_cli_async(&["whois", t]).await
}

pub async fn dns_query(name: String) -> Result<String, String> {
    let n = name.trim();
    if n.is_empty() || n.starts_with('-') {
        return Err("请填写要解析的 MagicDNS 域名或主机名".into());
    }
    if let Ok(out) = run_cli_async(&["dns", "query", n]).await {
        if !out.trim().is_empty() {
            return Ok(out);
        }
    }
    let (who, ping) = tokio::join!(whois(n.to_string()), ping_peer(n));
    Ok(format!(
        "MagicDNS 连通性与身份核验：\n\n[身份查询 Whois]\n{}\n\n[路径探测 Ping]\n{}",
        who.unwrap_or_else(|e| format!("未命中：{e}")).trim(),
        ping.unwrap_or_else(|e| format!("未连通：{e}")).trim()
    ))
}

pub async fn client_update_check() -> Result<String, String> {
    match run_cli_async(&["update", "--check"]).await {
        Ok(out) => Ok(out),
        Err(e) => Ok(format!(
            "内嵌开源编译版内核不走官方 MSI 在线更新通道（{}）。请在「偏好」或「关于」页使用「检查 TailCN 更新」统一升级安装包。",
            e.lines().next().unwrap_or("已禁用自更新")
        )),
    }
}

pub async fn bugreport() -> Result<String, String> {
    run_cli_timeout(&["bugreport"], SLOW_CLI_TIMEOUT).await
}

pub async fn metrics_print() -> Result<String, String> {
    match run_cli_async(&["metrics", "print"]).await {
        Ok(s) => Ok(s),
        Err(_) => run_cli_async(&["metrics"]).await,
    }
}

pub async fn appc_routes() -> Result<String, String> {
    match run_cli_async(&["appc-routes"]).await {
        Ok(s) if !s.trim().is_empty() => Ok(s),
        Ok(_) => Ok("当前尚未学习到任何应用连接器（App Connector）域名路由。".into()),
        Err(_) => Ok("当前内核版本未暴露 appc-routes 子命令，请在「云端管理 → 访问控制策略」查看连接器域名规则。".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_direct_derp_and_microsecond_ping_lines() {
        let derp = parse_ping_output("nas", "pong from nas (100.64.0.2) via DERP(tok) in 42ms");
        assert_eq!(derp.latency_ms, Some(42.0));
        assert!(!derp.direct);
        assert_eq!(derp.relay, "tok");

        let fast = parse_ping_output(
            "lan",
            "pong from lan (100.64.0.3) via 192.168.1.8:41641 in 450µs",
        );
        assert_eq!(fast.latency_ms, Some(0.45));
        assert!(fast.direct);
    }
}

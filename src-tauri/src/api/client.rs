//! 全局复用的 HTTP 连接池、OAuth 多槽缓存（含 Singleflight 防击穿、密钥指纹与 401 自动失效重试）、SSRF 阻断与 UTF-8 安全脱敏。

use crate::api::models::{ApiAuth, RawCall, RawCallResult};
use serde_json::Value;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

pub const API_BASE: &str = "https://api.tailscale.com/api/v2";
const OAUTH_TOKEN_URL: &str = "https://api.tailscale.com/api/v2/oauth/token";

struct CachedOauth {
    access: String,
    expires_at: Instant,
}

static HTTP_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
static IPV4_FALLBACK_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
static OAUTH_CACHE: Mutex<Option<HashMap<String, CachedOauth>>> = Mutex::new(None);
static OAUTH_REFRESH_GATE: OnceLock<tokio::sync::Mutex<()>> = OnceLock::new();

fn oauth_gate() -> &'static tokio::sync::Mutex<()> {
    OAUTH_REFRESH_GATE.get_or_init(|| tokio::sync::Mutex::new(()))
}

pub fn format_reqwest_error(e: &reqwest::Error) -> String {
    let mut parts = vec![e.to_string()];
    let mut src = std::error::Error::source(e);
    while let Some(next) = src {
        let text = next.to_string();
        if !text.is_empty() && !parts.iter().any(|p| p == &text) {
            parts.push(text);
        }
        src = next.source();
    }
    parts.join(" -> ")
}

pub fn shared_client() -> Result<&'static reqwest::Client, String> {
    if let Some(c) = HTTP_CLIENT.get() {
        return Ok(c);
    }
    let built = reqwest::Client::builder()
        .user_agent(concat!("TailCN/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(10))
        .tcp_keepalive(Duration::from_secs(30))
        .pool_idle_timeout(Duration::from_secs(30))
        .timeout(Duration::from_secs(45))
        .build()
        .map_err(|e| format!("初始化 HTTP 客户端失败：{e}"))?;
    let _ = HTTP_CLIENT.set(built);
    HTTP_CLIENT
        .get()
        .ok_or_else(|| "无法获取全局 HTTP 客户端".to_string())
}

pub fn ipv4_fallback_client() -> Result<&'static reqwest::Client, String> {
    if let Some(c) = IPV4_FALLBACK_CLIENT.get() {
        return Ok(c);
    }
    let built = reqwest::Client::builder()
        .user_agent(concat!("TailCN/", env!("CARGO_PKG_VERSION")))
        .local_address(std::net::IpAddr::V4(std::net::Ipv4Addr::UNSPECIFIED))
        .connect_timeout(Duration::from_secs(10))
        .pool_max_idle_per_host(0)
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| format!("初始化 IPv4 回退 HTTP 客户端失败：{e}"))?;
    let _ = IPV4_FALLBACK_CLIENT.set(built);
    IPV4_FALLBACK_CLIENT
        .get()
        .ok_or_else(|| "无法获取 IPv4 回退 HTTP 客户端".to_string())
}

pub fn clear_oauth_cache() {
    if let Ok(mut guard) = OAUTH_CACHE.lock() {
        *guard = None;
    }
}

/// RFC 3986 路径段安全编码（保留 `-` 以兼容 Tailscale 默认组网标识符）。
pub fn encode_segment(s: &str) -> String {
    let trimmed = s.trim();
    if trimmed == "-" {
        return "-".into();
    }
    let mut out = String::with_capacity(trimmed.len());
    for b in trimmed.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'.' | b'_' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

pub fn encoded_tailnet(auth: &ApiAuth) -> String {
    let t = auth.tailnet.trim();
    if t.is_empty() || t == "-" {
        "-".into()
    } else {
        encode_segment(t)
    }
}

/// 严格校验并规范化 API URL：封堵任意外部域名 SSRF 与 Bearer Token 泄露风险。
pub fn sanitize_api_url(path: &str) -> Result<String, String> {
    let p = path.trim();
    if p.is_empty() {
        return Err("API 路径不能为空".into());
    }
    if p.split('/').any(|seg| seg == "..") {
        return Err("API 路径禁止包含 .. 路径穿越段".into());
    }
    if p.starts_with("http://") || p.starts_with("https://") {
        if p.starts_with("https://api.tailscale.com/api/v2/")
            || p == "https://api.tailscale.com/api/v2"
        {
            return Ok(p.to_string());
        }
        return Err("安全拦截：云端 API 仅允许请求官方 https://api.tailscale.com/api/v2 端点，禁止向外部域名发送凭证。".into());
    }
    let rel = p.trim_start_matches('/');
    let rel = rel.strip_prefix("api/v2/").unwrap_or(rel);
    Ok(format!("{API_BASE}/{rel}"))
}

fn secret_fingerprint(secret: &str) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in secret.as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

fn oauth_cache_key(auth: &ApiAuth) -> String {
    format!(
        "{}|{:016x}|{}|{}",
        auth.client_id.trim(),
        secret_fingerprint(auth.client_secret.trim()),
        auth.scopes.trim(),
        auth.tags.trim()
    )
}

fn invalidate_oauth_key(key: &str) {
    if let Ok(mut guard) = OAUTH_CACHE.lock() {
        if let Some(map) = guard.as_mut() {
            map.remove(key);
        }
    }
}

pub fn uses_oauth(auth: &ApiAuth) -> bool {
    auth.mode.trim().eq_ignore_ascii_case("oauth")
}

fn lookup_cached_oauth(key: &str) -> Option<String> {
    let guard = OAUTH_CACHE.lock().ok()?;
    let hit = guard.as_ref()?.get(key)?;
    if Instant::now() < hit.expires_at {
        Some(hit.access.clone())
    } else {
        None
    }
}

/// UTF-8 多字节字符边界安全截断与敏感令牌脱敏（彻底修复 `String::truncate` 在中文边界处 Panic 的致命隐患）。
pub fn redact_secrets(input: &str) -> String {
    let mut out = String::new();
    for token in input.split_whitespace() {
        if !out.is_empty() {
            out.push(' ');
        }
        if token.contains("tskey-") {
            out.push_str("tskey-[REDACTED]");
        } else {
            out.push_str(token);
        }
    }
    const MAX_BYTES: usize = 640;
    if out.len() > MAX_BYTES {
        let mut safe_end = MAX_BYTES;
        while safe_end > 0 && !out.is_char_boundary(safe_end) {
            safe_end -= 1;
        }
        out.truncate(safe_end);
        out.push('…');
    }
    out
}

async fn oauth_access_token(auth: &ApiAuth) -> Result<String, String> {
    let client_id = auth.client_id.trim();
    let client_secret = auth.client_secret.trim();
    if client_id.is_empty() || client_secret.is_empty() {
        return Err("OAuth 模式需要填写客户端 ID 与客户端密钥（信任凭证）".into());
    }
    let key = oauth_cache_key(auth);

    if let Some(cached) = lookup_cached_oauth(&key) {
        return Ok(cached);
    }

    // 异步 Singleflight 门控：并发面板请求同时遇到令牌过期时只发起一次换票请求
    let _flight = oauth_gate().lock().await;
    if let Some(cached) = lookup_cached_oauth(&key) {
        return Ok(cached);
    }

    let mut form = vec![
        ("client_id", client_id.to_string()),
        ("client_secret", client_secret.to_string()),
    ];
    if !auth.scopes.trim().is_empty() {
        form.push(("scope", auth.scopes.trim().to_string()));
    }
    if !auth.tags.trim().is_empty() {
        form.push(("tags", auth.tags.trim().to_string()));
    }

    let resp = match shared_client()?
        .post(OAUTH_TOKEN_URL)
        .form(&form)
        .send()
        .await
    {
        Ok(r) => r,
        Err(_first) => ipv4_fallback_client()?
            .post(OAUTH_TOKEN_URL)
            .form(&form)
            .send()
            .await
            .map_err(|e| format!("OAuth 换取短期令牌网络失败：{}", format_reqwest_error(&e)))?,
    };
    let status = resp.status();
    let text = resp.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!("OAuth 换票失败 ({status})：{}", redact_secrets(&text)));
    }
    let v: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    let access = v
        .get("access_token")
        .and_then(|x| x.as_str())
        .ok_or_else(|| "OAuth 响应缺少 access_token".to_string())?
        .to_string();
    let expires_in = v.get("expires_in").and_then(|x| x.as_u64()).unwrap_or(3600);
    let ttl = expires_in.saturating_sub(60).max(30);

    if let Ok(mut guard) = OAUTH_CACHE.lock() {
        let map = guard.get_or_insert_with(HashMap::new);
        map.insert(
            key,
            CachedOauth {
                access: access.clone(),
                expires_at: Instant::now() + Duration::from_secs(ttl),
            },
        );
    }
    Ok(access)
}

pub async fn resolve_token(auth: &ApiAuth) -> Result<String, String> {
    if uses_oauth(auth) {
        return oauth_access_token(auth).await;
    }
    let token = auth.token.trim();
    if token.is_empty() {
        return Err("请填写个人 API 访问令牌（tskey-api-…），或切换到 OAuth 客户端模式".into());
    }
    if token.starts_with("tskey-auth-") {
        return Err("检测到你填写的是设备入网授权密钥（tskey-auth-…），云端控制面 API 需要使用个人 API 访问令牌（tskey-api-…）或 OAuth 客户端密钥。".into());
    }
    if !token.starts_with("tskey-") {
        return Err("API 访问令牌格式不正确，应以 tskey-api- 开头".into());
    }
    Ok(token.to_string())
}

pub async fn send_api_call(auth: &ApiAuth, call: RawCall) -> Result<RawCallResult, String> {
    let url = sanitize_api_url(&call.path)?;
    let method = call
        .method
        .trim()
        .to_ascii_uppercase()
        .parse::<reqwest::Method>()
        .map_err(|_| format!("不支持的 HTTP 方法：{}", call.method))?;

    for attempt in 0..2 {
        let token = resolve_token(auth).await?;
        let build_req = |client: &reqwest::Client| {
            let mut req = client.request(method.clone(), &url).bearer_auth(&token);
            if let Some(ref body_text) = call.body {
                let ct = call
                    .content_type
                    .as_deref()
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or("application/json");
                req = req.header("Content-Type", ct).body(body_text.clone());
            }
            if let Some(ref accept) = call.accept {
                if !accept.trim().is_empty() {
                    req = req.header("Accept", accept.trim());
                }
            }
            if let Some(ref im) = call.if_match {
                let trimmed = im.trim();
                if !trimmed.is_empty() {
                    req = req.header("If-Match", trimmed);
                }
            }
            req
        };

        let resp = match build_req(shared_client()?).send().await {
            Ok(r) => r,
            Err(_first) => build_req(ipv4_fallback_client()?)
                .send()
                .await
                .map_err(|e| format!("请求 Tailscale API 网络失败：{}", format_reqwest_error(&e)))?,
        };
        let status = resp.status().as_u16();
        let etag = resp
            .headers()
            .get("etag")
            .and_then(|v| v.to_str().ok())
            .map(|s| s.to_string());
        let text = resp.text().await.map_err(|e| e.to_string())?;

        if status == 401 && uses_oauth(auth) && attempt == 0 {
            invalidate_oauth_key(&oauth_cache_key(auth));
            continue;
        }

        if !(200..300).contains(&status) {
            if status == 412 {
                return Err("策略或配置版本冲突（HTTP 412 ETag 不匹配）：云端配置已被其他人修改，请先点击「从云端重载」后再保存。".into());
            }
            let msg = serde_json::from_str::<Value>(&text)
                .ok()
                .and_then(|v| v.get("message")?.as_str().map(|s| s.to_string()))
                .unwrap_or_else(|| text.clone());
            return Err(format!("API {status}：{}", redact_secrets(&msg)));
        }

        return Ok(RawCallResult {
            status,
            body: text,
            etag,
        });
    }

    Err("OAuth 令牌刷新重试后仍被拒绝（HTTP 401），请检查客户端密钥与 Scopes 权限。".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_ssrf_and_path_traversal() {
        assert!(sanitize_api_url("https://evil.example.com/steal").is_err());
        assert!(sanitize_api_url("http://api.tailscale.com/api/v2/devices").is_err());
        assert!(sanitize_api_url("/tailnet/-/../keys").is_err());
        assert_eq!(
            sanitize_api_url("/tailnet/-/devices").ok().as_deref(),
            Some("https://api.tailscale.com/api/v2/tailnet/-/devices")
        );
    }

    #[test]
    fn truncates_utf8_cjk_safely_without_panic() {
        let long_cjk = "错".repeat(400) + " tskey-api-secret12345";
        let redacted = redact_secrets(&long_cjk);
        assert!(redacted.ends_with('…'));
        assert!(!redacted.contains("secret12345"));
    }

    #[test]
    fn initializes_shared_and_ipv4_fallback_clients() {
        assert!(shared_client().is_ok());
        assert!(ipv4_fallback_client().is_ok());
    }
}

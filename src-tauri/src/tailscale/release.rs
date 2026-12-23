//! 客户端编译期构建溯源元数据与 GitHub Release 双通道高韧性版本更新探测（自动过滤 `oss-kernel-v*` 预发布内核资产池标签）。

use crate::tailscale::cli::kernel_dir;
use crate::tailscale::types::{BuildMetadataView, GithubReleaseView};
use serde_json::Value;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

const DEFAULT_WINTUN_VER: &str = "0.14.1";
const DEFAULT_KERNEL_BASELINE: &str = "1.106.7";

static RELEASE_HTTP_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
static RELEASE_CACHE: Mutex<Option<(Instant, String, GithubReleaseView)>> = Mutex::new(None);

fn shared_http_client() -> Result<&'static reqwest::Client, String> {
    if let Some(c) = RELEASE_HTTP_CLIENT.get() {
        return Ok(c);
    }
    let ua = format!("TailCN/{}", env!("CARGO_PKG_VERSION"));
    let built = reqwest::Client::builder()
        .user_agent(ua)
        .timeout(Duration::from_secs(7))
        .build()
        .map_err(|e| format!("初始化版本检查 HTTP 客户端失败：{e}"))?;
    let _ = RELEASE_HTTP_CLIENT.set(built);
    RELEASE_HTTP_CLIENT
        .get()
        .ok_or_else(|| "无法读取共享 HTTP 客户端".to_string())
}

pub fn build_metadata() -> BuildMetadataView {
    let bundled_kernel = kernel_dir()
        .map(|d| d.join("VERSION.txt"))
        .filter(|p| p.is_file())
        .and_then(|p| std::fs::read_to_string(p).ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| DEFAULT_KERNEL_BASELINE.into());

    BuildMetadataView {
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        git_sha: option_env!("TAILCN_GIT_SHA").unwrap_or("dev").to_string(),
        build_date: option_env!("TAILCN_BUILD_DATE").unwrap_or("dev").to_string(),
        target_triple: option_env!("TAILCN_TARGET_TRIPLE")
            .unwrap_or(std::env::consts::ARCH)
            .to_string(),
        repo_slug: option_env!("TAILCN_REPO_SLUG")
            .unwrap_or("MichalPost/tailscale-cn")
            .to_string(),
        bundled_kernel_version: bundled_kernel,
        wintun_version: DEFAULT_WINTUN_VER.to_string(),
    }
}

/// 将 `v2026.1223.42` 或 `26.12.42` 提取为三段式桌面可比对整数元组 `(yy, mm, run)`。
pub fn normalize_version_tuple(raw: &str) -> Option<(u64, u64, u64)> {
    let clean = raw.trim().trim_start_matches('v').trim_start_matches('V');
    let core = clean.split(['-', '+']).next()?.trim();
    let parts: Vec<&str> = core.split('.').collect();
    if parts.len() != 3 {
        return None;
    }
    let mut a = parts[0].parse::<u64>().ok()?;
    let mut b = parts[1].parse::<u64>().ok()?;
    let c = parts[2].parse::<u64>().ok()?;
    // 兼容 Release Tag 格式 `2026.1223.42` 与桌面 MSI/Cargo 格式 `26.12.42` 的跨格式直接比对
    if a >= 2000 && b >= 100 {
        a %= 100;
        b /= 100;
    }
    Some((a, b, c))
}

fn sanitize_repo_slug(repo: Option<String>) -> Result<String, String> {
    let fallback = option_env!("TAILCN_REPO_SLUG").unwrap_or("MichalPost/tailscale-cn");
    let slug = repo
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(fallback);
    let parts: Vec<&str> = slug.split('/').collect();
    if parts.len() != 2
        || parts.iter().any(|p| {
            p.is_empty()
                || !p
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        })
    {
        return Err("GitHub 仓库标识格式无效".into());
    }
    Ok(slug.to_string())
}

pub async fn check_github_release(repo: Option<String>) -> Result<GithubReleaseView, String> {
    let slug = sanitize_repo_slug(repo)?;
    if let Ok(guard) = RELEASE_CACHE.lock() {
        if let Some((at, cached_slug, cached)) = guard.as_ref() {
            if cached_slug == &slug && at.elapsed() < Duration::from_secs(60) {
                return Ok(cached.clone());
            }
        }
    }

    let client = shared_http_client()?;
    let api_url = format!("https://api.github.com/repos/{slug}/releases/latest");
    let resp = client
        .get(&api_url)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("连接 GitHub Release 接口失败：{e}"))?;

    if resp.status().as_u16() == 404 {
        let cur = env!("CARGO_PKG_VERSION").to_string();
        return Ok(GithubReleaseView {
            current_version: cur,
            has_update: false,
            html_url: format!("https://github.com/{slug}/releases"),
            ..Default::default()
        });
    }
    if !resp.status().is_success() {
        return Err(format!("GitHub Release 接口返回 HTTP {}", resp.status().as_u16()));
    }

    let data: Value = resp
        .json()
        .await
        .map_err(|e| format!("解析 Release 元数据失败：{e}"))?;

    let tag_name = data
        .get("tag_name")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    // 防御性过滤内嵌内核预发布标签
    if tag_name.starts_with("oss-kernel-") {
        return Ok(GithubReleaseView {
            current_version: env!("CARGO_PKG_VERSION").to_string(),
            has_update: false,
            html_url: format!("https://github.com/{slug}/releases"),
            ..Default::default()
        });
    }

    let mut nsis_url = String::new();
    let mut msi_url = String::new();
    let mut sha256_url = String::new();

    if let Some(assets) = data.get("assets").and_then(Value::as_array) {
        for asset in assets {
            let name = asset
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_ascii_lowercase();
            let dl = asset
                .get("browser_download_url")
                .and_then(Value::as_str)
                .unwrap_or("");
            if dl.is_empty() {
                continue;
            }
            if name.ends_with(".exe") && nsis_url.is_empty() {
                nsis_url = dl.to_string();
            } else if name.ends_with(".msi") && msi_url.is_empty() {
                msi_url = dl.to_string();
            } else if name.contains("sha256") && sha256_url.is_empty() {
                sha256_url = dl.to_string();
            }
        }
    }

    let current_ver = env!("CARGO_PKG_VERSION").to_string();
    let cur_tuple = normalize_version_tuple(&current_ver);
    let remote_tuple = normalize_version_tuple(&tag_name);
    let has_update = match (cur_tuple, remote_tuple) {
        // 本地开发态 0.x.y 默认不误报线上旧包，除非远端是正式 CalVer (>=24.x.x) 且当前非相同版本
        (Some((0, _, _)), Some((ry, _, _))) => ry >= 24,
        (Some(c), Some(r)) => r > c,
        _ => !tag_name.is_empty() && tag_name.trim_start_matches('v') != current_ver,
    };

    let view = GithubReleaseView {
        current_version: current_ver,
        latest_tag: tag_name,
        has_update,
        published_at: data
            .get("published_at")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string(),
        notes: data
            .get("body")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string(),
        html_url: data
            .get("html_url")
            .and_then(Value::as_str)
            .unwrap_or(&format!("https://github.com/{slug}/releases"))
            .to_string(),
        nsis_url,
        msi_url,
        sha256_url,
    };

    if let Ok(mut guard) = RELEASE_CACHE.lock() {
        *guard = Some((Instant::now(), slug, view.clone()));
    }
    Ok(view)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_release_tag_and_desktop_calver_equivalently() {
        assert_eq!(normalize_version_tuple("v2026.1223.45"), Some((26, 12, 45)));
        assert_eq!(normalize_version_tuple("26.12.45"), Some((26, 12, 45)));
        assert!(normalize_version_tuple("v2026.1223.46") > normalize_version_tuple("26.12.45"));
    }
}

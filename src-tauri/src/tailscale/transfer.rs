//! 文件快传（Taildrop：纯 Rust `zip 9` + `walkdir` 流式目录打包、路径大小预统计与待取队列）与共享网盘（Taildrive LocalAPI+CLI）。

use crate::tailscale::cli::{run_cli_async, run_cli_timeout, SLOW_CLI_TIMEOUT};
use crate::tailscale::localapi;
use crate::tailscale::types::{str_field, DriveShareView, PathStatView, WaitingFileView};
use serde_json::json;
use std::io::{BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

static STAGE_SEQ: AtomicU64 = AtomicU64::new(1);
const MAX_ZIP_FILES: usize = 25_000;
const MAX_ZIP_BYTES: u64 = 4 * 1024 * 1024 * 1024;

pub fn default_download_dir() -> String {
    #[cfg(windows)]
    {
        if let Ok(profile) = std::env::var("USERPROFILE") {
            let dl = PathBuf::from(&profile).join("Downloads");
            if dl.is_dir() {
                return dl.display().to_string();
            }
            return profile;
        }
    }
    #[cfg(not(windows))]
    {
        if let Ok(home) = std::env::var("HOME") {
            let dl = PathBuf::from(&home).join("Downloads");
            if dl.is_dir() {
                return dl.display().to_string();
            }
            return home;
        }
    }
    String::new()
}

pub async fn stat_paths(paths: Vec<String>) -> Result<Vec<PathStatView>, String> {
    tokio::task::spawn_blocking(move || {
        let mut out = Vec::with_capacity(paths.len());
        for raw in paths {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                continue;
            }
            let p = PathBuf::from(trimmed);
            if !p.exists() {
                continue;
            }
            if p.is_dir() {
                let mut total = 0u64;
                let mut count = 0u64;
                for entry in WalkDir::new(&p).follow_links(false).into_iter().flatten() {
                    if entry.file_type().is_file() {
                        count = count.saturating_add(1);
                        if let Ok(m) = entry.metadata() {
                            total = total.saturating_add(m.len());
                        }
                    }
                }
                out.push(PathStatView {
                    path: p.display().to_string(),
                    is_dir: true,
                    size_bytes: total,
                    file_count: count,
                });
            } else if let Ok(m) = p.metadata() {
                out.push(PathStatView {
                    path: p.display().to_string(),
                    is_dir: false,
                    size_bytes: m.len(),
                    file_count: 1,
                });
            }
        }
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

pub async fn waiting_files() -> Result<Vec<WaitingFileView>, String> {
    if let Ok(v) = localapi::get_json("/localapi/v0/files/").await {
        if let Some(arr) = v.as_array() {
            return Ok(arr
                .iter()
                .map(|item| WaitingFileView {
                    name: {
                        let a = str_field(item, "Name");
                        if !a.is_empty() { a } else { str_field(item, "name") }
                    },
                    size: item
                        .get("Size")
                        .or_else(|| item.get("size"))
                        .and_then(|x| x.as_u64())
                        .unwrap_or(0),
                })
                .filter(|f| !f.name.is_empty())
                .collect());
        }
    }
    Ok(vec![])
}

pub async fn file_targets() -> Result<String, String> {
    run_cli_async(&["file", "cp", "--targets"]).await
}

fn unique_stage_dir() -> PathBuf {
    let seq = STAGE_SEQ.fetch_add(1, Ordering::Relaxed);
    let ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    std::env::temp_dir().join(format!("tailcn-drop-{}-{ms}-{seq}", std::process::id()))
}

fn unique_zip_target(stage_dir: &Path, folder_name: &str) -> PathBuf {
    let first = stage_dir.join(format!("{folder_name}.zip"));
    if !first.exists() {
        return first;
    }
    for seq in 2..1000 {
        let cand = stage_dir.join(format!("{folder_name}-{seq}.zip"));
        if !cand.exists() {
            return cand;
        }
    }
    stage_dir.join(format!("{folder_name}-bundle.zip"))
}

/// 纯 Rust 流式 ZIP 归档器：零外部 PowerShell/tar 进程开销，原生支持 UTF-8 中文文件名与特殊符号路径。
fn zip_directory_pure_rust(dir: &Path, stage_dir: &Path) -> Result<PathBuf, String> {
    let folder_name = dir
        .file_name()
        .and_then(|n| n.to_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("folder");
    let zip_path = unique_zip_target(stage_dir, folder_name);
    let file = std::fs::File::create(&zip_path)
        .map_err(|e| format!("无法创建临时 ZIP 文件：{e}"))?;
    let mut writer = ZipWriter::new(BufWriter::with_capacity(256 * 1024, file));

    let deflate_opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    let store_opts = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);

    let mut files = 0usize;
    let mut total_bytes = 0u64;
    let mut buf = [0u8; 128 * 1024];

    for entry_res in WalkDir::new(dir).follow_links(false) {
        let entry = entry_res.map_err(|e| format!("遍历目录失败：{e}"))?;
        let rel = entry
            .path()
            .strip_prefix(dir)
            .map_err(|e| format!("计算目录相对路径失败：{e}"))?;
        if rel.as_os_str().is_empty() {
            continue;
        }
        let arc_path = PathBuf::from(folder_name).join(rel);

        if entry.file_type().is_dir() {
            writer
                .add_directory_from_path(&arc_path, store_opts)
                .map_err(|e| format!("写入 ZIP 目录项失败：{e}"))?;
            continue;
        }
        if !entry.file_type().is_file() {
            continue;
        }
        files += 1;
        if files > MAX_ZIP_FILES {
            return Err(format!("文件夹包含超过 {MAX_ZIP_FILES} 个文件，请先分卷压缩后再传输。"));
        }
        let meta = entry
            .metadata()
            .map_err(|e| format!("读取文件大小失败：{e}"))?;
        total_bytes = total_bytes.saturating_add(meta.len());
        if total_bytes > MAX_ZIP_BYTES {
            return Err("单个文件夹超过 4GB 安全上限，请先手动分卷压缩。".into());
        }

        let is_precompressed = entry
            .path()
            .extension()
            .and_then(|e| e.to_str())
            .map(|ext| {
                matches!(
                    ext.to_ascii_lowercase().as_str(),
                    "zip" | "7z" | "rar" | "gz" | "bz2" | "xz" | "zst" | "mp4" | "mkv" | "mov"
                        | "avi" | "webm" | "mp3" | "flac" | "jpg" | "jpeg" | "png" | "webp"
                        | "avif" | "pdf" | "docx" | "xlsx" | "pptx"
                )
            })
            .unwrap_or(false);
        let opts = if is_precompressed { store_opts } else { deflate_opts };
        writer
            .start_file_from_path(&arc_path, opts)
            .map_err(|e| format!("写入 ZIP 文件头失败：{e}"))?;
        let mut src = std::fs::File::open(entry.path())
            .map_err(|e| format!("打开待压缩文件失败：{e}"))?;
        loop {
            let n = src
                .read(&mut buf)
                .map_err(|e| format!("读取待压缩文件失败：{e}"))?;
            if n == 0 {
                break;
            }
            writer
                .write_all(&buf[..n])
                .map_err(|e| format!("写入 ZIP 压缩流失败：{e}"))?;
        }
    }

    let mut inner = writer
        .finish()
        .map_err(|e| format!("封装 ZIP 尾部索引失败：{e}"))?;
    inner.flush().map_err(|e| format!("刷新 ZIP 磁盘缓冲失败：{e}"))?;
    Ok(zip_path)
}

pub async fn file_send(paths: Vec<String>, target: String) -> Result<String, String> {
    if paths.is_empty() {
        return Err("请至少选择一个文件或文件夹".into());
    }
    let clean_target = target.trim().trim_end_matches(':');
    if clean_target.is_empty() || clean_target.starts_with('-') {
        return Err("请指定有效的目标设备名称或组网 IP".into());
    }

    let stage_dir = unique_stage_dir();
    let prepared_res = tokio::task::spawn_blocking(
        move || -> Result<(Vec<String>, usize, PathBuf), String> {
            let mut final_paths = Vec::with_capacity(paths.len());
            let mut zipped_dirs = 0usize;
            for raw in paths {
                let p = PathBuf::from(raw.trim());
                if !p.exists() {
                    let _ = std::fs::remove_dir_all(&stage_dir);
                    return Err(format!("所选路径不存在：{}", p.display()));
                }
                if p.is_dir() {
                    std::fs::create_dir_all(&stage_dir).map_err(|e| e.to_string())?;
                    let z = match zip_directory_pure_rust(&p, &stage_dir) {
                        Ok(path) => path,
                        Err(err) => {
                            let _ = std::fs::remove_dir_all(&stage_dir);
                            return Err(err);
                        }
                    };
                    final_paths.push(z.display().to_string());
                    zipped_dirs += 1;
                } else {
                    final_paths.push(p.display().to_string());
                }
            }
            Ok((final_paths, zipped_dirs, stage_dir))
        },
    )
    .await
    .map_err(|e| e.to_string())?;

    let (send_paths, zipped_dirs, cleanup_dir) = prepared_res?;
    let dest = format!("{clean_target}:");
    let mut args: Vec<String> = vec!["file".into(), "cp".into()];
    args.extend(send_paths);
    args.push(dest);
    let refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();

    let send_res = run_cli_timeout(&refs, Duration::from_secs(120)).await;
    let _ = std::fs::remove_dir_all(&cleanup_dir);

    match send_res {
        Ok(out) => {
            if zipped_dirs > 0 {
                Ok(format!(
                    "已发送完成（其中 {zipped_dirs} 个文件夹已由原生引擎高速打包为 .zip）{}",
                    if out.trim().is_empty() {
                        String::new()
                    } else {
                        format!("：{}", out.trim())
                    }
                ))
            } else if out.trim().is_empty() {
                Ok(format!("已成功投递至 {clean_target}"))
            } else {
                Ok(out)
            }
        }
        Err(e) => {
            let lower = e.to_ascii_lowercase();
            if lower.contains("old tailscale version") || lower.contains("unattended") {
                Err(format!(
                    "目标设备无法接收文件：若对方是 Windows 且开启了「无人值守运行」但当前无用户登录桌面会话，收件箱可能暂不可达；也请确认对方属于同一账号且未打服务器标签（Tag）。\n原始提示：{e}"
                ))
            } else {
                Err(e)
            }
        }
    }
}

pub async fn file_receive(dir: String, conflict: Option<String>) -> Result<String, String> {
    let target_dir = if dir.trim().is_empty() {
        default_download_dir()
    } else {
        dir.trim().to_string()
    };
    if target_dir.is_empty() || target_dir.starts_with('-') || target_dir.contains('\0') {
        return Err("请指定合法的文件保存目录".into());
    }
    let conflict_mode = match conflict.as_deref() {
        Some("overwrite") => "overwrite",
        Some("skip") => "skip",
        _ => "rename",
    };
    let cflag = format!("--conflict={conflict_mode}");
    let out = run_cli_timeout(&["file", "get", &cflag, &target_dir], SLOW_CLI_TIMEOUT).await?;
    if out.trim().is_empty() {
        Ok(format!("已将待收文件取回至：{target_dir}"))
    } else {
        Ok(out)
    }
}

fn validate_taildrive_name(name: &str) -> Result<(), String> {
    if name.is_empty() {
        return Err("共享名称不能为空".into());
    }
    let valid = name
        .chars()
        .all(|c| c.is_ascii_lowercase() || matches!(c, '_' | '(' | ')' | ' '));
    if !valid {
        return Err(
            "Taildrive 官方规范要求共享名仅允许包含小写字母（a-z）、下划线（_）、括号 () 或空格，不支持大写字母、数字或连字符 (-)。"
                .into(),
        );
    }
    Ok(())
}

pub async fn drive_list() -> Result<Vec<DriveShareView>, String> {
    if let Ok(v) = localapi::get_json("/localapi/v0/drive/shares").await {
        if let Some(arr) = v.as_array() {
            return Ok(arr
                .iter()
                .map(|s| DriveShareView {
                    name: {
                        let a = str_field(s, "name");
                        if !a.is_empty() { a } else { str_field(s, "Name") }
                    },
                    path: {
                        let a = str_field(s, "path");
                        if !a.is_empty() { a } else { str_field(s, "Path") }
                    },
                    as_user: {
                        let a = str_field(s, "who");
                        if !a.is_empty() { a } else { str_field(s, "As") }
                    },
                })
                .filter(|s| !s.name.is_empty())
                .collect());
        }
    }

    let text = run_cli_async(&["drive", "list"]).await?;
    let mut out = Vec::new();
    for (idx, line) in text.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if idx < 2
            && (trimmed.starts_with("name")
                || trimmed.chars().all(|c| c == '-' || c.is_whitespace()))
        {
            continue;
        }
        let cols: Vec<&str> = trimmed
            .split("  ")
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .collect();
        if cols.len() >= 2 {
            out.push(DriveShareView {
                name: cols[0].to_string(),
                path: cols[1].to_string(),
                as_user: cols.get(2).copied().unwrap_or("").to_string(),
            });
        }
    }
    Ok(out)
}

pub async fn drive_share(name: String, path: String) -> Result<String, String> {
    let n = name.trim();
    let p = path.trim();
    validate_taildrive_name(n)?;
    if p.is_empty() {
        return Err("请选择要共享的本地文件夹路径".into());
    }
    if !Path::new(p).is_dir() {
        return Err(format!("所选目录不存在或不是文件夹：{p}"));
    }
    let body = json!({ "name": n, "path": p }).to_string();
    if localapi::request("PUT", "/localapi/v0/drive/shares", Some(body.clone()))
        .await
        .is_ok()
    {
        return Ok(format!("已共享文件夹：{n}"));
    }
    if localapi::request("POST", "/localapi/v0/drive/shares", Some(body))
        .await
        .is_ok()
    {
        return Ok(format!("已共享文件夹：{n}"));
    }
    run_cli_async(&["drive", "share", n, p]).await
}

pub async fn drive_unshare(name: String) -> Result<String, String> {
    let n = name.trim();
    if n.is_empty() {
        return Err("请指定要取消的共享名".into());
    }
    if localapi::request("DELETE", "/localapi/v0/drive/shares", Some(json!(n).to_string()))
        .await
        .is_ok()
    {
        return Ok(format!("已取消共享：{n}"));
    }
    run_cli_async(&["drive", "unshare", n]).await
}

pub async fn drive_rename(old_name: String, new_name: String) -> Result<String, String> {
    let old = old_name.trim();
    let new = new_name.trim();
    if old.is_empty() {
        return Err("原共享名不能为空".into());
    }
    validate_taildrive_name(new)?;
    if localapi::request(
        "POST",
        "/localapi/v0/drive/shares",
        Some(json!([old, new]).to_string()),
    )
    .await
    .is_ok()
    {
        return Ok(format!("已将共享重命名为：{new}"));
    }
    run_cli_async(&["drive", "rename", old, new]).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_taildrive_share_names() {
        assert!(validate_taildrive_name("my_docs (shared)").is_ok());
        assert!(validate_taildrive_name("MyDocs").is_err());
        assert!(validate_taildrive_name("docs-2026").is_err());
    }
}

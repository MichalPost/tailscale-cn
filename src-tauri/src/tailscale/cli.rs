//! 统一无黑框（CREATE_NO_WINDOW）异步/同步进程执行器、二进制路径静态缓存与版本缓存。

use std::ffi::OsStr;
use std::path::PathBuf;
use std::process::{Command as StdCommand, Stdio};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tokio::process::Command as TokioCommand;

#[cfg(windows)]
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub const DEFAULT_CLI_TIMEOUT: Duration = Duration::from_secs(10);
pub const SLOW_CLI_TIMEOUT: Duration = Duration::from_secs(28);

static KERNEL_DIR: OnceLock<PathBuf> = OnceLock::new();
static RESOLVED_BINS: OnceLock<(PathBuf, Option<PathBuf>)> = OnceLock::new();
static PROBE_CACHE: Mutex<Option<(Instant, Result<String, String>)>> = Mutex::new(None);

fn resolve_binaries(dir: &PathBuf) -> (PathBuf, Option<PathBuf>) {
    #[cfg(windows)]
    let (cli_name, daemon_name) = ("tailscale.exe", "tailscaled.exe");
    #[cfg(not(windows))]
    let (cli_name, daemon_name) = ("tailscale", "tailscaled");

    let bundled_cli = dir.join(cli_name);
    let cli = if bundled_cli.is_file()
        && bundled_cli.metadata().map(|m| m.len() > 64).unwrap_or(false)
    {
        bundled_cli
    } else {
        PathBuf::from("tailscale")
    };

    let bundled_daemon = dir.join(daemon_name);
    let daemon = if bundled_daemon.is_file()
        && bundled_daemon
            .metadata()
            .map(|m| m.len() > 64)
            .unwrap_or(false)
    {
        Some(bundled_daemon)
    } else {
        None
    };

    (cli, daemon)
}

/// 剥离 Windows `\\?\` / `\\?\UNC\` 逐字路径前缀（Tauri `resource_dir()` 常带此前缀，会导致 `sc.exe` 与 `netsh` 解析失败）。
pub fn strip_win_verbatim_prefix(path: PathBuf) -> PathBuf {
    let raw = path.to_string_lossy();
    if raw
        .get(..8)
        .map(|p| p.eq_ignore_ascii_case(r"\\?\UNC\"))
        .unwrap_or(false)
    {
        return PathBuf::from(format!(r"\\{}", &raw[8..]));
    }
    if raw.len() > 4 && raw.starts_with(r"\\?\") {
        return PathBuf::from(&raw[4..]);
    }
    path
}

pub fn set_kernel_dir(dir: PathBuf) {
    let dir = strip_win_verbatim_prefix(dir);
    let resolved = resolve_binaries(&dir);
    let _ = KERNEL_DIR.set(dir);
    let _ = RESOLVED_BINS.set(resolved);
}

pub fn kernel_dir() -> Option<&'static PathBuf> {
    KERNEL_DIR.get()
}

pub fn invalidate_probe_cache() {
    if let Ok(mut g) = PROBE_CACHE.lock() {
        *g = None;
    }
}

pub fn cli_program() -> PathBuf {
    if let Some((cli, _)) = RESOLVED_BINS.get() {
        return cli.clone();
    }
    if let Some(dir) = kernel_dir() {
        return resolve_binaries(dir).0;
    }
    PathBuf::from("tailscale")
}

pub fn daemon_program() -> Option<PathBuf> {
    if let Some((_, daemon)) = RESOLVED_BINS.get() {
        return daemon.clone();
    }
    let dir = kernel_dir()?;
    resolve_binaries(dir).1
}

/// 所有同步系统命令必须经此构造，杜绝 Windows GUI 下弹出黑色控制台窗口。
pub fn hidden_std_command<S: AsRef<OsStr>>(program: S) -> StdCommand {
    let mut cmd = StdCommand::new(program);
    cmd.stdin(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// 所有异步子进程必须经此构造：隐藏窗口 + 丢弃时自动终止（防孤儿挂死进程）。
pub fn hidden_tokio_command<S: AsRef<OsStr>>(program: S) -> TokioCommand {
    let mut cmd = TokioCommand::new(program);
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

pub async fn run_cli_timeout(args: &[&str], timeout: Duration) -> Result<String, String> {
    let program = cli_program();
    let mut cmd = hidden_tokio_command(&program);
    cmd.args(args);

    let fut = cmd.output();
    let out = tokio::time::timeout(timeout, fut)
        .await
        .map_err(|_| {
            format!(
                "执行 tailscale {} 超时（>{} 秒）。请确认组网服务正常运行或网络未受阻塞。",
                args.first().copied().unwrap_or(""),
                timeout.as_secs()
            )
        })?
        .map_err(|e| {
            format!(
                "无法执行 {}：{e}。若刚安装，请用管理员权限重装一次，或在顶栏点击「启动」注册组网服务。",
                program.display()
            )
        })?;

    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        return Err(if !err.is_empty() {
            err
        } else if !stdout.is_empty() {
            stdout
        } else {
            format!(
                "tailscale {} 执行失败（退出码 {:?}）",
                args.join(" "),
                out.status.code()
            )
        });
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

pub fn extract_valid_status_json(stdout: &str) -> Option<&str> {
    let trimmed = stdout.trim();
    if trimmed.is_empty() {
        return None;
    }
    let v: serde_json::Value = serde_json::from_str(trimmed).ok()?;
    let state = v.get("BackendState").and_then(serde_json::Value::as_str)?;
    if state.is_empty() {
        return None;
    }
    Some(trimmed)
}

pub async fn run_cli_status_json(timeout: Duration) -> Result<String, String> {
    let program = cli_program();
    let mut cmd = hidden_tokio_command(&program);
    cmd.args(["status", "--json"]);

    let out = tokio::time::timeout(timeout, cmd.output())
        .await
        .map_err(|_| {
            format!(
                "执行 tailscale status --json 超时（>{} 秒）。请确认组网服务正常运行或网络未受阻塞。",
                timeout.as_secs()
            )
        })?
        .map_err(|e| {
            format!(
                "无法执行 {}：{e}。若刚安装，请用管理员权限重装一次，或在顶栏点击「启动」注册组网服务。",
                program.display()
            )
        })?;

    let stdout = String::from_utf8_lossy(&out.stdout).to_string();
    if out.status.success() {
        return Ok(stdout);
    }
    if let Some(valid) = extract_valid_status_json(&stdout) {
        return Ok(valid.to_string());
    }
    let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
    let stdout_trimmed = stdout.trim();
    Err(if !err.is_empty() {
        err
    } else if !stdout_trimmed.is_empty() {
        stdout_trimmed.to_string()
    } else {
        format!(
            "tailscale status --json 执行失败（退出码 {:?}）",
            out.status.code()
        )
    })
}

pub async fn run_cli_async(args: &[&str]) -> Result<String, String> {
    run_cli_timeout(args, DEFAULT_CLI_TIMEOUT).await
}

pub async fn probe() -> Result<String, String> {
    if let Ok(guard) = PROBE_CACHE.lock() {
        if let Some((at, res)) = guard.as_ref() {
            if at.elapsed() < Duration::from_secs(60) {
                return res.clone();
            }
        }
    }
    let res = match run_cli_timeout(&["version", "--short"], Duration::from_secs(4)).await {
        Ok(s) => Ok(s.trim().to_string()),
        Err(_) => run_cli_timeout(&["version"], Duration::from_secs(4))
            .await
            .map(|v| v.lines().next().unwrap_or("ok").trim().to_string()),
    };
    if let Ok(mut guard) = PROBE_CACHE.lock() {
        *guard = Some((Instant::now(), res.clone()));
    }
    res
}

pub async fn version() -> Result<String, String> {
    run_cli_timeout(&["version"], Duration::from_secs(5)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_windows_verbatim_prefixes() {
        assert_eq!(
            strip_win_verbatim_prefix(PathBuf::from(r"\\?\D:\Program Files\TailCN\kernel")),
            PathBuf::from(r"D:\Program Files\TailCN\kernel")
        );
        assert_eq!(
            strip_win_verbatim_prefix(PathBuf::from(r"\\?\UNC\server\share\kernel")),
            PathBuf::from(r"\\server\share\kernel")
        );
        assert_eq!(
            strip_win_verbatim_prefix(PathBuf::from(r"D:\Program Files\TailCN\kernel")),
            PathBuf::from(r"D:\Program Files\TailCN\kernel")
        );
    }

    #[test]
    fn accepts_valid_status_json_even_on_nonzero_exit() {
        let stopped = r#"{"BackendState":"Stopped","Self":{}}"#;
        assert_eq!(extract_valid_status_json(stopped), Some(stopped));
        assert!(extract_valid_status_json(r#"{"BackendState":""}"#).is_none());
        assert!(extract_valid_status_json("not json").is_none());
        assert!(extract_valid_status_json("   ").is_none());
    }
}

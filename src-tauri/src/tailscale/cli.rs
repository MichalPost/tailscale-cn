//! 统一无黑框（CREATE_NO_WINDOW）异步/同步进程执行器与版本缓存。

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
static PROBE_CACHE: Mutex<Option<(Instant, Result<String, String>)>> = Mutex::new(None);

pub fn set_kernel_dir(dir: PathBuf) {
    let _ = KERNEL_DIR.set(dir);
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
    if let Some(dir) = kernel_dir() {
        #[cfg(windows)]
        let bundled = dir.join("tailscale.exe");
        #[cfg(not(windows))]
        let bundled = dir.join("tailscale");
        if bundled.is_file() && bundled.metadata().map(|m| m.len() > 64).unwrap_or(false) {
            return bundled;
        }
    }
    PathBuf::from("tailscale")
}

pub fn daemon_program() -> Option<PathBuf> {
    let dir = kernel_dir()?;
    #[cfg(windows)]
    let bundled = dir.join("tailscaled.exe");
    #[cfg(not(windows))]
    let bundled = dir.join("tailscaled");
    if bundled.is_file() && bundled.metadata().map(|m| m.len() > 64).unwrap_or(false) {
        Some(bundled)
    } else {
        None
    }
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
            format!("tailscale {} 执行失败（退出码 {:?}）", args.join(" "), out.status.code())
        });
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

pub async fn run_cli_async(args: &[&str]) -> Result<String, String> {
    run_cli_timeout(args, DEFAULT_CLI_TIMEOUT).await
}

/// 同步 CLI 仅用于后台线程或极短回退调用。
pub fn run_cli_sync(args: &[&str]) -> Result<String, String> {
    let program = cli_program();
    let mut cmd = hidden_std_command(&program);
    cmd.args(args);
    let out = cmd.output().map_err(|e| {
        format!(
            "无法执行 {}：{e}。请在顶栏点击「启动」注册组网服务。",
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
            format!("tailscale {} 失败", args.join(" "))
        });
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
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

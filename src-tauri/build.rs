use std::fs;
use std::path::Path;
use std::process::Command;

const BSD_LICENSE_FALLBACK: &str = "\
BSD 3-Clause License — Tailscale Open Source Components

Copyright (c) Tailscale Inc & AUTHORS
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.
3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS \"AS IS\"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED.
";

fn resolve_git_sha() -> String {
    if let Ok(env_sha) = std::env::var("TAILCN_GIT_SHA") {
        let s = env_sha.trim();
        if !s.is_empty() {
            return s.chars().take(9).collect();
        }
    }
    if let Ok(gh_sha) = std::env::var("GITHUB_SHA") {
        let s = gh_sha.trim();
        if !s.is_empty() {
            return s.chars().take(9).collect();
        }
    }
    Command::new("git")
        .args(["rev-parse", "--short=9", "HEAD"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "local-dev".into())
}

fn main() {
    println!("cargo:rerun-if-changed=resources/kernel/VERSION.txt");
    println!("cargo:rerun-if-env-changed=TAILCN_GIT_SHA");
    println!("cargo:rerun-if-env-changed=TAILCN_BUILD_DATE");
    println!("cargo:rerun-if-env-changed=GITHUB_REPOSITORY");

    let kernel_dir = Path::new("resources/kernel");
    let license_file = kernel_dir.join("LICENSE-TAILSCALE.txt");
    if !license_file.exists() {
        let _ = fs::create_dir_all(kernel_dir);
        let _ = fs::write(&license_file, BSD_LICENSE_FALLBACK);
    }

    // Debug 构建（tauri dev / cargo test）缺少预置内核时自动补齐空占位文件，避免被 tauri-build 阻断；
    // 占位文件 <= 11 字节（cli.rs/kernel.rs 要求 > 64 字节才视为内嵌内核），不会影响真实内核构建或 Release 校验。
    if std::env::var("PROFILE").as_deref() == Ok("debug") {
        let _ = fs::create_dir_all(kernel_dir);
        for name in ["tailscale.exe", "tailscaled.exe", "wintun.dll"] {
            let p = kernel_dir.join(name);
            if !p.exists() {
                let _ = fs::write(&p, b"placeholder");
            }
        }
        let version_file = kernel_dir.join("VERSION.txt");
        if !version_file.exists() {
            let _ = fs::write(&version_file, "");
        }
    }

    let git_sha = resolve_git_sha();
    let build_date = std::env::var("TAILCN_BUILD_DATE")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "dev".into());
    let target = std::env::var("TARGET").unwrap_or_else(|_| std::env::consts::ARCH.into());
    let repo = std::env::var("GITHUB_REPOSITORY")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "MichalPost/tailscale-cn".into());

    println!("cargo:rustc-env=TAILCN_GIT_SHA={git_sha}");
    println!("cargo:rustc-env=TAILCN_BUILD_DATE={build_date}");
    println!("cargo:rustc-env=TAILCN_TARGET_TRIPLE={target}");
    println!("cargo:rustc-env=TAILCN_REPO_SLUG={repo}");

    tauri_build::build()
}

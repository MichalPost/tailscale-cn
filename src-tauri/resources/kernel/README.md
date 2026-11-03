# Bundled OSS kernel

Windows binaries (`tailscale.exe`, `tailscaled.exe`, `wintun.dll`) are **not** committed.

`scripts/prepare-windows-kernel.sh` fills this directory in order:

1. Reuse local files if `VERSION.txt` already matches `TAILSCALE_VERSION`
2. Download `tailcn-kernel-windows-amd64.zip` from GitHub Release tag `oss-kernel-v$VER`
3. Build from https://github.com/tailscale/tailscale (needs Go) — CI publishes the zip so later runs skip compile

Bump `TAILSCALE_VERSION` in `.github/workflows/windows-build.yml` (and the script default) when upgrading the official kernel.

#!/usr/bin/env bash
# Prepare open-source Tailscale Windows kernel into src-tauri/resources/kernel/
#
# Resolution order (only rebuild when the pinned official version changes):
#   1. Local files already match TAILSCALE_VERSION (and are valid >64KB MZ PE binaries)
#   2. Download versioned zip from GitHub Release tag oss-kernel-v$VER (gh CLI -> public curl fallback)
#   3. Cross-compile / build from source (CGO_ENABLED=0 GOOS=windows GOARCH=amd64)
#
# Set FORCE_WINDOWS_KERNEL=1 on Linux/macOS CI runners to cross-compile real Windows PE binaries.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/src-tauri/resources/kernel"
VER="${TAILSCALE_VERSION:-1.106.7}"
WINTUN_VER="${WINTUN_VERSION:-0.14.1}"
WINTUN_URL="https://www.wintun.net/builds/wintun-${WINTUN_VER}.zip"
WINTUN_SHA="07c256185d6ee3652e09fa55c0b673e2624b565e02c4b9091c79ca7d2f24ef51"
KERNEL_TAG="oss-kernel-v${VER}"
KERNEL_ASSET="tailcn-kernel-windows-amd64.zip"
REPO="${GITHUB_REPOSITORY:-MichalPost/tailscale-cn}"
SKIP_BUILD="${SKIP_BUILD:-0}"
FORCE_REBUILD="${FORCE_REBUILD_KERNEL:-0}"

to_native() {
  local p="$1"
  if command -v cygpath >/dev/null 2>&1; then
    cygpath -w "$p"
  else
    printf '%s' "$p"
  fi
}

write_ci_output() {
  local key="$1"
  local value="$2"
  if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
    echo "${key}=${value}" >>"$GITHUB_OUTPUT"
  fi
}

verify_sha256() {
  local file="$1"
  local expected="$2"
  if command -v sha256sum >/dev/null 2>&1; then
    echo "${expected}  ${file}" | sha256sum -c -
    return 0
  fi
  if command -v shasum >/dev/null 2>&1; then
    echo "${expected}  ${file}" | shasum -a 256 -c -
    return 0
  fi
  local py
  py="$(command -v python3 || command -v python || true)"
  if [[ -n "$py" ]]; then
    "$py" - "$(to_native "$file")" "$expected" <<'PY'
import hashlib, sys
h = hashlib.sha256(open(sys.argv[1], "rb").read()).hexdigest().lower()
if h != sys.argv[2].lower():
    sys.exit(f"SHA256 mismatch: expected {sys.argv[2]}, got {h}")
PY
    return 0
  fi
  echo "No SHA256 verification tool available" >&2
  return 1
}

write_bsd_license_notice() {
  cat >"$OUT/LICENSE-TAILSCALE.txt" <<'EOF'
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

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED.
EOF
}

is_valid_pe_binary() {
  local f="$1"
  [[ -s "$f" ]] || return 1
  local sz
  sz="$(wc -c <"$f" | tr -d '[:space:]')"
  [[ "$sz" -gt 65536 ]] || return 1
  local magic
  magic="$(dd if="$f" bs=1 count=2 2>/dev/null || true)"
  [[ "$magic" == "MZ" ]] || return 1
  return 0
}

kernel_ready() {
  [[ -f "$OUT/VERSION.txt" ]] || return 1
  [[ "$(tr -d '[:space:]' <"$OUT/VERSION.txt")" == "$VER" ]] || return 1
  for pe in tailscale.exe tailscaled.exe wintun.dll; do
    is_valid_pe_binary "$OUT/$pe" || return 1
  done
  return 0
}

mkdir -p "$OUT"

is_windows=0
case "$(uname -s 2>/dev/null || true)" in
  MINGW*|MSYS*|CYGWIN*) is_windows=1 ;;
esac
if [[ "${OS:-}" == "Windows_NT" ]]; then
  is_windows=1
fi

if [[ "$is_windows" != "1" && "${FORCE_WINDOWS_KERNEL:-}" != "1" ]]; then
  echo "Non-Windows host (without FORCE_WINDOWS_KERNEL=1): writing resource placeholders into $OUT"
  printf 'placeholder' >"$OUT/tailscale.exe"
  printf 'placeholder' >"$OUT/tailscaled.exe"
  printf 'placeholder' >"$OUT/wintun.dll"
  echo "$VER" >"$OUT/VERSION.txt"
  write_bsd_license_notice
  write_ci_output action placeholder
  exit 0
fi

echo "Preparing Tailscale embedded kernel v${VER} (Wintun ${WINTUN_VER}) → $OUT"

if [[ "$FORCE_REBUILD" != "1" ]] && kernel_ready; then
  [[ -f "$OUT/LICENSE-TAILSCALE.txt" ]] || write_bsd_license_notice
  echo "Kernel v${VER} already verified in local/cached directory — skipping download & compile."
  write_ci_output action local
  exit 0
fi

TMP="$(mktemp -d "${TMPDIR:-/tmp}/tailcn-kernel.XXXXXX")"
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT

extract_zip_portable() {
  local zip_path="$1"
  local dest_dir="$2"
  rm -rf "$dest_dir"
  mkdir -p "$dest_dir"
  if command -v unzip >/dev/null 2>&1; then
    unzip -q -o "$zip_path" -d "$dest_dir"
    return 0
  fi
  local py
  py="$(command -v python3 || command -v python || true)"
  if [[ -n "$py" ]]; then
    "$py" - "$(to_native "$zip_path")" "$(to_native "$dest_dir")" <<'PY'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1], "r") as zf:
    zf.extractall(sys.argv[2])
PY
    return 0
  fi
  if command -v tar >/dev/null 2>&1; then
    tar -xf "$zip_path" -C "$dest_dir"
    return 0
  fi
  return 1
}

download_kernel_release() {
  [[ "$FORCE_REBUILD" == "1" ]] && return 1
  local zip="$TMP/$KERNEL_ASSET"
  local native_tmp
  native_tmp="$(to_native "$TMP")"
  local url="https://github.com/${REPO}/releases/download/${KERNEL_TAG}/${KERNEL_ASSET}"
  echo "Checking persistent kernel release: ${REPO}@${KERNEL_TAG}"

  local downloaded=0
  if command -v gh >/dev/null 2>&1 && [[ -n "${GH_TOKEN:-}${GITHUB_TOKEN:-}" ]]; then
    if gh release download "$KERNEL_TAG" \
      --repo "$REPO" \
      --pattern "$KERNEL_ASSET" \
      --dir "$native_tmp" \
      --clobber; then
      downloaded=1
    fi
  fi

  if [[ "$downloaded" != "1" ]]; then
    if curl -fsSL --retry 2 --connect-timeout 10 "$url" -o "$zip" 2>/dev/null; then
      downloaded=1
    fi
  fi

  [[ "$downloaded" == "1" && -s "$zip" ]] || return 1

  local extract="$TMP/kernel-release"
  if ! extract_zip_portable "$zip" "$extract"; then
    echo "Failed to extract $KERNEL_ASSET" >&2
    return 1
  fi

  for f in tailscale.exe tailscaled.exe wintun.dll VERSION.txt; do
    local src
    src="$(find "$extract" -name "$f" | head -n 1 || true)"
    if [[ -z "$src" || ! -f "$src" ]]; then
      echo "Release zip missing $f" >&2
      return 1
    fi
    cp -f "$src" "$OUT/$f"
  done

  local lic
  lic="$(find "$extract" -name "LICENSE-TAILSCALE.txt" | head -n 1 || true)"
  if [[ -n "$lic" && -f "$lic" ]]; then
    cp -f "$lic" "$OUT/LICENSE-TAILSCALE.txt"
  else
    write_bsd_license_notice
  fi

  if ! kernel_ready; then
    echo "Downloaded kernel failed MZ PE/version check" >&2
    return 1
  fi
  echo "Reused prebuilt kernel v${VER} from Release ${KERNEL_TAG}"
  return 0
}

fetch_wintun() {
  echo "Downloading & verifying Wintun ${WINTUN_VER}"
  curl -fsSL --retry 3 "$WINTUN_URL" -o "$TMP/wintun.zip"
  verify_sha256 "$TMP/wintun.zip" "$WINTUN_SHA"

  local extract_dir="$TMP/wintun-extract"
  extract_zip_portable "$TMP/wintun.zip" "$extract_dir"

  local src_dll="$extract_dir/wintun/bin/amd64/wintun.dll"
  if [[ ! -f "$src_dll" ]]; then
    src_dll="$(find "$extract_dir" -path '*/amd64/wintun.dll' | head -n 1 || true)"
  fi
  if [[ -z "${src_dll:-}" || ! -f "$src_dll" ]]; then
    echo "amd64 wintun.dll not found after extract" >&2
    exit 1
  fi
  cp -f "$src_dll" "$OUT/wintun.dll"
  echo "wintun.dll verified ($(wc -c <"$OUT/wintun.dll" | tr -d '[:space:]') bytes)"
}

build_kernel() {
  if ! command -v go >/dev/null 2>&1; then
    echo "go toolchain is required to compile the open-source kernel" >&2
    exit 1
  fi

  local host_os host_arch
  host_os="$(go env GOHOSTOS)"
  host_arch="$(go env GOHOSTARCH)"

  local src="$TMP/tailscale"
  echo "Cloning upstream tailscale/tailscale v${VER} (shallow depth=1)"
  git clone --depth 1 --branch "v${VER}" https://github.com/tailscale/tailscale.git "$src"

  pushd "$src" >/dev/null
  local v_long="${VER}-tailcn"
  local v_short="${VER}"
  local v_git=""
  v_git="$(git rev-parse HEAD 2>/dev/null || true)"
  if [[ -n "$v_git" ]]; then
    v_long="${VER}-t${v_git:0:9}"
  fi

  if [[ -f ./cmd/mkversion/mkversion.go ]]; then
    local mk_out
    mk_out="$(CGO_ENABLED=0 GOOS="$host_os" GOARCH="$host_arch" go run ./cmd/mkversion 2>/dev/null || true)"
    if [[ -n "$mk_out" ]]; then
      eval "$mk_out" || true
      v_long="${VERSION_LONG:-$v_long}"
      v_short="${VERSION_SHORT:-$v_short}"
      v_git="${VERSION_GIT_HASH:-$v_git}"
    fi
  fi

  local ldflags="-s -w -X tailscale.com/version.longStamp=${v_long} -X tailscale.com/version.shortStamp=${v_short}"
  if [[ -n "$v_git" ]]; then
    ldflags="${ldflags} -X tailscale.com/version.gitCommitStamp=${v_git}"
  fi

  echo "Cross-compiling tailscale.exe & tailscaled.exe in parallel (GOOS=windows GOARCH=amd64 version=${v_long})"
  CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go mod download

  (
    CGO_ENABLED=0 GOOS=windows GOARCH=amd64 \
      go build -trimpath -tags ts_include_cli -ldflags "$ldflags" -o "$OUT/tailscale.exe" ./cmd/tailscale || \
    CGO_ENABLED=0 GOOS=windows GOARCH=amd64 \
      go build -trimpath -ldflags "$ldflags" -o "$OUT/tailscale.exe" ./cmd/tailscale
  ) &
  local pid_cli=$!

  CGO_ENABLED=0 GOOS=windows GOARCH=amd64 \
    go build -trimpath -ldflags "$ldflags" -o "$OUT/tailscaled.exe" ./cmd/tailscaled &
  local pid_daemon=$!

  wait "$pid_cli"
  wait "$pid_daemon"

  if [[ -f ./LICENSE ]]; then
    cp -f ./LICENSE "$OUT/LICENSE-TAILSCALE.txt"
  else
    write_bsd_license_notice
  fi
  popd >/dev/null

  fetch_wintun
  echo "$VER" >"$OUT/VERSION.txt"
}

if download_kernel_release; then
  write_ci_output action download
  ls -la "$OUT"
  exit 0
fi

if [[ "$SKIP_BUILD" == "1" ]]; then
  echo "Kernel v${VER} not yet cached in GitHub Release ${KERNEL_TAG}; compile required."
  write_ci_output action need_build
  exit 2
fi

build_kernel

if ! kernel_ready; then
  echo "Built kernel failed MZ PE / version sanity check" >&2
  exit 1
fi

write_ci_output action build
ls -la "$OUT"
echo "Kernel v${VER} build complete."

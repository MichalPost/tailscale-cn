#!/usr/bin/env bash
# Prepare open-source Tailscale Windows kernel into src-tauri/resources/kernel/
#
# Resolution order (only rebuild when the pinned official version changes):
#   1. Local files already match TAILSCALE_VERSION
#   2. Download versioned zip from GitHub Release tag oss-kernel-v$VER
#   3. Build from source (requires Go) — CI then publishes the zip for next runs
#
# On non-Windows hosts, writes tiny placeholders so Tauri resource paths resolve.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/src-tauri/resources/kernel"
VER="${TAILSCALE_VERSION:-1.104.5}"
WINTUN_VER="${WINTUN_VERSION:-0.14.1}"
WINTUN_URL="https://www.wintun.net/builds/wintun-${WINTUN_VER}.zip"
WINTUN_SHA="07c256185d6ee3652e09fa55c0b673e2624b565e02c4b9091c79ca7d2f24ef51"
KERNEL_TAG="oss-kernel-v${VER}"
KERNEL_ASSET="tailcn-kernel-windows-amd64.zip"
REPO="${GITHUB_REPOSITORY:-MichalPost/tailscale-cn}"
# Set SKIP_BUILD=1 to only reuse/download (exit 2 if a compile is required).
SKIP_BUILD="${SKIP_BUILD:-0}"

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

kernel_ready() {
  [[ -s "$OUT/tailscale.exe" && -s "$OUT/tailscaled.exe" && -s "$OUT/wintun.dll" && -f "$OUT/VERSION.txt" ]] \
    && [[ "$(tr -d '[:space:]' <"$OUT/VERSION.txt")" == "$VER" ]]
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
  echo "Non-Windows host: writing resource placeholders into $OUT"
  printf 'placeholder' >"$OUT/tailscale.exe"
  printf 'placeholder' >"$OUT/tailscaled.exe"
  printf 'placeholder' >"$OUT/wintun.dll"
  echo "$VER" >"$OUT/VERSION.txt"
  write_ci_output action placeholder
  exit 0
fi

echo "Preparing Tailscale OSS kernel v${VER} → $OUT"

if kernel_ready; then
  echo "Kernel v${VER} already present — skip clone/build"
  write_ci_output action local
  exit 0
fi

TMP="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/tailcn-kernel-$$"
mkdir -p "$TMP"
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT

download_kernel_release() {
  local zip="$TMP/$KERNEL_ASSET"
  local url="https://github.com/${REPO}/releases/download/${KERNEL_TAG}/${KERNEL_ASSET}"
  echo "Trying persistent kernel release: $url"

  if command -v gh >/dev/null 2>&1; then
    if gh release download "$KERNEL_TAG" \
      --repo "$REPO" \
      --pattern "$KERNEL_ASSET" \
      --dir "$TMP" \
      --clobber 2>/dev/null; then
      :
    else
      return 1
    fi
  else
    if ! curl -fsSL "$url" -o "$zip"; then
      return 1
    fi
  fi

  if [[ ! -f "$zip" ]]; then
    zip="$(find "$TMP" -maxdepth 1 -name "$KERNEL_ASSET" | head -n 1 || true)"
  fi
  [[ -n "${zip:-}" && -f "$zip" ]] || return 1

  local extract="$TMP/kernel-release"
  rm -rf "$extract"
  mkdir -p "$extract"
  if command -v unzip >/dev/null 2>&1; then
    unzip -o "$zip" -d "$extract"
  elif command -v tar >/dev/null 2>&1; then
    tar -xf "$zip" -C "$extract"
  else
    echo "Need unzip or tar to extract $KERNEL_ASSET" >&2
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

  if ! kernel_ready; then
    echo "Downloaded kernel failed version/sanity check" >&2
    return 1
  fi
  echo "Reused kernel v${VER} from Release ${KERNEL_TAG}"
  return 0
}

fetch_wintun() {
  echo "Downloading wintun ${WINTUN_VER}"
  curl -fsSL "$WINTUN_URL" -o "$TMP/wintun.zip"
  if command -v sha256sum >/dev/null 2>&1; then
    echo "${WINTUN_SHA}  $TMP/wintun.zip" | sha256sum -c -
  elif command -v shasum >/dev/null 2>&1; then
    echo "${WINTUN_SHA}  $TMP/wintun.zip" | shasum -a 256 -c -
  fi

  local member="wintun/bin/amd64/wintun.dll"
  local extract_dir="$TMP/wintun-extract"
  rm -rf "$extract_dir"
  mkdir -p "$extract_dir"

  local extracted=0
  if command -v unzip >/dev/null 2>&1; then
    unzip -o "$TMP/wintun.zip" "$member" -d "$extract_dir"
    extracted=1
  elif command -v tar >/dev/null 2>&1 && tar -tf "$TMP/wintun.zip" >/dev/null 2>&1; then
    tar -xf "$TMP/wintun.zip" -C "$extract_dir" "$member"
    extracted=1
  elif command -v powershell.exe >/dev/null 2>&1 || command -v powershell >/dev/null 2>&1; then
    local ps zip_win dest_win
    ps="$(command -v powershell.exe || command -v powershell)"
    zip_win="$(to_native "$TMP/wintun.zip")"
    dest_win="$(to_native "$extract_dir")"
    "$ps" -NoProfile -Command \
      "Expand-Archive -LiteralPath '$zip_win' -DestinationPath '$dest_win' -Force"
    extracted=1
  else
    local python_bin
    python_bin="$(command -v python3 || command -v python || true)"
    if [[ -z "$python_bin" ]]; then
      echo "Need unzip, tar, powershell, or python to extract wintun.dll" >&2
      exit 1
    fi
    local zip_win dest_win out_win
    zip_win="$(to_native "$TMP/wintun.zip")"
    dest_win="$(to_native "$extract_dir")"
    out_win="$(to_native "$OUT/wintun.dll")"
    "$python_bin" - <<PY
import zipfile
from pathlib import Path
z = zipfile.ZipFile(r"""$zip_win""")
src = r"""$member"""
dest_root = Path(r"""$dest_win""")
dest_root.mkdir(parents=True, exist_ok=True)
z.extract(src, dest_root)
out = Path(r"""$out_win""")
out.parent.mkdir(parents=True, exist_ok=True)
out.write_bytes((dest_root / src).read_bytes())
print("wintun.dll ready", out, out.stat().st_size)
PY
    return 0
  fi

  local src_dll="$extract_dir/$member"
  if [[ ! -f "$src_dll" ]]; then
    src_dll="$(find "$extract_dir" -name 'wintun.dll' | head -n 1 || true)"
  fi
  if [[ -z "${src_dll:-}" || ! -f "$src_dll" ]]; then
    echo "wintun.dll not found after extract under $extract_dir" >&2
    find "$extract_dir" -type f 2>/dev/null | head -50 >&2 || true
    exit 1
  fi
  cp -f "$src_dll" "$OUT/wintun.dll"
  echo "wintun.dll ready $(wc -c <"$OUT/wintun.dll") bytes"
}

build_kernel() {
  if ! command -v go >/dev/null 2>&1; then
    echo "go is required to build the open-source kernel" >&2
    exit 1
  fi

  local src="$TMP/tailscale"
  echo "Building from source: tailscale v${VER}"
  if [[ ! -d "$src/.git" ]]; then
    git clone --depth 1 --branch "v${VER}" https://github.com/tailscale/tailscale.git "$src"
  fi

  pushd "$src" >/dev/null
  export CGO_ENABLED=0
  if [[ -x ./build_dist.sh ]]; then
    ./build_dist.sh -o "$OUT/tailscale.exe" tailscale.com/cmd/tailscale
    ./build_dist.sh -o "$OUT/tailscaled.exe" tailscale.com/cmd/tailscaled
  else
    go build -o "$OUT/tailscale.exe" ./cmd/tailscale
    go build -o "$OUT/tailscaled.exe" ./cmd/tailscaled
  fi
  popd >/dev/null

  fetch_wintun
  echo "$VER" >"$OUT/VERSION.txt"
}

if download_kernel_release; then
  write_ci_output action download
  ls -la "$OUT"
  echo "Kernel prepare done (download)."
  exit 0
fi

if [[ "$SKIP_BUILD" == "1" ]]; then
  echo "No reusable kernel for v${VER}; compile required (SKIP_BUILD=1)" >&2
  write_ci_output action need_build
  exit 2
fi

build_kernel

if ! kernel_ready; then
  echo "Built kernel failed sanity check" >&2
  for f in tailscale.exe tailscaled.exe wintun.dll; do
    if [[ ! -s "$OUT/$f" ]]; then
      echo "missing or empty: $OUT/$f" >&2
    fi
  done
  exit 1
fi

write_ci_output action build
ls -la "$OUT"
echo "Kernel prepare done (built). Publish ${KERNEL_TAG}/${KERNEL_ASSET} so future CI skips compile."

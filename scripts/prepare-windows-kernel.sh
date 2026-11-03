#!/usr/bin/env bash
# Build/fetch open-source Tailscale Windows kernel into src-tauri/resources/kernel/
# Used by CI before `tauri build`. On non-Windows hosts, writes tiny placeholders so
# the Tauri resource list resolves (binaries are only useful on Windows).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/src-tauri/resources/kernel"
VER="${TAILSCALE_VERSION:-1.104.5}"
WINTUN_VER="${WINTUN_VERSION:-0.14.1}"
WINTUN_URL="https://www.wintun.net/builds/wintun-${WINTUN_VER}.zip"
WINTUN_SHA="07c256185d6ee3652e09fa55c0b673e2624b565e02c4b9091c79ca7d2f24ef51"

# Git Bash/MSYS `pwd` yields /d/a/... which native Win32 tools (Python, some unzip)
# mis-handle as \d\a\.... Prefer a real Windows path when cygpath exists.
to_native() {
  local p="$1"
  if command -v cygpath >/dev/null 2>&1; then
    cygpath -w "$p"
  else
    printf '%s' "$p"
  fi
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
  exit 0
fi

echo "Preparing Tailscale OSS kernel v${VER} → $OUT"
echo "Native OUT=$(to_native "$OUT")"

TMP="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/tailcn-kernel-$$"
# Normalize TMP as well (RUNNER_TEMP on GHA Windows is already Win32-ish; keep bash-usable).
mkdir -p "$TMP"
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT

if ! command -v go >/dev/null 2>&1; then
  echo "go is required to build the open-source kernel" >&2
  exit 1
fi

SRC="$TMP/tailscale"
if [[ ! -d "$SRC/.git" ]]; then
  git clone --depth 1 --branch "v${VER}" https://github.com/tailscale/tailscale.git "$SRC"
fi

pushd "$SRC" >/dev/null
export CGO_ENABLED=0
# Prefer build_dist.sh for version stamps; fall back to go build.
if [[ -x ./build_dist.sh ]]; then
  ./build_dist.sh -o "$OUT/tailscale.exe" tailscale.com/cmd/tailscale
  ./build_dist.sh -o "$OUT/tailscaled.exe" tailscale.com/cmd/tailscaled
else
  go build -o "$OUT/tailscale.exe" ./cmd/tailscale
  go build -o "$OUT/tailscaled.exe" ./cmd/tailscaled
fi
popd >/dev/null

echo "Downloading wintun ${WINTUN_VER}"
curl -fsSL "$WINTUN_URL" -o "$TMP/wintun.zip"
if command -v sha256sum >/dev/null 2>&1; then
  echo "${WINTUN_SHA}  $TMP/wintun.zip" | sha256sum -c -
elif command -v shasum >/dev/null 2>&1; then
  echo "${WINTUN_SHA}  $TMP/wintun.zip" | shasum -a 256 -c -
fi

# Extract wintun.dll without Python pathlib (breaks on MSYS /d/... paths).
WINTUN_MEMBER="wintun/bin/amd64/wintun.dll"
EXTRACT_DIR="$TMP/wintun-extract"
rm -rf "$EXTRACT_DIR"
mkdir -p "$EXTRACT_DIR"

extracted=0
if command -v unzip >/dev/null 2>&1; then
  unzip -o "$TMP/wintun.zip" "$WINTUN_MEMBER" -d "$EXTRACT_DIR"
  extracted=1
elif command -v tar >/dev/null 2>&1 && tar -tf "$TMP/wintun.zip" >/dev/null 2>&1; then
  # bsdtar / GNU tar with zip support
  tar -xf "$TMP/wintun.zip" -C "$EXTRACT_DIR" "$WINTUN_MEMBER"
  extracted=1
elif command -v powershell.exe >/dev/null 2>&1 || command -v powershell >/dev/null 2>&1; then
  PS="$(command -v powershell.exe || command -v powershell)"
  ZIP_WIN="$(to_native "$TMP/wintun.zip")"
  DEST_WIN="$(to_native "$EXTRACT_DIR")"
  "$PS" -NoProfile -Command \
    "Expand-Archive -LiteralPath '$ZIP_WIN' -DestinationPath '$DEST_WIN' -Force"
  extracted=1
else
  # Last resort: Python with explicit Win32 paths via cygpath
  PYTHON_BIN="$(command -v python3 || command -v python || true)"
  if [[ -z "$PYTHON_BIN" ]]; then
    echo "Need unzip, tar, powershell, or python to extract wintun.dll" >&2
    exit 1
  fi
  ZIP_WIN="$(to_native "$TMP/wintun.zip")"
  DEST_WIN="$(to_native "$EXTRACT_DIR")"
  OUT_WIN="$(to_native "$OUT/wintun.dll")"
  "$PYTHON_BIN" - <<PY
import zipfile
from pathlib import Path
z = zipfile.ZipFile(r"""$ZIP_WIN""")
src = r"""$WINTUN_MEMBER"""
dest_root = Path(r"""$DEST_WIN""")
dest_root.mkdir(parents=True, exist_ok=True)
z.extract(src, dest_root)
out = Path(r"""$OUT_WIN""")
out.parent.mkdir(parents=True, exist_ok=True)
out.write_bytes((dest_root / src).read_bytes())
print("wintun.dll ready", out, out.stat().st_size)
PY
  extracted=2
fi

if [[ "$extracted" != "2" ]]; then
  SRC_DLL="$EXTRACT_DIR/$WINTUN_MEMBER"
  if [[ ! -f "$SRC_DLL" ]]; then
    # PowerShell Expand-Archive may flatten differently; search for it.
    SRC_DLL="$(find "$EXTRACT_DIR" -name 'wintun.dll' | head -n 1 || true)"
  fi
  if [[ -z "${SRC_DLL:-}" || ! -f "$SRC_DLL" ]]; then
    echo "wintun.dll not found after extract under $EXTRACT_DIR" >&2
    find "$EXTRACT_DIR" -type f 2>/dev/null | head -50 >&2 || true
    exit 1
  fi
  cp -f "$SRC_DLL" "$OUT/wintun.dll"
  echo "wintun.dll ready $(wc -c <"$OUT/wintun.dll") bytes"
fi

echo "$VER" >"$OUT/VERSION.txt"
ls -la "$OUT"
# Sanity: real PE binaries, not placeholders
for f in tailscale.exe tailscaled.exe wintun.dll; do
  if [[ ! -s "$OUT/$f" ]]; then
    echo "missing or empty: $OUT/$f" >&2
    exit 1
  fi
done
echo "Kernel prepare done."

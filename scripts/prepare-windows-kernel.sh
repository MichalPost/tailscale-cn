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

TMP="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/tailcn-kernel-$$"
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
PYTHON_BIN="$(command -v python3 || command -v python || true)"
if [[ -z "$PYTHON_BIN" ]]; then
  echo "python is required to extract wintun.dll" >&2
  exit 1
fi
"$PYTHON_BIN" - <<PY
import zipfile
from pathlib import Path
z = zipfile.ZipFile(r"$TMP/wintun.zip")
src = "wintun/bin/amd64/wintun.dll"
z.extract(src, r"$TMP")
out = Path(r"$OUT") / "wintun.dll"
out.write_bytes(Path(r"$TMP", src).read_bytes())
print("wintun.dll ready", out.stat().st_size)
PY

echo "$VER" >"$OUT/VERSION.txt"
ls -la "$OUT"
echo "Kernel prepare done."

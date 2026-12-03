#!/bin/bash
# Cloud sessions: get rustudio built and running with its MCP server on, so
# the `rustudio` server in .mcp.json (the `rustudio mcp` stdio bridge) has a
# window to drive. The window and the bridge share the token in rustudio's
# MCP settings file, so no token lives in the repository.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}"

# System packages: the build's (as in .github/workflows/ci.yml), a software
# Vulkan driver (no GPU here), X11 libraries winit loads, and a virtual screen.
missing=()
for p in pkg-config libasound2-dev libudev-dev mesa-vulkan-drivers libxkbcommon-x11-0 libxcursor1 libxi6 libxrandr2 xvfb; do
  dpkg -s "$p" >/dev/null 2>&1 || missing+=("$p")
done
if [ ${#missing[@]} -gt 0 ]; then
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends "${missing[@]}"
fi

# Build only when there is no binary yet; cargo build --release refreshes it.
bin=target/release/rustudio
if [ ! -x "$bin" ]; then
  cargo build --release
fi

# A virtual screen, then one rustudio window with MCP on its default port,
# detached so it outlives this hook. Skipped when one already answers.
log_dir="${HOME}/.cache/rustudio"
mkdir -p "$log_dir"
if ! pgrep -x Xvfb >/dev/null; then
  setsid nohup Xvfb :99 -screen 0 1600x900x24 >"$log_dir/xvfb.log" 2>&1 < /dev/null &
  sleep 1
fi
code=$(curl -s -m 2 -o /dev/null -w '%{http_code}' http://127.0.0.1:44755/mcp || true)
if [ "$code" = "000" ] || [ -z "$code" ]; then
  # --window makes a run skip saved settings; RUSTUDIO_MCP_SETTINGS points
  # it back at the file `rustudio mcp` reads, so both use the same token.
  DISPLAY=:99 RUSTUDIO_NO_DIALOG=1 RUSTUDIO_MCP=44755 \
    RUSTUDIO_MCP_SETTINGS="${XDG_CONFIG_HOME:-$HOME/.config}/rustudio/mcp.json" \
    setsid nohup "$PWD/$bin" --window 1600x900 >"$log_dir/window.log" 2>&1 < /dev/null &
fi

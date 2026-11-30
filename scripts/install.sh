#!/usr/bin/env bash
set -euo pipefail

PLUGIN_NAME="usage-pulse"
DISPLAY_NAME="Usage Pulse"
RELEASE_ZIP_URL="https://github.com/IIIZHTIII/usage-pulse/releases/latest/download/usage-pulse-plugin.zip"
DST_ROOT="$HOME/.gemini/config/plugins"
DST_DIR="$DST_ROOT/$PLUGIN_NAME"

echo ""
echo "================================================"
echo "  Antigravity Plugin Installer: $DISPLAY_NAME"
echo "================================================"
echo ""

if command -v node >/dev/null 2>&1; then
  echo "[OK] Detected Node.js $(node -v)"
else
  echo "[WARN] Node.js not found. Please install Node.js >= 22.5 (Node 24 LTS recommended)."
fi

mkdir -p "$DST_ROOT"

SCRIPT_DIR=""
if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fi
REPO_ROOT=""
if [ -n "$SCRIPT_DIR" ]; then
  REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
fi

if [ -n "$SCRIPT_DIR" ] && [ -f "$SCRIPT_DIR/$PLUGIN_NAME/plugin.json" ]; then
  rm -rf "$DST_DIR"
  cp -R "$SCRIPT_DIR/$PLUGIN_NAME" "$DST_DIR"
  echo "[OK] Installed from local release bundle -> $DST_DIR"
elif [ -n "$REPO_ROOT" ] && [ -f "$REPO_ROOT/plugin.json" ] && [ -f "$REPO_ROOT/server/index.mjs" ]; then
  rm -rf "$DST_DIR"
  mkdir -p "$DST_DIR/server" "$DST_DIR/ui"
  cp "$REPO_ROOT/plugin.json" "$DST_DIR/plugin.json"
  cp "$REPO_ROOT/mcp_config.json" "$DST_DIR/mcp_config.json"
  cp -R "$REPO_ROOT/assets" "$DST_DIR/assets"
  cp -R "$REPO_ROOT/skills" "$DST_DIR/skills"
  cp "$REPO_ROOT/ui/app.html" "$DST_DIR/ui/app.html"
  cp "$REPO_ROOT/server/index.mjs" "$DST_DIR/server/index.mjs"


  echo "[OK] Installed from local repository -> $DST_DIR"
else
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "$TMP_DIR"' EXIT
  echo "[INFO] Downloading latest release: $RELEASE_ZIP_URL"
  curl -fsSL "$RELEASE_ZIP_URL" -o "$TMP_DIR/$PLUGIN_NAME-plugin.zip"
  unzip -qo "$TMP_DIR/$PLUGIN_NAME-plugin.zip" -d "$TMP_DIR/extracted"
  if [ ! -f "$TMP_DIR/extracted/$PLUGIN_NAME/plugin.json" ]; then
    echo "[ERROR] Invalid release archive: missing $PLUGIN_NAME/plugin.json" >&2
    exit 1
  fi
  rm -rf "$DST_DIR"
  cp -R "$TMP_DIR/extracted/$PLUGIN_NAME" "$DST_DIR"
  echo "[OK] Installed $DISPLAY_NAME -> $DST_DIR"
fi

echo ""
echo "Done! Open or restart Antigravity, enable $DISPLAY_NAME in Plugins / Customizations, and launch it from the side pane."
echo ""

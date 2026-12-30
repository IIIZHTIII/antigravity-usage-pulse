# Usage Pulse

> [!IMPORTANT]
> **This repository has moved into the unified monorepo [`IIIZHTIII/antigravity-orbit`](https://github.com/IIIZHTIII/antigravity-orbit)** (hosting `memory-atlas`, `context-ring`, `usage-pulse`, `codex-bridge`, plus local ONNX & Codex shared-memory companions, with selective single-plugin install). This standalone repo is archived read-only to preserve existing links.

> [简体中文 README](README.md) · Zero-dependency native plugin for **Google Antigravity** (prebuilt bundles + full TypeScript / React source)

A minimalist GitHub-style monthly activity heatmap plugin for Google Antigravity. Incrementally indexes your local sessions via built-in SQLite to visualize daily token consumption, uncached net usage, output volume, cache hit rate, 24-hour rhythm, and model distribution.

## Features

- **GitHub-Style Heatmap Calendar**: Browse by calendar year or rolling 365-day window and click any day to inspect session details.
- **Comprehensive Token Metrics**: Displays total tokens, uncached net input, output tokens, cache hit rate, and active streaks.
- **Model Breakdown & 24h Rhythm**: Compare token share across models and see your hourly activity distribution.
- **Fast Incremental SQLite Index**: Uses built-in `node:sqlite` for incremental parsing and near-instant warm refreshes.

## Requirements

- **Google Antigravity** Desktop (2.0+)
- **Node.js ≥ 22.5** (Node 24 LTS recommended; uses built-in `node:sqlite` with zero native addons)

## Quick Install (Prebuilt, No Compilation Required)

### Option 1: One-Line Installer (Recommended)

**Windows (PowerShell)**
```powershell
irm https://raw.githubusercontent.com/IIIZHTIII/usage-pulse/main/scripts/install.ps1 | iex
```

**macOS / Linux**
```bash
curl -fsSL https://raw.githubusercontent.com/IIIZHTIII/usage-pulse/main/scripts/install.sh | bash
```

### Option 2: Download Release ZIP

1. Download `usage-pulse-plugin.zip` from [Latest Release](https://github.com/IIIZHTIII/usage-pulse/releases/latest) and extract it.
2. On Windows, double-click **`一键安装_Windows.bat`** (or run `./install.ps1`). On macOS / Linux, run `bash ./install.sh`.
3. Alternatively, copy the extracted `usage-pulse/` folder into `~/.gemini/config/plugins/usage-pulse`.

### Option 3: Direct Git Clone (Prebuilt bundles are included at repo root)

```bash
git clone https://github.com/IIIZHTIII/usage-pulse.git ~/.gemini/config/plugins/usage-pulse
```

Open or restart Antigravity, ensure the plugin is enabled under **Plugins / Customizations**, and launch it from the **side pane `+` button**, the **sidebar**, or by typing `/usage-pulse`.

## Build from Source

```bash
git clone https://github.com/IIIZHTIII/usage-pulse.git
cd usage-pulse
npm install
npm run typecheck
npm run build      # Rebuilds and syncs ui/app.html and server/index.mjs
npm run verify     # Runs self-contained MCP smoke tests in a temporary directory
npm run deploy     # Deploys clean runtime files to ~/.gemini/config/plugins/usage-pulse
```

## Privacy & Local Storage

- All data stays locally under `~/.gemini/antigravity/plugin_data/`. Nothing is sent to external servers.
- Performs local read-only scanning of Antigravity logs with aggregated SQLite caching and zero network calls.

## Companion Antigravity Plugins

- **[Context Ring](https://github.com/IIIZHTIII/context-ring)**: Minimalist context-window gauge & 0-token compaction reminder hook
- **[Memory Atlas](https://github.com/IIIZHTIII/memory-atlas)**: Local SQLite long-term memory with 3D Neural Brain & 2D Knowledge Graph

## License

[MIT](LICENSE) © 2026 IIIZHTIII

# Usage Pulse · 用量日历

> [!IMPORTANT]
> **仓库已合并升级至统一套件 [`IIIZHTIII/antigravity-orbit`](https://github.com/IIIZHTIII/antigravity-orbit)**（含 `memory-atlas`、`context-ring`、`usage-pulse`、`codex-bridge` 及本地 ONNX / Codex 共库伴侣，支持单插件按需选装与全家桶安装）。本独立仓库已归档为只读留存历史版本，后续更新请前往新主库！

> [English README](README.en.md) · 面向 **Google Antigravity** 的零依赖免编译原生插件（含完整 TypeScript / React 开源源码）

极简 GitHub 风格月度格子热力图插件，增量扫描本机 Antigravity 对话记录，一眼看清每日 Token 总消耗、去缓存净用量、输出量、缓存命中率、24 小时活跃节律与各模型占比。

## 核心特性

- **GitHub 风格月度格子热力图**：支持按自然年或滚动 365 天查看，点击任意日期下钻当天会话明细。
- **真实用量指标拆解**：同时呈现总 Token、去缓存净用量、输出量、缓存命中率与连续活跃天数。
- **模型分布与 24 小时节律**：直观对比各个模型的调用占比及个人全天编码高峰时段。
- **增量 SQLite 缓存**：基于 Node.js 原生 `node:sqlite` 增量解析本地会话，热启动毫秒级响应。

## 环境要求

- **Google Antigravity** 桌面客户端（2.0+）
- **Node.js ≥ 22.5**（推荐 Node 24 LTS；内置 `node:sqlite`，无需任何 C++ 编译依赖）

## 快速安装（免编译）

### 方式一：一行命令自动安装（最推荐）

**Windows (PowerShell)**
```powershell
irm https://raw.githubusercontent.com/IIIZHTIII/usage-pulse/main/scripts/install.ps1 | iex
```

**macOS / Linux**
```bash
curl -fsSL https://raw.githubusercontent.com/IIIZHTIII/usage-pulse/main/scripts/install.sh | bash
```

### 方式二：下载 Release 成品压缩包

1. 前往本仓库 [Releases](https://github.com/IIIZHTIII/usage-pulse/releases/latest) 下载 `usage-pulse-plugin.zip` 并解压。
2. Windows 直接双击 **`一键安装_Windows.bat`**；macOS / Linux 运行 `bash ./install.sh`。
3. 也可手动将解压出的 `usage-pulse` 目录复制到 `~/.gemini/config/plugins/usage-pulse`。

### 方式三：Git 克隆直装（本仓库根目录已内置零依赖成品）

```bash
git clone https://github.com/IIIZHTIII/usage-pulse.git ~/.gemini/config/plugins/usage-pulse
```

安装完成后，打开或重启 Antigravity，在左侧 **Plugins / Customizations** 确认已启用，即可从**右侧边栏 `+` 号**、**左侧导航栏**或输入 `/usage-pulse` 随时唤起。

## 从源码构建（开发者）

```bash
git clone https://github.com/IIIZHTIII/usage-pulse.git
cd usage-pulse
npm install
npm run typecheck
npm run build      # 自动重新编译并同步 ui/app.html 与 server/index.mjs
npm run verify     # 在临时目录运行独立 MCP 冒烟测试
npm run deploy     # 部署精简运行文件到 ~/.gemini/config/plugins/usage-pulse
```

## 隐私与本地数据

- 所有统计与状态均保存在本地 `~/.gemini/antigravity/plugin_data/`，**不上传任何外部服务器**。
- 仅在本地只读扫描 Antigravity 会话日志并缓存聚合统计到本机 SQLite，零网络请求。

## 同系列 Antigravity 极简插件

- **[Context Ring 上下文圆环](https://github.com/IIIZHTIII/context-ring)**：实时上下文水位圆环 + 0-Token 过线自动提醒钩子
- **[Memory Atlas 记忆星图](https://github.com/IIIZHTIII/memory-atlas)**：本地 SQLite 长期记忆 + 3D 玻璃神经脑图 / 2D 知识图谱

## License

[MIT](LICENSE) © 2026 IIIZHTIII

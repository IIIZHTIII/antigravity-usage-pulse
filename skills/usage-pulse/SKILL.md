---
name: usage-pulse
description: 打开极简 GitHub 风格月度格子用量日历（Usage Pulse），查看 Antigravity 本地每日 Token 消耗、去缓存净用量、输出量、缓存命中率与模型分布。Use when the user invokes /usage-pulse or asks to view token usage, activity heatmap, or model consumption stats.
---

# Usage Pulse 用量日历 (`/usage-pulse`)

1. 当用户调用 `/usage-pulse` 或要求查看用量日历、每月格子热力图、Token 消耗统计时，直接调用 `open_usage_calendar`（可选传 `year` 或 `rolling: true`）。
2. 若用户仅在文字里快速询问用量数字而无需打开面板，调用 `usage_summary` 返回精简汇总。
3. 提醒用户也可随时从客户端**左侧主导航栏「用量日历」**或**右侧边栏 `+` 菜单**一键打开。

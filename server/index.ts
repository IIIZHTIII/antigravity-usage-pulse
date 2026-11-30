import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { UsageScanner } from './scanner.js';
import type { UsageRange } from '../shared/types.js';

const APP_URI = 'ui://usage-pulse/app.html';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseArgs(argv: string[]): { dataDir: string; htmlPath: string } {
  let dataDir =
    process.env.PLUGIN_DATA ||
    path.join(os.homedir(), '.gemini', 'antigravity', 'plugin_data', 'usage-pulse');
  let htmlPath =
    process.env.USAGE_PULSE_HTML ||
    path.resolve(__dirname, '..', 'ui', 'app.html');

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--data-dir=')) dataDir = a.slice('--data-dir='.length);
    else if (a === '--data-dir' && argv[i + 1]) dataDir = argv[++i];
    else if (a.startsWith('--html=')) htmlPath = a.slice('--html='.length);
    else if (a === '--html' && argv[i + 1]) htmlPath = argv[++i];
  }
  return { dataDir, htmlPath };
}

function fmtTokens(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(n);
}

const { dataDir, htmlPath } = parseArgs(process.argv.slice(2));
const scanner = new UsageScanner(dataDir);

function loadAppHtml(): string {
  const candidates = [
    htmlPath,
    path.resolve(__dirname, '..', 'ui', 'index.html'),
    path.resolve(__dirname, '..', 'dist', 'ui', 'index.html'),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return fs.readFileSync(p, 'utf-8');
  }
  return '<!doctype html><html><body><h2>Usage Pulse UI missing</h2></body></html>';
}

const server = new Server(
  { name: 'usage-pulse', version: '1.0.0' },
  { capabilities: { tools: {}, resources: {} } }
);

const TOOLS = [
  {
    name: 'open_usage_calendar',
    title: '用量日历',
    description:
      '打开极简 GitHub 风格用量日历（默认近 30 天大格矩阵，可切近 90 天与全年），展示每日 Token 消耗、缓存命中率、活跃连续天数、模型分布与单日 24h 节律。',
    inputSchema: {
      type: 'object',
      properties: {
        range: {
          type: ['string', 'number'],
          description: '可选范围："30d"（默认近 30 天）、"90d"、"rolling"（近 12 月）或具体年份如 2026',
        },
      },
    },
    _meta: {
      ui: {
        resourceUri: APP_URI,
      },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: '用量日历' },
          { type: 'global', title: '用量日历' },
        ],
      },
    },
  },
  {
    name: 'usage_summary',
    title: '查询用量统计摘要',
    description: '读取本机 Antigravity Token 与对话调用汇总统计（支持近 30 天、近 90 天或指定年份）。',
    inputSchema: {
      type: 'object',
      properties: {
        range: { type: ['string', 'number'], description: '可选范围：30d / 90d / 年份' },
      },
    },
  },
  {
    name: 'app_get_usage',
    description: 'App-only: fetch incremental usage calendar payload.',
    inputSchema: {
      type: 'object',
      properties: {
        range: { type: ['number', 'string'] },
      },
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_save_prefs',
    description: 'App-only: persist UI preferences (palette, layout, metric, range) in PLUGIN_DATA.',
    inputSchema: {
      type: 'object',
      properties: {
        metric: { type: 'string', enum: ['total', 'effective', 'output', 'calls'] },
        layout: { type: 'string', enum: ['monthly', 'continuous'] },
        palette: { type: 'string', enum: ['forest', 'ocean', 'amber', 'graphite'] },
        range: { type: ['string', 'number'] },
      },
    },
    _meta: { ui: { visibility: ['app'] } },
  },
];

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    {
      uri: APP_URI,
      name: 'Usage Pulse 用量日历',
      description: 'Minimalist GitHub-style monthly token usage heatmap for Antigravity',
      mimeType: 'text/html;profile=mcp-app',
      _meta: { ui: { prefersBorder: false } },
    },
  ],
}));

server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
  if (req.params.uri === APP_URI) {
    return {
      contents: [
        {
          uri: APP_URI,
          mimeType: 'text/html;profile=mcp-app',
          text: loadAppHtml(),
          _meta: { ui: { prefersBorder: false } },
        },
      ],
    };
  }
  throw new Error(`Unknown resource: ${req.params.uri}`);
});

function parseRangeArg(raw: unknown): UsageRange | undefined {
  if (raw === '30d' || raw === '90d' || raw === 'rolling') return raw;
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 2020) return raw;
  if (typeof raw === 'string' && /^\d{4}$/.test(raw)) return Number(raw);
  return undefined;
}

function rangeLabel(r: UsageRange): string {
  if (r === '30d') return '近 30 天';
  if (r === '90d') return '近 90 天';
  if (r === 'rolling') return '近 12 个月';
  return `${r} 年`;
}

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const name = req.params.name;
  const args = (req.params.arguments ?? {}) as Record<string, unknown>;

  try {
    if (name === 'open_usage_calendar') {
      const rangeArg = parseRangeArg(args.range ?? args.year);
      const payload = scanner.getUsagePayload(rangeArg);
      const t = payload.totals;
      const text = `用量日历已就绪（${rangeLabel(payload.selectedRange)}）：累计 ${fmtTokens(t.totalTokens)} Tokens（去缓存 ${fmtTokens(t.effectiveTokens)} · 输出 ${fmtTokens(t.outputTokens)} · 缓存命中率 ${(t.cacheHitRate * 100).toFixed(1)}%），活跃 ${t.activeDays} 天，共 ${t.turns} 轮提问 / ${t.calls} 次模型调用。`;
      return {
        content: [{ type: 'text' as const, text }],
        structuredContent: payload as unknown as Record<string, unknown>,
      };
    }

    if (name === 'usage_summary') {
      const rangeArg = parseRangeArg(args.range ?? args.year);
      const payload = scanner.getUsagePayload(rangeArg);
      const t = payload.totals;
      const topModels = payload.models
        .slice(0, 4)
        .map((m) => `- ${m.model}: ${fmtTokens(m.totalTokens)} (${(m.share * 100).toFixed(1)}%)`)
        .join('\n');
      const text = [
        `Antigravity 用量汇总（${rangeLabel(payload.selectedRange)}，活跃 ${t.activeDays} 天，连续打卡 ${t.currentStreak} 天）：`,
        `- 总 Tokens：${fmtTokens(t.totalTokens)}（新输入 ${fmtTokens(t.inputTokens)} + 缓存读取 ${fmtTokens(t.cacheReadTokens)} + 输出 ${fmtTokens(t.outputTokens)}）`,
        `- 缓存命中率：${(t.cacheHitRate * 100).toFixed(1)}% · 日均活跃消耗：${fmtTokens(t.avgDailyActive)}`,
        `- 对话交互：${t.sessionCount} 个会话 · ${t.turns} 轮提问 · ${t.calls} 次模型响应 · ${t.toolCalls} 次工具调用`,
        topModels ? `主要模型：\n${topModels}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      return {
        content: [{ type: 'text' as const, text }],
        structuredContent: payload as unknown as Record<string, unknown>,
      };
    }

    if (name === 'app_get_usage') {
      const rangeArg = parseRangeArg(args.range ?? args.year);
      const payload = scanner.getUsagePayload(rangeArg);
      return {
        content: [{ type: 'text' as const, text: 'ok' }],
        structuredContent: payload as unknown as Record<string, unknown>,
      };
    }

    if (name === 'app_save_prefs') {
      const parsedRange = parseRangeArg(args.range);
      const saved = scanner.savePrefs({
        ...(args.metric ? { metric: args.metric as 'total' | 'effective' | 'output' | 'calls' } : {}),
        ...(args.layout ? { layout: args.layout as 'monthly' | 'continuous' } : {}),
        ...(args.palette ? { palette: args.palette as 'forest' | 'ocean' | 'amber' | 'graphite' } : {}),
        ...(parsedRange !== undefined ? { range: parsedRange } : {}),
      });
      return {
        content: [{ type: 'text' as const, text: 'ok' }],
        structuredContent: { prefs: saved },
      };
    }

    throw new Error(`Unknown tool: ${name}`);
  } catch (err) {
    return {
      isError: true,
      content: [{ type: 'text' as const, text: `Error: ${err instanceof Error ? err.message : String(err)}` }],
    };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('usage-pulse server fatal:', err);
  process.exit(1);
});

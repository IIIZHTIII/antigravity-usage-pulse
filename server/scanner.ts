import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DailyUsage, ModelSummary, UiPrefs, UsagePayload, UsageRange } from '../shared/types.js';

interface ParsedSessionDay {
  date: string;
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  turns: number;
  calls: number;
  toolCalls: number;
  hourlyTokens: number[];
  models: Record<string, number>;
}

/**
 * Turn raw internal model slugs (e.g. "gemini-4-neon-xhigh") into clean human-readable labels.
 */
export function formatModelName(raw?: string): string {
  if (!raw || !raw.trim()) return 'Unknown Model';
  const cleaned = raw.trim();
  const tierMatch = cleaned.match(/^(.*?)[-_](xhigh|high|medium|low|fast|flash|pro)$/i);
  const base = tierMatch ? tierMatch[1] : cleaned;
  const tier = tierMatch ? tierMatch[2] : '';

  const prettyBase = base
    .replace(/[-_]+/g, ' ')
    .replace(/\btiered\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');

  if (!tier) return prettyBase || cleaned;
  const prettyTier = tier.toLowerCase() === 'xhigh' ? 'XHigh' : tier[0].toUpperCase() + tier.slice(1).toLowerCase();
  return `${prettyBase} (${prettyTier})`;
}

/**
 * Parse protobuf text format string literal (supports UTF-8 & octal escapes like \346\241\206).
 */
function decodePbtxtTitle(pbtxtPath: string): string | null {
  try {
    if (!fs.existsSync(pbtxtPath)) return null;
    const raw = fs.readFileSync(pbtxtPath, 'utf-8');
    const m = raw.match(/\btitle\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (!m) return null;
    const escaped = m[1];
    const bytes: number[] = [];
    for (let i = 0; i < escaped.length; ) {
      if (escaped[i] === '\\' && i + 1 < escaped.length) {
        const oct = escaped.slice(i + 1, i + 4).match(/^[0-7]{3}/);
        if (oct) {
          bytes.push(parseInt(oct[0], 8));
          i += 4;
          continue;
        }
        const ch = escaped[i + 1];
        if (ch === 'n') bytes.push(10);
        else if (ch === 'r') bytes.push(13);
        else if (ch === 't') bytes.push(9);
        else bytes.push(...Buffer.from(ch, 'utf-8'));
        i += 2;
      } else {
        bytes.push(...Buffer.from(escaped[i], 'utf-8'));
        i += 1;
      }
    }
    const decoded = Buffer.from(bytes).toString('utf-8').trim();
    return decoded || null;
  } catch {
    return null;
  }
}

function toLocalDateAndHour(iso: string): { date: string; hour: number } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return { date: `${y}-${m}-${day}`, hour: d.getHours() };
}

function localTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export class UsageScanner {
  private db: DatabaseSync;
  private agyRoot: string;

  constructor(dataDir: string, agyRoot?: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.agyRoot = agyRoot || path.join(os.homedir(), '.gemini', 'antigravity');
    this.db = new DatabaseSync(path.join(dataDir, 'usage_cache.db'));
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS session_files (
        session_id TEXT PRIMARY KEY,
        mtime_ms REAL NOT NULL,
        file_size INTEGER NOT NULL,
        title TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS session_day_usage (
        session_id TEXT NOT NULL,
        date TEXT NOT NULL,
        input_tokens INTEGER NOT NULL DEFAULT 0,
        cache_read_tokens INTEGER NOT NULL DEFAULT 0,
        output_tokens INTEGER NOT NULL DEFAULT 0,
        turns INTEGER NOT NULL DEFAULT 0,
        calls INTEGER NOT NULL DEFAULT 0,
        tool_calls INTEGER NOT NULL DEFAULT 0,
        hourly_json TEXT NOT NULL DEFAULT '[]',
        models_json TEXT NOT NULL DEFAULT '{}',
        PRIMARY KEY (session_id, date)
      );

      CREATE INDEX IF NOT EXISTS idx_sdu_date ON session_day_usage(date);

      CREATE TABLE IF NOT EXISTS ui_prefs (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }

  public getPrefs(): UiPrefs {
    try {
      const row = this.db.prepare("SELECT value FROM ui_prefs WHERE key = 'prefs'").get() as
        | { value: string }
        | undefined;
      return row ? (JSON.parse(row.value) as UiPrefs) : {};
    } catch {
      return {};
    }
  }

  public savePrefs(patch: UiPrefs): UiPrefs {
    const next: UiPrefs = { ...this.getPrefs(), ...patch };
    this.db
      .prepare(
        "INSERT INTO ui_prefs (key, value) VALUES ('prefs', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
      )
      .run(JSON.stringify(next));
    return next;
  }

  /**
   * Incrementally sync all local transcript.jsonl files into SQLite cache.
   * Only re-parses sessions whose mtime_ms or file_size changed -> sub-20ms warm refresh.
   */
  public syncIncremental(): { scanned: number; reparsed: number } {
    const brainDir = path.join(this.agyRoot, 'brain');
    const annDir = path.join(this.agyRoot, 'annotations');
    if (!fs.existsSync(brainDir)) return { scanned: 0, reparsed: 0 };

    const cachedRows = this.db
      .prepare('SELECT session_id, mtime_ms, file_size, title FROM session_files')
      .all() as { session_id: string; mtime_ms: number; file_size: number; title: string }[];
    const cachedMap = new Map(cachedRows.map((r) => [r.session_id, r]));

    const entries = fs.readdirSync(brainDir, { withFileTypes: true }).filter((d) => d.isDirectory());
    let scanned = 0;
    let reparsed = 0;

    for (const dir of entries) {
      const sessionId = dir.name;
      const tPath = path.join(brainDir, sessionId, '.system_generated', 'logs', 'transcript.jsonl');
      if (!fs.existsSync(tPath)) continue;
      scanned++;

      let stat: fs.Stats;
      try {
        stat = fs.statSync(tPath);
      } catch {
        continue;
      }

      const pbTitle = decodePbtxtTitle(path.join(annDir, `${sessionId}.pbtxt`));
      const cached = cachedMap.get(sessionId);

      if (cached && Math.abs(cached.mtime_ms - stat.mtimeMs) < 1 && cached.file_size === stat.size) {
        // Update title cheaply if user renamed/archived conversation
        if (pbTitle && pbTitle !== cached.title) {
          this.db.prepare('UPDATE session_files SET title = ? WHERE session_id = ?').run(pbTitle, sessionId);
        }
        continue;
      }

      const { days, fallbackTitle } = this.parseTranscriptFile(tPath);
      const finalTitle = pbTitle || fallbackTitle || `会话 ${sessionId.slice(0, 8)}`;

      this.db.prepare('DELETE FROM session_day_usage WHERE session_id = ?').run(sessionId);
      const insertDay = this.db.prepare(
        `INSERT INTO session_day_usage
          (session_id, date, input_tokens, cache_read_tokens, output_tokens, turns, calls, tool_calls, hourly_json, models_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const d of days) {
        insertDay.run(
          sessionId,
          d.date,
          d.inputTokens,
          d.cacheReadTokens,
          d.outputTokens,
          d.turns,
          d.calls,
          d.toolCalls,
          JSON.stringify(d.hourlyTokens),
          JSON.stringify(d.models)
        );
      }

      this.db
        .prepare(
          `INSERT INTO session_files (session_id, mtime_ms, file_size, title, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(session_id) DO UPDATE SET
             mtime_ms = excluded.mtime_ms,
             file_size = excluded.file_size,
             title = excluded.title,
             updated_at = excluded.updated_at`
        )
        .run(sessionId, stat.mtimeMs, stat.size, finalTitle, new Date().toISOString());

      reparsed++;
    }

    return { scanned, reparsed };
  }

  private parseTranscriptFile(tPath: string): { days: ParsedSessionDay[]; fallbackTitle: string | null } {
    const dayMap = new Map<string, ParsedSessionDay>();
    let fallbackTitle: string | null = null;

    let raw = '';
    try {
      raw = fs.readFileSync(tPath, 'utf-8');
    } catch {
      return { days: [], fallbackTitle: null };
    }

    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      let obj: Record<string, unknown>;
      try {
        obj = JSON.parse(line) as Record<string, unknown>;
      } catch {
        continue;
      }

      if (!fallbackTitle && obj.type === 'USER_INPUT' && typeof obj.content === 'string') {
        const clean = obj.content
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (clean.length >= 2) fallbackTitle = clean.slice(0, 32);
      }

      if (typeof obj.created_at !== 'string') continue;
      const dt = toLocalDateAndHour(obj.created_at);
      if (!dt) continue;

      let bucket = dayMap.get(dt.date);
      if (!bucket) {
        bucket = {
          date: dt.date,
          inputTokens: 0,
          cacheReadTokens: 0,
          outputTokens: 0,
          turns: 0,
          calls: 0,
          toolCalls: 0,
          hourlyTokens: new Array<number>(24).fill(0),
          models: {},
        };
        dayMap.set(dt.date, bucket);
      }

      if (obj.type === 'USER_INPUT') {
        bucket.turns += 1;
      } else if (obj.type === 'PLANNER_RESPONSE') {
        const inTok = Math.max(0, Number(obj.input_tokens || 0));
        const cacheTok = Math.max(0, Number(obj.cache_read_tokens || 0));
        const outTok = Math.max(0, Number(obj.output_tokens || 0));
        const total = inTok + cacheTok + outTok;

        bucket.inputTokens += inTok;
        bucket.cacheReadTokens += cacheTok;
        bucket.outputTokens += outTok;
        bucket.calls += 1;
        bucket.hourlyTokens[dt.hour] += total;

        if (Array.isArray(obj.tool_calls)) {
          bucket.toolCalls += obj.tool_calls.length;
        }
        const mName = formatModelName(typeof obj.model === 'string' ? obj.model : 'unknown');
        bucket.models[mName] = (bucket.models[mName] ?? 0) + total;
      }
    }

    return {
      days: Array.from(dayMap.values()),
      fallbackTitle,
    };
  }

  public getUsagePayload(rangeParam?: UsageRange): UsagePayload {
    this.syncIncremental();

    const yearRows = this.db
      .prepare('SELECT DISTINCT substr(date, 1, 4) AS y FROM session_day_usage ORDER BY y DESC')
      .all() as { y: string }[];
    const today = localTodayStr();
    const currentYear = Number(today.slice(0, 4));
    const availableYears = Array.from(
      new Set([currentYear, ...yearRows.map((r) => Number(r.y)).filter((y) => y >= 2020)])
    ).sort((a, b) => b - a);

    const savedPrefs = this.getPrefs();
    const selectedRange: UsageRange = rangeParam ?? savedPrefs.range ?? '30d';
    let rangeStart: string;
    let rangeEnd: string;
    if (selectedRange === '30d') {
      rangeEnd = today;
      rangeStart = addDays(today, -29);
    } else if (selectedRange === '90d') {
      rangeEnd = today;
      rangeStart = addDays(today, -89);
    } else if (selectedRange === 'rolling') {
      rangeEnd = today;
      rangeStart = addDays(today, -364);
    } else {
      rangeStart = `${selectedRange}-01-01`;
      rangeEnd = `${selectedRange}-12-31`;
    }

    const rows = this.db
      .prepare(
        `SELECT u.*, f.title
         FROM session_day_usage u
         LEFT JOIN session_files f ON f.session_id = u.session_id
         WHERE u.date >= ? AND u.date <= ?
         ORDER BY u.date ASC`
      )
      .all(rangeStart, rangeEnd) as Record<string, unknown>[];

    const byDate = new Map<string, DailyUsage>();
    const modelAcc = new Map<
      string,
      { calls: number; totalTokens: number; effectiveTokens: number; outputTokens: number }
    >();
    const sessionIdSet = new Set<string>();

    for (const r of rows) {
      const date = String(r.date);
      const sessionId = String(r.session_id);
      const title = String(r.title || `会话 ${sessionId.slice(0, 8)}`);
      const inTok = Number(r.input_tokens || 0);
      const cacheTok = Number(r.cache_read_tokens || 0);
      const outTok = Number(r.output_tokens || 0);
      const totalTok = inTok + cacheTok + outTok;
      const effTok = inTok + outTok;
      const turns = Number(r.turns || 0);
      const calls = Number(r.calls || 0);
      const tools = Number(r.tool_calls || 0);
      if (totalTok === 0 && turns === 0 && calls === 0) continue;

      sessionIdSet.add(sessionId);

      let day = byDate.get(date);
      if (!day) {
        day = {
          date,
          inputTokens: 0,
          cacheReadTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          effectiveTokens: 0,
          turns: 0,
          calls: 0,
          toolCalls: 0,
          sessionCount: 0,
          hourlyTokens: new Array<number>(24).fill(0),
          models: {},
          sessions: [],
        };
        byDate.set(date, day);
      }

      day.inputTokens += inTok;
      day.cacheReadTokens += cacheTok;
      day.outputTokens += outTok;
      day.totalTokens += totalTok;
      day.effectiveTokens += effTok;
      day.turns += turns;
      day.calls += calls;
      day.toolCalls += tools;
      day.sessionCount += 1;
      day.sessions.push({
        id: sessionId,
        title,
        totalTokens: totalTok,
        effectiveTokens: effTok,
        outputTokens: outTok,
        turns,
        calls,
      });

      try {
        const hrs = JSON.parse(String(r.hourly_json || '[]')) as number[];
        for (let h = 0; h < 24; h++) {
          day.hourlyTokens[h] += Number(hrs[h] || 0);
        }
      } catch {
        // ignore
      }

      try {
        const mObj = JSON.parse(String(r.models_json || '{}')) as Record<string, number>;
        const mTotalSum = Object.values(mObj).reduce((a, b) => a + b, 0) || 1;
        for (const [mName, mTok] of Object.entries(mObj)) {
          day.models[mName] = (day.models[mName] ?? 0) + mTok;
          const prev = modelAcc.get(mName) ?? {
            calls: 0,
            totalTokens: 0,
            effectiveTokens: 0,
            outputTokens: 0,
          };
          const frac = mTok / mTotalSum;
          prev.totalTokens += mTok;
          prev.effectiveTokens += Math.round(effTok * frac);
          prev.outputTokens += Math.round(outTok * frac);
          prev.calls += Math.max(1, Math.round(calls * frac));
          modelAcc.set(mName, prev);
        }
      } catch {
        // ignore
      }
    }

    const days = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
    for (const d of days) {
      d.sessions.sort((a, b) => b.totalTokens - a.totalTokens);
    }

    let totalTokens = 0;
    let inputTokens = 0;
    let cacheReadTokens = 0;
    let outputTokens = 0;
    let effectiveTokens = 0;
    let turns = 0;
    let calls = 0;
    let toolCalls = 0;
    let peakDay: { date: string; totalTokens: number } | null = null;

    for (const d of days) {
      totalTokens += d.totalTokens;
      inputTokens += d.inputTokens;
      cacheReadTokens += d.cacheReadTokens;
      outputTokens += d.outputTokens;
      effectiveTokens += d.effectiveTokens;
      turns += d.turns;
      calls += d.calls;
      toolCalls += d.toolCalls;
      if (!peakDay || d.totalTokens > peakDay.totalTokens) {
        peakDay = { date: d.date, totalTokens: d.totalTokens };
      }
    }

    // Calculate longest streak & current streak across active dates
    const activeSet = new Set(days.map((d) => d.date));
    let longestStreak = 0;
    let run = 0;
    let prevDate: string | null = null;
    for (const d of days) {
      if (prevDate && addDays(prevDate, 1) === d.date) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > longestStreak) longestStreak = run;
      prevDate = d.date;
    }

    let currentStreak = 0;
    let cursor = activeSet.has(today) ? today : addDays(today, -1);
    while (activeSet.has(cursor)) {
      currentStreak += 1;
      cursor = addDays(cursor, -1);
    }

    const cacheHitRate = inputTokens + cacheReadTokens > 0 ? cacheReadTokens / (inputTokens + cacheReadTokens) : 0;
    const avgDailyActive = days.length > 0 ? Math.round(totalTokens / days.length) : 0;

    const models: ModelSummary[] = Array.from(modelAcc.entries())
      .map(([model, v]) => ({
        model,
        calls: v.calls,
        totalTokens: v.totalTokens,
        effectiveTokens: v.effectiveTokens,
        outputTokens: v.outputTokens,
        share: totalTokens > 0 ? v.totalTokens / totalTokens : 0,
      }))
      .sort((a, b) => b.totalTokens - a.totalTokens);

    return {
      generatedAt: new Date().toISOString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local',
      availableYears,
      selectedRange,
      rangeStart,
      rangeEnd,
      totals: {
        totalTokens,
        inputTokens,
        cacheReadTokens,
        outputTokens,
        effectiveTokens,
        cacheHitRate,
        turns,
        calls,
        toolCalls,
        sessionCount: sessionIdSet.size,
        activeDays: days.length,
        currentStreak,
        longestStreak,
        peakDay,
        avgDailyActive,
      },
      days,
      models,
      prefs: this.getPrefs(),
    };
  }

  public close(): void {
    this.db.close();
  }
}

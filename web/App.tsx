import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Grid2x2, Moon, RefreshCw, Sun, X } from 'lucide-react';
import type {
  CalendarLayout,
  ColorPalette,
  DailyUsage,
  UsageMetric,
  UsagePayload,
  UsageRange,
} from '../shared/types';
import { usageBridge } from './bridge';

interface PaletteThemeSpec {
  bg: [string, string, string, string, string];
  fg: [string, string, string, string, string];
}

const PALETTES: Record<
  ColorPalette,
  { label: string; dot: string; dark: PaletteThemeSpec; light: PaletteThemeSpec }
> = {
  forest: {
    label: '森林绿',
    dot: '#2ea06b',
    dark: {
      bg: ['#171b23', '#13382a', '#1a6144', '#279561', '#4ade80'],
      fg: ['#64748b', '#a7f3d0', '#d1fae5', '#ecfdf5', '#052e16'],
    },
    light: {
      bg: ['#eff2f6', '#ccebd7', '#7dd3a2', '#2f9e66', '#18794e'],
      fg: ['#94a3b8', '#14532d', '#064e3b', '#ffffff', '#ffffff'],
    },
  },
  ocean: {
    label: '静海蓝',
    dot: '#3b8ee0',
    dark: {
      bg: ['#171b23', '#122f4c', '#1a5384', '#2e84c6', '#60b8ff'],
      fg: ['#64748b', '#bae6fd', '#e0f2fe', '#f0f9ff', '#082f49'],
    },
    light: {
      bg: ['#eff2f6', '#cfe6fb', '#86c0f4', '#3182ce', '#1d5fa7'],
      fg: ['#94a3b8', '#1e3a8a', '#0c4a6e', '#ffffff', '#ffffff'],
    },
  },
  amber: {
    label: '暖琥珀',
    dot: '#de8a24',
    dark: {
      bg: ['#171b23', '#3e2912', '#704416', '#b86c1c', '#f5a623'],
      fg: ['#64748b', '#fde68a', '#fef3c7', '#fffbeb', '#451a03'],
    },
    light: {
      bg: ['#eff2f6', '#fde5be', '#f7c170', '#d97b18', '#a85607'],
      fg: ['#94a3b8', '#78350f', '#78350f', '#ffffff', '#ffffff'],
    },
  },
  graphite: {
    label: '极简墨',
    dot: '#64748b',
    dark: {
      bg: ['#171b23', '#2b313d', '#4f5869', '#8a95aa', '#e2e8f0'],
      fg: ['#64748b', '#cbd5e1', '#f1f5f9', '#0f172a', '#0f172a'],
    },
    light: {
      bg: ['#eff2f6', '#d4dae3', '#9aa4b5', '#4b5568', '#1e2430'],
      fg: ['#94a3b8', '#334155', '#0f172a', '#ffffff', '#ffffff'],
    },
  },
};

const METRIC_META: Record<UsageMetric, { label: string; unitHint: string }> = {
  total: { label: '总 Tokens', unitHint: '含 Prompt Cache 吞吐' },
  effective: { label: '去缓存', unitHint: '新输入 + 输出净消耗' },
  output: { label: '输出', unitHint: '模型生成输出 Tokens' },
  calls: { label: '调用', unitHint: '模型推理响应步数' },
};

const WEEKDAYS_MON = ['一', '二', '三', '四', '五', '六', '日'];
const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

interface CellAnchorHover {
  date: string;
  usage?: DailyUsage;
  anchorX: number;
  anchorTop: number;
  anchorBottom: number;
}

interface MiniHover {
  text: string;
  x: number;
  y: number;
}

function fmtTokens(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e8 ? 1 : 2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)}K`;
  return String(Math.round(n));
}

function fmtCompact(val: number, metric: UsageMetric): string {
  if (metric === 'calls') return `${val}`;
  if (val >= 1e6) return `${(val / 1e6).toFixed(val >= 1e8 ? 0 : 1)}M`;
  if (val >= 1e3) return `${(val / 1e3).toFixed(0)}K`;
  return String(Math.round(val));
}

function fmtMetric(val: number, metric: UsageMetric): string {
  if (metric === 'calls') return `${val.toLocaleString()} 次`;
  return fmtTokens(val);
}

function getMetricValue(d: DailyUsage | undefined, metric: UsageMetric): number {
  if (!d) return 0;
  if (metric === 'total') return d.totalTokens;
  if (metric === 'effective') return d.effectiveTokens;
  if (metric === 'output') return d.outputTokens;
  return d.calls;
}

function localTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateYmd(y: number, m0: number, day: number): string {
  return `${y}-${String(m0 + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function shiftDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return formatDateYmd(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

function weekdayZh(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return WEEKDAY_NAMES[new Date(y, m - 1, d).getDay()];
}

export const App: React.FC = () => {
  const [data, setData] = useState<UsagePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [metric, setMetric] = useState<UsageMetric>('total');
  const [layout, setLayout] = useState<CalendarLayout>('monthly');
  const [palette, setPalette] = useState<ColorPalette>('forest');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [hoverCell, setHoverCell] = useState<CellAnchorHover | null>(null);
  const [hoverLevel, setHoverLevel] = useState<number | null>(null);
  const [miniTip, setMiniTip] = useState<MiniHover | null>(null);

  const prefsAppliedRef = useRef(false);
  const stripWrapRef = useRef<HTMLDivElement | null>(null);
  const todayStr = useMemo(() => localTodayStr(), []);

  useEffect(() => {
    document.documentElement.setAttribute('data-up-theme', theme);
  }, [theme]);

  useEffect(() => {
    const clearTips = () => {
      setHoverCell(null);
      setMiniTip(null);
    };
    window.addEventListener('scroll', clearTips, true);
    return () => window.removeEventListener('scroll', clearTips, true);
  }, []);

  const applyPayload = useCallback((payload: UsagePayload) => {
    setData(payload);
    setLoading(false);
    if (!prefsAppliedRef.current && payload.prefs) {
      prefsAppliedRef.current = true;
      if (payload.prefs.metric) setMetric(payload.prefs.metric);
      if (payload.prefs.layout) setLayout(payload.prefs.layout);
      if (payload.prefs.palette) setPalette(payload.prefs.palette);
    }
  }, []);

  const loadRange = useCallback(
    async (range?: UsageRange) => {
      setRefreshing(true);
      try {
        const res = await usageBridge.fetchUsage(range);
        if (res) applyPayload(res);
      } finally {
        setRefreshing(false);
      }
    },
    [applyPayload]
  );

  useEffect(() => {
    let mounted = true;
    void usageBridge
      .connect({
        onUsageData: (payload) => {
          if (mounted) applyPayload(payload);
        },
        onThemeChange: (t) => {
          if (mounted) setTheme(t);
        },
      })
      .then((ok) => {
        if (mounted && ok) {
          void loadRange();
        } else if (mounted) {
          setLoading(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, [applyPayload, loadRange]);

  const updateRange = (r: UsageRange) => {
    setSelectedDate(null);
    setHoverCell(null);
    void usageBridge.savePrefs({ range: r });
    void loadRange(r);
  };

  const updateMetric = (m: UsageMetric) => {
    setMetric(m);
    void usageBridge.savePrefs({ metric: m });
  };

  const updateLayout = (l: CalendarLayout) => {
    setLayout(l);
    setHoverCell(null);
    void usageBridge.savePrefs({ layout: l });
  };

  const updatePalette = (p: ColorPalette) => {
    setPalette(p);
    void usageBridge.savePrefs({ palette: p });
  };

  const isCompact30d = data?.selectedRange === '30d';
  const is90d = data?.selectedRange === '90d';

  useEffect(() => {
    if (!isCompact30d && layout === 'continuous' && stripWrapRef.current) {
      const el = stripWrapRef.current;
      requestAnimationFrame(() => {
        el.scrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
      });
    }
  }, [layout, isCompact30d, data?.selectedRange]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!selectedDate || !data) return;
      if (e.key === 'Escape') {
        setSelectedDate(null);
        return;
      }
      const isStrip = !isCompact30d && layout === 'continuous';
      const deltaMap: Record<string, number> = {
        ArrowLeft: isStrip ? -7 : -1,
        ArrowRight: isStrip ? 7 : 1,
        ArrowUp: isStrip ? -1 : -7,
        ArrowDown: isStrip ? 1 : 7,
      };
      const delta = deltaMap[e.key];
      if (!delta) return;
      e.preventDefault();
      const next = shiftDate(selectedDate, delta);
      if (next >= data.rangeStart && next <= data.rangeEnd) {
        setSelectedDate(next);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedDate, data, layout, isCompact30d]);

  const dayMap = useMemo(() => {
    const m = new Map<string, DailyUsage>();
    if (data) {
      for (const d of data.days) m.set(d.date, d);
    }
    return m;
  }, [data]);

  const { getLevel, levelBounds } = useMemo(() => {
    const vals = (data?.days ?? [])
      .map((d) => getMetricValue(d, metric))
      .filter((v) => v > 0)
      .sort((a, b) => a - b);

    if (vals.length === 0) {
      return {
        getLevel: () => 0 as 0 | 1 | 2 | 3 | 4,
        levelBounds: ['0', '> 0', '—', '—', '—'] as string[],
      };
    }
    const p95Idx = Math.min(vals.length - 1, Math.floor(vals.length * 0.95));
    const scaleMax = Math.max(vals[p95Idx], vals[vals.length - 1] * 0.85, 1);
    const t2 = Math.round(scaleMax * 0.34 * 0.34);
    const t3 = Math.round(scaleMax * 0.58 * 0.58);
    const t4 = Math.round(scaleMax * 0.82 * 0.82);

    const bounds = [
      '0（无记录）',
      `1 – ${fmtMetric(t2, metric)}`,
      `${fmtMetric(t2, metric)} – ${fmtMetric(t3, metric)}`,
      `${fmtMetric(t3, metric)} – ${fmtMetric(t4, metric)}`,
      `≥ ${fmtMetric(t4, metric)}`,
    ];

    const fn = (val: number): 0 | 1 | 2 | 3 | 4 => {
      if (val <= 0) return 0;
      const ratio = Math.sqrt(Math.min(1, val / scaleMax));
      if (ratio >= 0.82) return 4;
      if (ratio >= 0.58) return 3;
      if (ratio >= 0.34) return 2;
      return 1;
    };
    return { getLevel: fn, levelBounds: bounds };
  }, [data, metric]);

  const paletteSpec = PALETTES[palette][theme];
  const colors = paletteSpec.bg;
  const fgColors = paletteSpec.fg;
  const accentColor = colors[3];

  const handleCellEnter = (
    e: React.MouseEvent<HTMLButtonElement> | React.FocusEvent<HTMLButtonElement>,
    date: string,
    usage?: DailyUsage
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setHoverCell({
      date,
      usage,
      anchorX: rect.left + rect.width / 2,
      anchorTop: rect.top,
      anchorBottom: rect.bottom,
    });
  };

  // 30-day aligned calendar grid (Monday-first, 7 cols x 5 rows, clean & compact)
  const cells30d = useMemo(() => {
    if (!data || data.selectedRange !== '30d') return [];
    const [sy, sm, sd] = data.rangeStart.split('-').map(Number);
    const [ey, em, ed] = data.rangeEnd.split('-').map(Number);
    const startDt = new Date(sy, sm - 1, sd);
    const endDt = new Date(ey, em - 1, ed);
    const leadEmpty = (startDt.getDay() + 6) % 7;

    const list: ({ date: string; dayNum: number; monthNum: number; showMonth: boolean; usage?: DailyUsage } | null)[] =
      [];
    for (let i = 0; i < leadEmpty; i++) list.push(null);

    const cursor = new Date(startDt);
    let idx = 0;
    while (cursor <= endDt) {
      const y = cursor.getFullYear();
      const m0 = cursor.getMonth();
      const dayNum = cursor.getDate();
      const date = formatDateYmd(y, m0, dayNum);
      list.push({
        date,
        dayNum,
        monthNum: m0 + 1,
        showMonth: idx === 0 || dayNum === 1,
        usage: dayMap.get(date),
      });
      cursor.setDate(cursor.getDate() + 1);
      idx++;
    }
    return list;
  }, [data, dayMap]);

  // Monthly blocks for 90d / rolling / full-year
  const monthlyBlocks = useMemo(() => {
    if (!data || data.selectedRange === '30d') return [];
    const months: { year: number; month0: number; label: string }[] = [];
    if (data.selectedRange === '90d') {
      const [ey, em] = data.rangeEnd.split('-').map(Number);
      for (let offset = -2; offset <= 0; offset++) {
        const dt = new Date(ey, em - 1 + offset, 1);
        months.push({ year: dt.getFullYear(), month0: dt.getMonth(), label: `${dt.getMonth() + 1}月` });
      }
    } else if (data.selectedRange === 'rolling') {
      const [ey, em] = data.rangeEnd.split('-').map(Number);
      for (let offset = -11; offset <= 0; offset++) {
        const dt = new Date(ey, em - 1 + offset, 1);
        months.push({ year: dt.getFullYear(), month0: dt.getMonth(), label: `${dt.getMonth() + 1}月` });
      }
    } else {
      const y = data.selectedRange;
      for (let m0 = 0; m0 < 12; m0++) {
        months.push({ year: y, month0: m0, label: `${m0 + 1}月` });
      }
    }

    return months.map(({ year, month0, label }) => {
      const firstDay = new Date(year, month0, 1);
      const daysInMonth = new Date(year, month0 + 1, 0).getDate();
      const leadEmpty = (firstDay.getDay() + 6) % 7;
      const cells: ({ date: string; usage?: DailyUsage; isFuture: boolean } | null)[] = [];
      for (let i = 0; i < leadEmpty; i++) cells.push(null);

      let monthSum = 0;
      for (let day = 1; day <= daysInMonth; day++) {
        const date = formatDateYmd(year, month0, day);
        const usage = dayMap.get(date);
        monthSum += getMetricValue(usage, metric);
        cells.push({ date, usage, isFuture: date > todayStr });
      }
      return { key: `${year}-${month0}`, label, monthSum, cells };
    });
  }, [data, dayMap, metric, todayStr]);

  // Continuous strip for 90d / year
  const continuousStrip = useMemo(() => {
    if (!data || data.selectedRange === '30d') {
      return { weeks: [], monthMarkers: [] as { col: number; label: string }[] };
    }
    const [sy, sm, sd] = data.rangeStart.split('-').map(Number);
    const [ey, em, ed] = data.rangeEnd.split('-').map(Number);
    const startDt = new Date(sy, sm - 1, sd);
    const endDt = new Date(ey, em - 1, ed);

    const lead = (startDt.getDay() + 6) % 7;
    const cursor = new Date(startDt);
    cursor.setDate(cursor.getDate() - lead);

    const weeks: { date: string; usage?: DailyUsage; outOfRange: boolean; isFuture: boolean }[][] = [];
    const monthMarkers: { col: number; label: string }[] = [];
    let lastMonth = -1;
    let lastCol = -10;

    while (cursor <= endDt) {
      const colIdx = weeks.length;
      const week: { date: string; usage?: DailyUsage; outOfRange: boolean; isFuture: boolean }[] = [];
      for (let r = 0; r < 7; r++) {
        const y = cursor.getFullYear();
        const m0 = cursor.getMonth();
        const day = cursor.getDate();
        const date = formatDateYmd(y, m0, day);
        const outOfRange = cursor < startDt || cursor > endDt;
        if (!outOfRange && day <= 7 && m0 !== lastMonth) {
          if (colIdx - lastCol >= 3) {
            monthMarkers.push({ col: colIdx, label: `${m0 + 1}月` });
            lastCol = colIdx;
          }
          lastMonth = m0;
        }
        week.push({
          date,
          usage: outOfRange ? undefined : dayMap.get(date),
          outOfRange,
          isFuture: date > todayStr,
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      weeks.push(week);
    }
    return { weeks, monthMarkers };
  }, [data, dayMap, todayStr]);

  const selectedDay = selectedDate ? dayMap.get(selectedDate) ?? null : null;
  const recentDays = useMemo(() => (data ? data.days.slice(-14) : []), [data]);

  const primaryTotal = useMemo(() => {
    if (!data) return 0;
    const t = data.totals;
    if (metric === 'total') return t.totalTokens;
    if (metric === 'effective') return t.effectiveTokens;
    if (metric === 'output') return t.outputTokens;
    return t.calls;
  }, [data, metric]);

  const avgActiveVal = useMemo(() => {
    if (!data || data.totals.activeDays === 0) return 0;
    return Math.round(primaryTotal / data.totals.activeDays);
  }, [data, primaryTotal]);

  const tooltipPos = useMemo(() => {
    if (!hoverCell) return null;
    const W = 224;
    const estH = hoverCell.usage ? 148 : 62;
    const GAP = 12;
    const vw = window.innerWidth;
    const place: 'top' | 'bottom' = hoverCell.anchorTop >= estH + GAP + 10 ? 'top' : 'bottom';
    const rawLeft = hoverCell.anchorX - W / 2;
    const left = Math.max(10, Math.min(rawLeft, vw - W - 10));
    const arrowLeft = Math.max(14, Math.min(W - 14, hoverCell.anchorX - left));
    const top = place === 'top' ? hoverCell.anchorTop - GAP : hoverCell.anchorBottom + GAP;
    return { left, top, place, arrowLeft };
  }, [hoverCell]);

  if (loading) {
    return (
      <div className="up-page" style={{ alignItems: 'center', justifyContent: 'center', minHeight: 360 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--up-text-muted)' }}>
          <RefreshCw size={15} className="up-spin" />
          <span>正在聚合本地会话用量…</span>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="up-page">
        <div className="up-card" style={{ textAlign: 'center', color: 'var(--up-text-muted)', padding: 40 }}>
          未检测到用量数据，请在 Antigravity 中通过「用量日历」入口打开。
        </div>
      </div>
    );
  }

  const t = data.totals;
  const currentYear = data.availableYears[0] ?? new Date().getFullYear();

  return (
    <div className="up-page">
      {/* Minimal Header */}
      <header className="up-header">
        <div className="up-title-group">
          <h1 className="up-title">用量日历</h1>
          <div className="up-year-nav">
            <button
              className={`up-pill ${data.selectedRange === '30d' ? 'active' : ''}`}
              onClick={() => updateRange('30d')}
            >
              近 30 天
            </button>
            <button
              className={`up-pill ${data.selectedRange === '90d' ? 'active' : ''}`}
              onClick={() => updateRange('90d')}
            >
              近 90 天
            </button>
            <button
              className={`up-pill ${data.selectedRange === currentYear ? 'active' : ''}`}
              onClick={() => updateRange(currentYear)}
            >
              {currentYear} 全年
            </button>
          </div>
        </div>

        <div className="up-controls">
          <div className="up-seg">
            {(Object.keys(METRIC_META) as UsageMetric[]).map((m) => (
              <button
                key={m}
                className={`up-pill ${metric === m ? 'active' : ''}`}
                onClick={() => updateMetric(m)}
                title={METRIC_META[m].unitHint}
              >
                {METRIC_META[m].label}
              </button>
            ))}
          </div>

          <div className="up-palette-dots" title="切换色阶（自动保存偏好）">
            {(Object.keys(PALETTES) as ColorPalette[]).map((p) => (
              <button
                key={p}
                className={`up-dot-btn ${palette === p ? 'active' : ''}`}
                style={{ background: PALETTES[p].dot }}
                onClick={() => updatePalette(p)}
                title={PALETTES[p].label}
              />
            ))}
          </div>

          {!isCompact30d && (
            <button
              className="up-icon-btn"
              onClick={() => updateLayout(layout === 'monthly' ? 'continuous' : 'monthly')}
              title={layout === 'monthly' ? '切换为连续热力带' : '切换为按月分组'}
            >
              {layout === 'monthly' ? <Calendar size={14} /> : <Grid2x2 size={14} />}
            </button>
          )}

          <button
            className="up-icon-btn"
            onClick={() => void loadRange(data.selectedRange)}
            title="增量刷新本地日志"
          >
            <RefreshCw size={14} className={refreshing ? 'up-spin' : ''} />
          </button>

          <button
            className="up-icon-btn"
            onClick={() => setTheme((th) => (th === 'dark' ? 'light' : 'dark'))}
            title="切换深浅外观"
          >
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        </div>
      </header>

      {/* 4 Clean KPI Cards */}
      <section className="up-kpi-strip">
        <div className="up-kpi">
          <span className="up-kpi-label">{METRIC_META[metric].label}</span>
          <span className="up-kpi-value">{fmtMetric(primaryTotal, metric)}</span>
          <span className="up-kpi-sub">活跃日均 {fmtMetric(avgActiveVal, metric)}</span>
        </div>

        <div className="up-kpi">
          <span className="up-kpi-label">净新输入 / 生成输出</span>
          <span className="up-kpi-value">{fmtTokens(t.inputTokens)}</span>
          <span className="up-kpi-sub">
            输出 {fmtTokens(t.outputTokens)} · {t.turns} 轮提问
          </span>
        </div>

        <div className="up-kpi">
          <span className="up-kpi-label">缓存命中率</span>
          <span className="up-kpi-value">{(t.cacheHitRate * 100).toFixed(1)}%</span>
          <span className="up-kpi-sub">命中读取 {fmtTokens(t.cacheReadTokens)}</span>
        </div>

        <div className="up-kpi">
          <span className="up-kpi-label">活跃天数</span>
          <span className="up-kpi-value">{t.activeDays} 天</span>
          <span className="up-kpi-sub">
            连续 {t.currentStreak} 天 · 最长 {t.longestStreak} 天
          </span>
        </div>
      </section>

      {/* Main Hero Calendar */}
      <section className="up-card">
        <div className="up-card-head">
          <div>
            <span className="up-card-title">
              {isCompact30d
                ? `近 30 天用量（${data.rangeStart.slice(5)} — ${data.rangeEnd.slice(5)}）`
                : is90d
                  ? '近 90 天用量矩阵'
                  : layout === 'monthly'
                    ? '年度月块矩阵'
                    : '年度活跃热力带'}
            </span>
            <span className="up-card-sub">
              {METRIC_META[metric].unitHint} · 点击任意日期锁定明细（方向键可逐日浏览）
            </span>
          </div>
          {t.peakDay && (
            <button
              type="button"
              className="up-pill"
              style={{ fontSize: 11.5, color: 'var(--up-text-secondary)', fontVariantNumeric: 'tabular-nums' }}
              onClick={() => setSelectedDate(t.peakDay!.date)}
              title="点击直达峰值日详情"
            >
              峰值 {t.peakDay.date.slice(5)} · {fmtTokens(t.peakDay.totalTokens)}
            </button>
          )}
        </div>

        {isCompact30d ? (
          <div className="up-30d-wrap">
            <div className="up-30d-weekdays">
              {WEEKDAYS_MON.map((w) => (
                <span key={w}>周{w}</span>
              ))}
            </div>
            <div className="up-30d-grid">
              {cells30d.map((cell, idx) => {
                if (!cell) return <div key={`e-${idx}`} className="up-day-tile empty" />;
                const val = getMetricValue(cell.usage, metric);
                const lvl = getLevel(val);
                const isSel = selectedDate === cell.date;
                const isToday = cell.date === todayStr;
                const isDim = hoverLevel !== null && hoverLevel !== lvl;
                return (
                  <button
                    key={cell.date}
                    type="button"
                    className={`up-day-tile ${isSel ? 'selected' : ''} ${isToday ? 'today' : ''} ${isDim ? 'dimmed' : ''}`}
                    style={{ background: colors[lvl], color: fgColors[lvl] }}
                    onClick={() => setSelectedDate(isSel ? null : cell.date)}
                    onMouseEnter={(e) => handleCellEnter(e, cell.date, cell.usage)}
                    onFocus={(e) => handleCellEnter(e, cell.date, cell.usage)}
                    onMouseLeave={() => setHoverCell(null)}
                    onBlur={() => setHoverCell(null)}
                    aria-label={cell.date}
                  >
                    <span className="up-day-tile-top">
                      <span>{cell.showMonth ? `${cell.monthNum}/${cell.dayNum}` : cell.dayNum}</span>
                      {isToday && <span className="up-day-tile-today" title="今天" />}
                    </span>
                    <span className="up-day-tile-val" style={{ opacity: val > 0 ? 1 : 0.32 }}>
                      {val > 0 ? fmtCompact(val, metric) : '·'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : layout === 'monthly' ? (
          <div className={`up-months-grid ${is90d ? 'three-col' : ''}`}>
            {monthlyBlocks.map((mb) => (
              <div key={mb.key} className="up-month-block">
                <div className="up-month-head">
                  <span className="up-month-name">{mb.label}</span>
                  <span className="up-month-total">
                    {mb.monthSum > 0 ? fmtMetric(mb.monthSum, metric) : '—'}
                  </span>
                </div>
                <div className="up-month-weekdays">
                  {WEEKDAYS_MON.map((w) => (
                    <span key={w}>{w}</span>
                  ))}
                </div>
                <div className="up-month-cells">
                  {mb.cells.map((cell, idx) => {
                    if (!cell) return <div key={`e-${idx}`} className="up-cell empty" />;
                    const val = getMetricValue(cell.usage, metric);
                    const lvl = getLevel(val);
                    const isSel = selectedDate === cell.date;
                    const isToday = cell.date === todayStr;
                    const isDim = hoverLevel !== null && hoverLevel !== lvl;
                    return (
                      <button
                        key={cell.date}
                        type="button"
                        className={`up-cell ${isSel ? 'selected' : ''} ${isToday ? 'today' : ''} ${cell.isFuture ? 'future' : ''} ${isDim ? 'dimmed' : ''}`}
                        style={{ background: colors[lvl] }}
                        onClick={() => setSelectedDate(isSel ? null : cell.date)}
                        onMouseEnter={(e) => handleCellEnter(e, cell.date, cell.usage)}
                        onFocus={(e) => handleCellEnter(e, cell.date, cell.usage)}
                        onMouseLeave={() => setHoverCell(null)}
                        onBlur={() => setHoverCell(null)}
                        aria-label={cell.date}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div ref={stripWrapRef} className="up-strip-wrap">
            <div className="up-strip-inner">
              <div className="up-strip-weekdays">
                <span>一</span>
                <span />
                <span>三</span>
                <span />
                <span>五</span>
                <span />
                <span>日</span>
              </div>
              <div className="up-strip-cols">
                <div className="up-strip-months" style={{ width: continuousStrip.weeks.length * 16 }}>
                  {continuousStrip.monthMarkers.map((mk) => (
                    <span
                      key={`${mk.col}-${mk.label}`}
                      style={{ position: 'absolute', left: mk.col * 16 }}
                    >
                      {mk.label}
                    </span>
                  ))}
                </div>
                <div className="up-strip-weeks">
                  {continuousStrip.weeks.map((wk, wi) => (
                    <div key={wi} className="up-strip-week">
                      {wk.map((cell) => {
                        if (cell.outOfRange) {
                          return <div key={cell.date} className="up-cell empty" />;
                        }
                        const val = getMetricValue(cell.usage, metric);
                        const lvl = getLevel(val);
                        const isSel = selectedDate === cell.date;
                        const isToday = cell.date === todayStr;
                        const isDim = hoverLevel !== null && hoverLevel !== lvl;
                        return (
                          <button
                            key={cell.date}
                            type="button"
                            className={`up-cell ${isSel ? 'selected' : ''} ${isToday ? 'today' : ''} ${cell.isFuture ? 'future' : ''} ${isDim ? 'dimmed' : ''}`}
                            style={{ background: colors[lvl] }}
                            onClick={() => setSelectedDate(isSel ? null : cell.date)}
                            onMouseEnter={(e) => handleCellEnter(e, cell.date, cell.usage)}
                            onFocus={(e) => handleCellEnter(e, cell.date, cell.usage)}
                            onMouseLeave={() => setHoverCell(null)}
                            onBlur={() => setHoverCell(null)}
                            aria-label={cell.date}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="up-cal-footer">
          <span>
            共统计 {t.sessionCount} 个会话 · {t.calls.toLocaleString()} 次模型响应 · {t.toolCalls.toLocaleString()} 次工具调用
          </span>
          <div className="up-legend">
            {hoverLevel !== null && (
              <span className="up-legend-range">{levelBounds[hoverLevel]}</span>
            )}
            <span>少</span>
            {colors.map((c, i) => (
              <button
                key={i}
                type="button"
                className={`up-legend-sq ${hoverLevel === i ? 'active' : ''}`}
                style={{ background: c }}
                onMouseEnter={() => setHoverLevel(i)}
                onMouseLeave={() => setHoverLevel(null)}
                aria-label={`色阶 ${i}`}
              />
            ))}
            <span>多</span>
          </div>
        </div>
      </section>

      {/* Bottom Clean Two-Column Insights */}
      <section className="up-bottom-grid">
        <div className="up-card">
          <div className="up-card-head" style={{ marginBottom: 14 }}>
            <span className="up-card-title">模型分布</span>
            <span style={{ fontSize: 11.5, color: 'var(--up-text-muted)' }}>
              按总 Tokens 占比
            </span>
          </div>
          <div className="up-model-list">
            {data.models.slice(0, 6).map((m, idx) => (
              <div key={m.model} className="up-model-row">
                <div className="up-model-meta">
                  <span className="up-model-name">{m.model}</span>
                  <span className="up-model-val">
                    {fmtTokens(m.totalTokens)} · {(m.share * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="up-bar-track">
                  <div
                    className="up-bar-fill"
                    style={{
                      width: `${Math.max(2, m.share * 100)}%`,
                      background: idx === 0 ? colors[4] : idx === 1 ? colors[3] : colors[2],
                    }}
                  />
                </div>
              </div>
            ))}
            {data.models.length === 0 && (
              <div style={{ color: 'var(--up-text-muted)', fontSize: 12 }}>暂无模型调用记录</div>
            )}
          </div>
        </div>

        <div className="up-card">
          {selectedDate ? (
            <>
              <div className="up-card-head" style={{ marginBottom: 10 }}>
                <div>
                  <span className="up-card-title">
                    {selectedDate} · {weekdayZh(selectedDate)}
                    {selectedDate === todayStr ? '（今天）' : ''}
                  </span>
                  {selectedDay && (
                    <span className="up-card-sub">
                      {fmtTokens(selectedDay.totalTokens)} · {selectedDay.turns} 轮
                    </span>
                  )}
                </div>
                <button
                  className="up-icon-btn"
                  style={{ width: 24, height: 24 }}
                  onClick={() => setSelectedDate(null)}
                  title="返回近期趋势 (Esc)"
                >
                  <X size={13} />
                </button>
              </div>

              {selectedDay ? (
                <>
                  <div className="up-spark">
                    {selectedDay.hourlyTokens.map((v, hr) => {
                      const maxH = Math.max(...selectedDay.hourlyTokens, 1);
                      const pct = v > 0 ? Math.max(8, (v / maxH) * 100) : 3;
                      return (
                        <div
                          key={hr}
                          className="up-spark-col"
                          onMouseEnter={(e) => {
                            const r = e.currentTarget.getBoundingClientRect();
                            setMiniTip({
                              text: `${String(hr).padStart(2, '0')}:00  ${v > 0 ? fmtTokens(v) : '无消耗'}`,
                              x: r.left + r.width / 2,
                              y: r.top - 6,
                            });
                          }}
                          onMouseLeave={() => setMiniTip(null)}
                        >
                          <div
                            className="up-spark-bar"
                            style={{
                              height: `${pct}%`,
                              background: v > 0 ? accentColor : 'var(--up-surface-alt)',
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="up-spark-axis">
                    <span>0h</span>
                    <span>6h</span>
                    <span>12h</span>
                    <span>18h</span>
                    <span>23h</span>
                  </div>

                  <div className="up-session-list">
                    {selectedDay.sessions.slice(0, 5).map((s) => (
                      <div key={s.id} className="up-session-row">
                        <span className="up-session-title" title={s.title}>
                          {s.title}
                        </span>
                        <span className="up-session-num">
                          {fmtTokens(s.totalTokens)} · {s.turns}轮
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div style={{ color: 'var(--up-text-muted)', padding: '24px 0', fontSize: 12 }}>
                  当天暂无使用记录（可按方向键切换至相邻日期）。
                </div>
              )}
            </>
          ) : (
            <>
              <div className="up-card-head" style={{ marginBottom: 10 }}>
                <span className="up-card-title">近期活跃节律</span>
                <span style={{ fontSize: 11.5, color: 'var(--up-text-muted)' }}>
                  最近 {recentDays.length} 个活跃日
                </span>
              </div>

              {recentDays.length > 0 ? (
                <>
                  <div className="up-spark" style={{ gap: 6, height: 86 }}>
                    {recentDays.map((d) => {
                      const val = getMetricValue(d, metric);
                      const maxV = Math.max(...recentDays.map((x) => getMetricValue(x, metric)), 1);
                      const pct = Math.max(10, (val / maxV) * 100);
                      return (
                        <div
                          key={d.date}
                          className="up-spark-col"
                          onClick={() => setSelectedDate(d.date)}
                          onMouseEnter={(e) => {
                            const r = e.currentTarget.getBoundingClientRect();
                            setMiniTip({
                              text: `${d.date} · ${fmtMetric(val, metric)}`,
                              x: r.left + r.width / 2,
                              y: r.top - 6,
                            });
                          }}
                          onMouseLeave={() => setMiniTip(null)}
                        >
                          <div
                            className="up-spark-bar"
                            style={{
                              height: `${pct}%`,
                              background: colors[getLevel(val)],
                              borderRadius: 4,
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="up-spark-axis">
                    <span>{recentDays[0]?.date.slice(5)}</span>
                    <span>点击柱条或日历格子查看当日 24h 明细</span>
                    <span>{recentDays[recentDays.length - 1]?.date.slice(5)}</span>
                  </div>

                  <div className="up-session-list">
                    {recentDays
                      .slice(-4)
                      .reverse()
                      .map((d) => (
                        <div
                          key={d.date}
                          className="up-session-row clickable"
                          onClick={() => setSelectedDate(d.date)}
                        >
                          <span className="up-session-title">
                            {d.date}（{weekdayZh(d.date)}）· {d.sessionCount} 个会话
                          </span>
                          <span className="up-session-num">
                            {fmtMetric(getMetricValue(d, metric), metric)}
                          </span>
                        </div>
                      ))}
                  </div>
                </>
              ) : (
                <div style={{ color: 'var(--up-text-muted)', padding: '24px 0', fontSize: 12 }}>
                  所选时间范围内暂无记录。
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* Non-Occluding Anchored Cell Tooltip with Pointer Arrow */}
      {hoverCell && tooltipPos && (
        <div
          className="up-tooltip"
          style={{
            left: tooltipPos.left,
            top: tooltipPos.top,
            transform: tooltipPos.place === 'top' ? 'translateY(-100%)' : 'none',
          }}
        >
          <span
            className={`up-tooltip-arrow ${tooltipPos.place}`}
            style={{ left: tooltipPos.arrowLeft }}
          />
          <div className="up-tt-date">
            <span>
              {hoverCell.date} · {weekdayZh(hoverCell.date)}
            </span>
            {hoverCell.date === todayStr && (
              <span style={{ color: accentColor, fontWeight: 600 }}>今天</span>
            )}
          </div>
          {hoverCell.usage ? (
            <>
              <div className="up-tt-main">
                {fmtMetric(getMetricValue(hoverCell.usage, metric), metric)}
              </div>
              <div className="up-tt-grid">
                <span className="up-tt-k">新输入</span>
                <span>{fmtTokens(hoverCell.usage.inputTokens)}</span>
                <span className="up-tt-k">缓存读取</span>
                <span>
                  {fmtTokens(hoverCell.usage.cacheReadTokens)} (
                  {(
                    (hoverCell.usage.cacheReadTokens /
                      Math.max(1, hoverCell.usage.inputTokens + hoverCell.usage.cacheReadTokens)) *
                    100
                  ).toFixed(0)}
                  %)
                </span>
                <span className="up-tt-k">输出生成</span>
                <span>{fmtTokens(hoverCell.usage.outputTokens)}</span>
                <span className="up-tt-k">交互 / 工具</span>
                <span>
                  {hoverCell.usage.turns} 轮 · {hoverCell.usage.toolCalls} 工具
                </span>
              </div>
            </>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--up-tooltip-sub)' }}>
              {hoverCell.date > todayStr ? '未来日期' : '当日无记录'}
            </div>
          )}
        </div>
      )}

      {/* Crisp Instant Mini Tooltip for Sparkbars */}
      {miniTip && (
        <div
          className="up-mini-tip"
          style={{
            left: Math.max(70, Math.min(miniTip.x, window.innerWidth - 70)),
            top: Math.max(36, miniTip.y),
          }}
        >
          {miniTip.text}
        </div>
      )}
    </div>
  );
};

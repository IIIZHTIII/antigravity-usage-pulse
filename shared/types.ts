export type UsageMetric = 'total' | 'effective' | 'output' | 'calls';
export type CalendarLayout = 'monthly' | 'continuous';
export type ColorPalette = 'forest' | 'ocean' | 'amber' | 'graphite';
export type UsageRange = '30d' | '90d' | 'rolling' | number;

export interface UiPrefs {
  metric?: UsageMetric;
  layout?: CalendarLayout;
  palette?: ColorPalette;
  range?: UsageRange;
}

export interface DailyUsage {
  date: string; // YYYY-MM-DD (local timezone)
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  totalTokens: number;
  effectiveTokens: number; // inputTokens + outputTokens (non-cached)
  turns: number; // USER_INPUT count
  calls: number; // PLANNER_RESPONSE count
  toolCalls: number;
  sessionCount: number;
  hourlyTokens: number[]; // 24 buckets
  models: Record<string, number>; // formatted model -> totalTokens
  sessions: {
    id: string;
    title: string;
    totalTokens: number;
    effectiveTokens: number;
    outputTokens: number;
    turns: number;
    calls: number;
  }[];
}

export interface ModelSummary {
  model: string;
  calls: number;
  totalTokens: number;
  effectiveTokens: number;
  outputTokens: number;
  share: number; // 0..1
}

export interface UsagePayload {
  generatedAt: string;
  timezone: string;
  availableYears: number[];
  selectedRange: UsageRange;
  rangeStart: string;
  rangeEnd: string;
  totals: {
    totalTokens: number;
    inputTokens: number;
    cacheReadTokens: number;
    outputTokens: number;
    effectiveTokens: number;
    cacheHitRate: number; // 0..1
    turns: number;
    calls: number;
    toolCalls: number;
    sessionCount: number;
    activeDays: number;
    currentStreak: number;
    longestStreak: number;
    peakDay: { date: string; totalTokens: number } | null;
    avgDailyActive: number;
  };
  days: DailyUsage[]; // sorted ascending by date, only active days included (UI builds full grid)
  models: ModelSummary[];
  prefs?: UiPrefs;
}

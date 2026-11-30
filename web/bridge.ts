import {
  App as McpApp,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import type { UiPrefs, UsagePayload, UsageRange } from '../shared/types';

export interface BridgeHandlers {
  onUsageData: (payload: UsagePayload) => void;
  onThemeChange: (theme: 'dark' | 'light') => void;
}

class UsageBridge {
  private app: McpApp | null = null;
  private connected = false;

  public async connect(handlers: BridgeHandlers): Promise<boolean> {
    const app = new McpApp({ name: 'Usage Pulse', version: '1.0.0' }, {});
    this.app = app;

    app.ontoolresult = (result: unknown) => {
      const r = result as { structuredContent?: UsagePayload } | null;
      if (r?.structuredContent && Array.isArray(r.structuredContent.days)) {
        handlers.onUsageData(r.structuredContent);
      }
    };

    app.onhostcontextchanged = (ctx) => {
      if (!ctx) return;
      if (ctx.theme) {
        applyDocumentTheme(ctx.theme);
        handlers.onThemeChange(ctx.theme === 'light' ? 'light' : 'dark');
      }
      if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
    };

    try {
      await app.connect();
      this.connected = true;
      const ctx = app.getHostContext();
      if (ctx?.theme) {
        applyDocumentTheme(ctx.theme);
        handlers.onThemeChange(ctx.theme === 'light' ? 'light' : 'dark');
      }
      if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
      return true;
    } catch {
      this.connected = false;
      return false;
    }
  }

  public async fetchUsage(range?: UsageRange): Promise<UsagePayload | null> {
    if (!this.app || !this.connected) return null;
    const res = (await this.app.callServerTool({
      name: 'app_get_usage',
      arguments: range !== undefined ? { range } : {},
    })) as { structuredContent?: UsagePayload };
    return res?.structuredContent ?? null;
  }

  public async savePrefs(prefs: UiPrefs): Promise<void> {
    if (!this.app || !this.connected) return;
    try {
      await this.app.callServerTool({
        name: 'app_save_prefs',
        arguments: prefs as Record<string, unknown>,
      });
    } catch {
      // non-fatal
    }
  }
}

export const usageBridge = new UsageBridge();

/// <reference types="vite/client" />

import type { PanelPayload, StateSnapshot, Theme, UiCommand } from '@shared/types';

declare global {
  interface Window {
    pidan: {
      action: <T = any>(name: string, payload?: Record<string, unknown>) => Promise<T>;
      chromeHeight: (h: number, side: number) => void;
      ready: () => void;
      onState: (fn: (state: StateSnapshot) => void) => () => void;
      onCommand: (fn: (cmd: UiCommand) => void) => () => void;
      onTheme: (fn: (theme: Theme) => void) => () => void;
      platform: string;
    };
    // 标签页内部页专用（preload/page.ts），外站页面不存在
    pidanPage?: {
      onTheme: (fn: (theme: Theme) => void) => () => void;
    };
    pidanPanel?: {
      onItems: (fn: (payload: PanelPayload) => void) => void;
      pick: (index: number) => void;
      close: () => void;
      rendered: (height: number, seq?: number) => void;
    };
  }
}

export {};

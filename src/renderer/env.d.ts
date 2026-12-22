/// <reference types="vite/client" />

import type { PanelPayload, StateSnapshot, UiCommand } from '@shared/types';

declare global {
  interface Window {
    pidan: {
      action: <T = any>(name: string, payload?: Record<string, unknown>) => Promise<T>;
      chromeHeight: (h: number, side: number) => void;
      ready: () => void;
      onState: (fn: (state: StateSnapshot) => void) => () => void;
      onCommand: (fn: (cmd: UiCommand) => void) => () => void;
      platform: string;
    };
    pidanPanel?: {
      onItems: (fn: (payload: PanelPayload) => void) => void;
      pick: (index: number) => void;
      close: () => void;
      resize: (height: number) => void;
    };
  }
}

export {};

import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import type { StateSnapshot, Theme, UiCommand } from '@shared/types';

const listeners = new Set<(state: StateSnapshot) => void>();

ipcRenderer.on('ui:state', (_event: IpcRendererEvent, state: StateSnapshot) => {
  for (const fn of listeners) {
    try {
      fn(state);
    } catch (e) {
      console.error(e);
    }
  }
});

const commandHandlers = new Set<(cmd: UiCommand) => void>();

ipcRenderer.on('ui:command', (_event: IpcRendererEvent, cmd: UiCommand) => {
  for (const fn of commandHandlers) {
    try {
      fn(cmd);
    } catch (e) {
      console.error(e);
    }
  }
});

// 书签弹窗复用这个 preload，也需要接收主题推送（外壳自己走 ui:state）
const themeHandlers = new Set<(theme: Theme) => void>();

ipcRenderer.on('page:theme', (_event: IpcRendererEvent, theme: Theme) => {
  for (const fn of themeHandlers) {
    try {
      fn(theme);
    } catch (e) {
      console.error(e);
    }
  }
});

contextBridge.exposeInMainWorld('pidan', {
  action: (name: string, payload?: Record<string, unknown>) =>
    ipcRenderer.invoke('ui:action', name, payload || {}),
  chromeHeight: (h: number, side: number) => ipcRenderer.send('ui:chrome-height', h, side),
  ready: () => ipcRenderer.send('ui:ready'),
  onState: (fn: (state: StateSnapshot) => void) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  onCommand: (fn: (cmd: UiCommand) => void) => {
    commandHandlers.add(fn);
    return () => commandHandlers.delete(fn);
  },
  onTheme: (fn: (theme: Theme) => void) => {
    themeHandlers.add(fn);
    return () => themeHandlers.delete(fn);
  },
  platform: process.platform,
});

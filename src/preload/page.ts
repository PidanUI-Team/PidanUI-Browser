import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import type { Theme } from '@shared/types';

// 主进程 tsconfig 不带 DOM 类型，这里只需要 preload 运行时的 location.protocol
declare const location: { protocol: string };

// 标签页的 WebContentsView 也会加载外站页面：只有 pidan:// 内部页才挂桥，
// 外站脚本拿不到浏览器内部通道，也少一个可被探测的全局对象。
const IS_INTERNAL = typeof location !== 'undefined' && location.protocol === 'pidan:';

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

if (IS_INTERNAL) {
  contextBridge.exposeInMainWorld('pidanPage', {
    onTheme: (fn: (theme: Theme) => void) => {
      themeHandlers.add(fn);
      return () => themeHandlers.delete(fn);
    },
  });
}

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

// ==== view-source：接管「自动换行」 ====
// Blink 给源码页的「自动换行」复选框挂了原生 change 监听：切换表格的 line-wrap 类，
// 同时经 PersistentRendererPrefsService 上报偏好。Electron 没有注册这个 Mojo 接口，
// 原生监听一触发就会以坏 IPC 消息终止渲染进程，页面随即掉进错误页。
// 源码页文档里的 location 是内层地址（看不到 view-source: 前缀），只能按页面结构识别：
// 监听器挂在 window 捕获阶段，先把事件截下来，再自己补上表格的 line-wrap 类。
interface WrapEvent {
  target: unknown;
  stopImmediatePropagation(): void;
}

interface WrapTarget {
  tagName?: string;
  checked?: boolean;
  closest?: (selector: string) => unknown;
}

// 主进程 tsconfig 没有 DOM 库，只声明这里用到的少量形状
declare const window: {
  addEventListener(type: string, listener: (event: WrapEvent) => void, capture: boolean): void;
};
declare const document: {
  querySelector(selector: string): { className: string } | null;
};

window.addEventListener(
  'change',
  (event) => {
    const target = event.target as WrapTarget | null;
    if (!target || typeof target.closest !== 'function') return;
    if (target.tagName !== 'INPUT' || !target.closest('label.line-wrap-control')) return;
    const table = document.querySelector('.source-container table');
    if (!table) return;
    // 原生监听挂在 checkbox 自身（目标阶段），必须挡住整个传播过程它才不会被调用
    event.stopImmediatePropagation();
    table.className = target.checked ? 'line-wrap' : '';
  },
  true,
);

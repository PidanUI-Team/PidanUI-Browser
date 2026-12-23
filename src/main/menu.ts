import { app, clipboard } from 'electron';
import type { BrowserWindow, ContextMenuParams, WebContents } from 'electron';
import * as panel from './panel';
import * as windowMod from './window';
import { toUrl, viewSourceUrl, type TabRecord } from './tabs';
import type { MenuItem } from '@shared/types';
import { APP_NAME } from '@shared/constants';

type MenuHandler = ((item: MenuItem | null | undefined) => void) | null;

function clip(win: BrowserWindow | null): number {
  return Math.max(0, Math.min(300, Math.floor((win ? win.getContentBounds().width : 0) - 40)));
}

/* ---------------- 页面右键 ---------------- */

export function buildPageContextMenu(tab: TabRecord, params: ContextMenuParams): void {
  if (!tab || !tab.view) return;
  const win = windowMod.getMainWindow();
  const wc: WebContents = tab.view.webContents;
  const tabs = windowMod.getTabs();
  const items: MenuItem[] = [];
  const handlers: MenuHandler[] = [];

  const add = (item: MenuItem, fn: MenuHandler) => {
    items.push(item);
    handlers.push(fn);
  };
  const sep = () => {
    if (items.length && items[items.length - 1].type !== 'separator') {
      items.push({ type: 'separator' });
      handlers.push(null); // 占位，保证 items 和 handlers 下标一一对应
    }
  };

  if (params.linkURL) {
    add({ label: '在新标签页打开链接', icon: '/icon/external' }, () => {
      if (tabs) tabs.create({ url: params.linkURL, activate: true });
    });
    add({ label: '复制链接地址', icon: '/icon/copy' }, () => clipboard.writeText(params.linkURL));
    sep();
  }

  if (params.mediaType === 'image' && params.srcURL) {
    add({ label: '图片另存为…', icon: '/icon/download' }, () => wc.downloadURL(params.srcURL));
    add({ label: '复制图片地址', icon: '/icon/copy' }, () => clipboard.writeText(params.srcURL));
    add({ label: '在新标签页打开图片', icon: '/icon/globe' }, () => {
      if (tabs) tabs.create({ url: params.srcURL, activate: true });
    });
    sep();
  }

  const flags = params.editFlags || {};
  if (params.isEditable) {
    add({ label: '撤销', accel: 'Ctrl+Z', enabled: !!flags.canUndo }, () => wc.undo());
    add({ label: '重做', accel: 'Ctrl+Y', enabled: !!flags.canRedo }, () => wc.redo());
    sep();
    add({ label: '剪切', accel: 'Ctrl+X', enabled: !!flags.canCut }, () => wc.cut());
    add({ label: '复制', accel: 'Ctrl+C', enabled: !!flags.canCopy }, () => wc.copy());
    add({ label: '粘贴', accel: 'Ctrl+V', enabled: !!flags.canPaste }, () => wc.paste());
    add({ label: '全选', accel: 'Ctrl+A', enabled: !!flags.canSelectAll }, () => wc.selectAll());
    sep();
  } else if (params.selectionText && params.selectionText.trim()) {
    const text = params.selectionText.trim();
    add({ label: '复制', accel: 'Ctrl+C', icon: '/icon/copy' }, () => wc.copy());
    add(
      {
        label: '搜索「' + (text.length > 12 ? text.slice(0, 12) + '…' : text) + '」',
        icon: '/icon/search',
      },
      () => {
        if (tabs) tabs.create({ url: toUrl(text) || text, activate: true });
      },
    );
    sep();
  }

  add({ label: '后退', accel: 'Alt+←', enabled: tab.canGoBack }, () =>
    wc.navigationHistory.goBack(),
  );
  add({ label: '前进', accel: 'Alt+→', enabled: tab.canGoForward }, () =>
    wc.navigationHistory.goForward(),
  );
  add({ label: '刷新', accel: 'Ctrl+R' }, () => wc.reload());
  sep();
  add({ label: '页面另存为…', icon: '/icon/download' }, () => wc.downloadURL(tab.url));
  add({ label: '打印…', accel: 'Ctrl+P', icon: '/icon/print' }, () => wc.print({}));
  const source = viewSourceUrl(tab.url);
  add({ label: '查看网页源代码', accel: 'Ctrl+U', icon: '/icon/code', enabled: !!source }, () => {
    if (tabs && source) tabs.create({ url: source, activate: true });
  });
  sep();
  add({ label: '检查元素', icon: '/icon/terminal' }, () => wc.inspectElement(params.x, params.y));

  // 坐标：页面内坐标 → 窗口内容坐标 → 屏幕坐标
  const box = win && !win.isDestroyed() ? win.getContentBounds() : { x: 0, y: 0 };
  const view = tab.view.getBounds();
  panel.openMenu({
    items,
    handlers,
    win,
    x: box.x + view.x + params.x,
    y: box.y + view.y + params.y,
    width: clip(win),
  });
}

/* ---------------- 顶上汉堡菜单 ---------------- */

export function appMenuSpec(): { items: MenuItem[]; handlers: MenuHandler[] } {
  const tabs = windowMod.getTabs();
  const items: MenuItem[] = [];
  const handlers: MenuHandler[] = [];
  const add = (item: MenuItem, fn: MenuHandler) => {
    items.push(item);
    handlers.push(fn);
  };
  const sep = () => {
    if (items.length && items[items.length - 1].type !== 'separator') {
      items.push({ type: 'separator' });
      handlers.push(null); // 占位，保证 items 和 handlers 下标一一对应
    }
  };

  add(
    { label: '新建标签页', accel: 'Ctrl+T', icon: '/icon/newtab' },
    () => tabs && tabs.create({}),
  );
  add({ label: '新建无痕窗口', accel: 'Ctrl+Shift+N', icon: '/icon/private' }, () =>
    windowMod.createIncognitoWindow(),
  );
  sep();
  add({ label: '历史记录', accel: 'Ctrl+H', icon: '/icon/history' }, () =>
    windowMod.openInternal('history'),
  );
  add({ label: '书签', accel: 'Ctrl+Shift+O', icon: '/icon/star' }, () =>
    windowMod.openInternal('bookmarks'),
  );
  add({ label: '下载内容', icon: '/icon/download' }, () => windowMod.openInternal('downloads'));
  add({ label: '扩展程序', icon: '/icon/extension' }, () => windowMod.openInternal('extensions'));
  sep();
  add({ label: '密码与自动填充', icon: '/icon/lock' }, () => windowMod.openInternal('passwords'));
  add({ label: '清除浏览数据…', icon: '/icon/clean' }, () => windowMod.openInternal('privacy'));
  sep();
  add({ label: '设置', icon: '/icon/settings' }, () => windowMod.openInternal('settings'));
  add({ label: '主题与外观', icon: '/icon/palette' }, () => windowMod.openInternal('theme'));
  add({ label: '搜索引擎', icon: '/icon/search' }, () => windowMod.openInternal('engines'));
  add({ label: '快捷键', icon: '/icon/keyboard' }, () => windowMod.openInternal('shortcuts'));
  sep();
  add({ label: '开发者工具', accel: 'F12', icon: '/icon/terminal' }, () => {
    const tab = tabs && tabs.active;
    if (tab && tab.view) tab.view.webContents.toggleDevTools();
  });
  const activeTab = tabs && tabs.active;
  const source = activeTab ? viewSourceUrl(activeTab.url) : null;
  add({ label: '查看网页源代码', accel: 'Ctrl+U', icon: '/icon/code', enabled: !!source }, () => {
    if (tabs && source) tabs.create({ url: source, activate: true });
  });
  sep();
  add({ label: `关于 ${APP_NAME}`, icon: '/icon/egg' }, () => windowMod.openInternal('about'));
  add({ label: '退出', danger: true }, () => app.quit());

  return { items, handlers };
}

export function showAppMenu(win: BrowserWindow | null, x?: number, y?: number): void {
  const { items, handlers } = appMenuSpec();
  const box = win && !win.isDestroyed() ? win.getContentBounds() : { x: 0, y: 0 };
  panel.openMenu({
    items,
    handlers,
    win,
    x: box.x + (x || 0),
    y: box.y + (y || 0),
    width: clip(win),
  });
}

export { panel };

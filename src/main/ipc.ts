import { clipboard, ipcMain } from 'electron';
import type { WebContents } from 'electron';
import * as windowMod from './window';
import * as settings from './store/settings';
import * as bookmarks from './store/bookmarks';
import * as history from './store/history';
import { toUrl, viewSourceUrl } from './tabs';
import { showAppMenu, panel as menuPanel } from './menu';
import * as dialog from './dialog';
import * as extensions from './extensions';
import * as sessionMod from './session';
import type { SuggestItem, UiCommand } from '@shared/types';

const closedStack: { url: string; title: string }[] = [];
const findBound = new WeakSet<WebContents>();

function activeTab() {
  const tabs = windowMod.getTabs();
  return tabs ? tabs.active : null;
}

function ensureFindListener(wc: WebContents): void {
  if (!wc || findBound.has(wc)) return;
  findBound.add(wc);
  wc.on('found-in-page', (_e, result) => {
    const w = windowMod.getMainWindow();
    if (w && !w.webContents.isDestroyed()) {
      const cmd: UiCommand = {
        type: 'find-result',
        activeMatchOrdinal: result.activeMatchOrdinal,
        matches: result.matches,
      };
      w.webContents.send('ui:command', cmd);
    }
  });
}

type ActionFn = (payload?: Record<string, any>) => unknown;

export const ACTIONS: Record<string, ActionFn> = {
  'tab.create': (p) => {
    const tabs = windowMod.getTabs();
    if (tabs) tabs.create({ url: p && p.url ? p.url : undefined, index: p && p.index });
  },
  'tab.close': (p) => {
    const tabs = windowMod.getTabs();
    if (!tabs) return;
    const tab = tabs.find(p && p.id);
    if (tab && tab.url && !tab.url.startsWith('pidan://')) {
      closedStack.push({ url: tab.url, title: tab.title });
      if (closedStack.length > 20) closedStack.shift();
    }
    tabs.close(p && p.id);
  },
  'tab.activate': (p) => {
    const tabs = windowMod.getTabs();
    if (tabs && p) tabs.activate(p.id);
  },
  'tab.move': (p) => {
    const tabs = windowMod.getTabs();
    if (tabs && p) tabs.move(p.id, p.index);
  },
  'tab.duplicate': () => {
    const tab = activeTab();
    const tabs = windowMod.getTabs();
    if (tab && tabs) tabs.create({ url: tab.url, activate: true });
  },
  'tab.reopen': () => {
    const last = closedStack.pop();
    const tabs = windowMod.getTabs();
    if (last && tabs) tabs.create({ url: last.url, activate: true });
  },
  'tab.closeOthers': () => {
    const tabs = windowMod.getTabs();
    if (!tabs) return;
    const keep = tabs.activeId;
    for (const t of tabs.tabs.slice()) {
      if (t.id !== keep) tabs.close(t.id);
    }
  },
  'nav.go': (p) => {
    const tabs = windowMod.getTabs();
    if (tabs && p) tabs.go(p.input);
  },
  'nav.back': () => {
    const tabs = windowMod.getTabs();
    if (tabs) tabs.back();
  },
  'nav.forward': () => {
    const tabs = windowMod.getTabs();
    if (tabs) tabs.forward();
  },
  'nav.reload': () => {
    const tabs = windowMod.getTabs();
    if (tabs) tabs.reload(undefined, false);
  },
  'nav.reloadHard': () => {
    const tabs = windowMod.getTabs();
    if (tabs) tabs.reload(undefined, true);
  },
  'nav.stop': () => {
    const tabs = windowMod.getTabs();
    if (tabs) tabs.stop();
  },
  'nav.home': () => {
    const tabs = windowMod.getTabs();
    if (tabs) tabs.go(settings.getSetting('homepage') || 'pidan://newtab');
  },
  'win.minimize': () => windowMod.minimize(),
  'win.toggleMax': () => windowMod.toggleMaximize(),
  'win.close': () => windowMod.closeWindow(),
  'win.newWindow': () => windowMod.createMainWindow(),
  'win.newIncognito': () => windowMod.createIncognitoWindow(),
  'win.devtools': () => {
    const w = windowMod.getMainWindow();
    if (w) w.webContents.toggleDevTools();
  },
  'page.find': (p) => {
    const tabs = windowMod.getTabs();
    const tab = activeTab();
    if (!tab || !p || !tabs) return null;
    if (!tab.view) tabs.wake(tab);
    if (!tab.view) return null;
    ensureFindListener(tab.view.webContents);
    return tab.view.webContents.findInPage(p.text, {
      forward: p.forward !== false,
      findNext: !!p.findNext,
    });
  },
  'page.findStop': () => {
    const tab = activeTab();
    if (tab && tab.view) tab.view.webContents.stopFindInPage('clearSelection');
  },
  'page.zoom': (p) => {
    const tabs = windowMod.getTabs();
    const tab = activeTab();
    if (!tab) return;
    if (!tab.view && tabs) tabs.wake(tab);
    if (!tab.view) return;
    const wc = tab.view.webContents;
    if (p && p.reset) wc.setZoomLevel(0);
    else {
      const next = Math.max(-4, Math.min(5, wc.getZoomLevel() + (p && p.delta ? p.delta : 0)));
      wc.setZoomLevel(next);
    }
  },
  'page.devtools': () => {
    const tab = activeTab();
    if (tab && tab.view) tab.view.webContents.toggleDevTools();
  },
  'page.print': () => {
    const tab = activeTab();
    if (tab && tab.view) tab.view.webContents.print({});
  },
  'page.viewSource': () => {
    const tab = activeTab();
    const tabs = windowMod.getTabs();
    if (!tab || !tabs) return;
    const target = viewSourceUrl(tab.url);
    if (target) tabs.create({ url: target, activate: true });
  },
  'page.copy': (p) => {
    if (p && p.text) clipboard.writeText(p.text);
  },
  'bookmark.toggle': () => {
    const tab = activeTab();
    if (!tab) return false;
    return bookmarks.toggle({ url: tab.url, title: tab.title, favicon: tab.favicon });
  },
  'bookmark.dialog': () => {
    const tab = activeTab();
    if (!tab) return false;
    dialog.openBookmark(windowMod.getMainWindow(), {
      url: tab.url,
      title: tab.title,
      favicon: tab.favicon,
      folders: bookmarks.folders(),
      folder: bookmarks.DEFAULT_FOLDER,
    });
    return true;
  },
  'bookmark.save': (p) => {
    if (!p || !p.url) return false;
    bookmarks.add({ url: p.url, title: p.title, favicon: p.favicon, folder: p.folder });
    windowMod.scheduleState();
    return true;
  },
  'dialog.close': () => {
    dialog.closeDialog();
  },
  'bookmark.remove': (p) => {
    if (p && p.id) bookmarks.remove(p.id);
    windowMod.scheduleState();
  },
  'bookmark.toggleBar': () => {
    const next = !settings.getSetting('showBookmarksBar');
    settings.setSettings({ showBookmarksBar: next });
    windowMod.scheduleState();
    return next;
  },
  'menu.app': (p) => {
    const w = windowMod.getMainWindow();
    if (w && p) showAppMenu(w, p.x, p.y);
  },
  'menu.tab': (p) => {
    const tabs = windowMod.getTabs();
    const w = windowMod.getMainWindow();
    if (!tabs || !w || !p) return;
    const tab = tabs.find(p.id);
    const items = [
      { label: '重新加载', icon: '/icon/reload' },
      { label: '复制标签页', icon: '/icon/copy' },
      { label: '固定标签页', enabled: false },
      { type: 'separator' as const },
      { label: '关闭标签页', accel: 'Ctrl+W', icon: '/icon/close' },
      { label: '关闭其他标签页' },
    ];
    const handlers = [
      () => tabs.reload(p.id),
      () => tab && tabs.create({ url: tab.url, activate: true }),
      null,
      null,
      () => tabs.close(p.id),
      () => ACTIONS['tab.closeOthers']({}),
    ];
    const box = w.getContentBounds();
    menuPanel.openMenu({
      items,
      handlers,
      win: w,
      x: box.x + (p.x || 0),
      y: box.y + (p.y || 0),
      width: 208,
    });
  },
  suggest: (p): SuggestItem[] => {
    const q = (p && p.q ? p.q : '').trim();
    const out: SuggestItem[] = [];
    if (!q) return out;
    const url = toUrl(q);
    const isUrl = url && !/^https?:\/\/.*(baidu|bing|google|sogou)\.com\/[sq]/i.test(url);
    if (isUrl) {
      out.push({ kind: 'url', title: q, sub: url });
    } else {
      out.push({ kind: 'search', title: q, sub: '搜索' });
    }
    for (const h of history.suggest(q, 6)) {
      out.push({ kind: 'history', title: h.title, sub: h.url });
    }
    return out.slice(0, 6);
  },
  'ui.openInternal': (p) => {
    if (p && p.name) windowMod.openInternal(p.name);
  },
  'ext.popup': (p) => {
    if (!p || !p.id) return null;
    const w = windowMod.getMainWindow();
    const b = w && !w.isDestroyed() ? w.getContentBounds() : { x: 0, y: 0, width: 1200 };
    const a = (p && p.anchor) || {};
    const relX = typeof a.rx === 'number' ? a.rx : b.width - 120;
    const relY = typeof a.ry === 'number' ? a.ry : 60;
    const anchor = {
      x: Math.round(b.x + Math.max(0, Math.min(relX - 400, b.width - 400))),
      y: Math.round(b.y + relY),
    };
    return extensions.openPopup(p.id, anchor);
  },
  'ext.toolbar': () => extensions.toolbar(sessionMod.getSession()),
  'ui.setSearchEngine': (p) => {
    if (p && p.engine) {
      settings.setSettings({ searchEngine: p.engine });
      windowMod.scheduleState();
    }
  },
};

export function registerIpc(): void {
  ipcMain.handle('ui:action', async (event, name: string, payload: Record<string, any>) => {
    const fn = ACTIONS[name];
    if (!fn) return null;
    const rec = windowMod.recordOf(event.sender);
    try {
      return await windowMod.withContext(rec, () => fn(payload || {}));
    } catch (e) {
      console.error('[ipc]', name, (e as Error).message);
      return null;
    }
  });

  ipcMain.on('ui:chrome-height', (event, h: number, side: number) => {
    windowMod.setChromeHeight(h, event.sender, side);
  });

  // 外壳脚本挂好监听后主动要一次状态：避免启动早期推送的状态丢失，界面空着
  ipcMain.on('ui:ready', (event) => {
    const rec = windowMod.recordOf(event.sender);
    if (rec) {
      windowMod.layout(rec);
      windowMod.scheduleState(rec);
    }
  });
}

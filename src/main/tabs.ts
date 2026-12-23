import { WebContentsView } from 'electron';
import type { BrowserWindow, WebContents } from 'electron';
import path from 'node:path';
import * as sessionMod from './session';
import * as history from './store/history';
import * as bookmarks from './store/bookmarks';
import * as settings from './store/settings';
import { buildPageContextMenu } from './menu';
import * as debug from './debug';
import * as appearance from './appearance';
import type { TabInfo } from '@shared/types';

let seq = 0;

export interface TabRecord {
  id: number;
  view: WebContentsView | null;
  title: string;
  url: string;
  display: string;
  favicon: string | null;
  // 图标是否来自页面 head 的显式声明；用于挡住 Chromium 对根目录 favicon.ico 的默认猜测
  faviconDeclared: boolean;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  isInternal: boolean;
  error: { code: number; desc: string; url: string } | null;
  hibernated: boolean;
  scrollY: number;
  lastActiveAt: number;
}

export interface TabManagerOptions {
  partition?: string;
  recordHistory?: boolean;
}

// 只有真实网页（http/https/file）才生成源码页地址；内部页与已经是源码页的地址不重复套壳
export function viewSourceUrl(url: string): string | null {
  const s = (url || '').trim();
  if (!s || /^view-source:/i.test(s)) return null;
  if (!/^(https?:|file:)/i.test(s)) return null;
  return 'view-source:' + s;
}

export function displayUrl(url: string): string {
  if (!url) return '';
  if (url === 'pidan://newtab' || url === 'pidan://app/pages/newtab.html') return 'pidan://newtab';
  const internal = /^pidan:\/\/([^/?#]+)\/?$/.exec(url);
  if (internal) return 'pidan://' + internal[1];
  const paged = /^pidan:\/\/app\/pages\/([^/?#]+?)(\.html)?([?#].*)?$/.exec(url);
  if (paged) return 'pidan://' + paged[1];
  return url;
}

// page-favicon-updated 只会带上 Chromium 认得的 favicon；部分站点只在 head 里用 meta 声明图标，
// 加载完成后按「link 图标 → 专用 icon meta → 社交预览图」的顺序兜底读一次。
const META_ICON_SCRIPT = `(() => {
  const base = document.baseURI;
  const resolve = (raw) => {
    const v = (raw || '').trim();
    if (!v) return '';
    try {
      const u = new URL(v, base);
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
      if (u.protocol === 'data:' && /^data:image\\//i.test(u.href)) return u.href;
    } catch {}
    return '';
  };
  const fromLink = (rels) => {
    for (const rel of rels) {
      for (const el of document.querySelectorAll('link[rel][href]')) {
        const tokens = (el.getAttribute('rel') || '').toLowerCase().split(/\\s+/);
        if (tokens.includes(rel)) {
          const url = resolve(el.getAttribute('href'));
          if (url) return url;
        }
      }
    }
    return '';
  };
  const fromMeta = (selector) => {
    for (const el of document.querySelectorAll(selector)) {
      const url = resolve(el.getAttribute('content'));
      if (url) return url;
    }
    return '';
  };
  const collect = () =>
    fromLink(['icon', 'apple-touch-icon', 'apple-touch-icon-precomposed', 'mask-icon']) ||
    fromMeta('meta[name="icon" i], meta[property="icon" i]') ||
    fromMeta(
      'meta[name="msapplication-TileImage" i], meta[name="msapplication-square310x310logo" i], meta[name="msapplication-square150x150logo" i], meta[name="msapplication-square70x70logo" i], meta[name="msapplication-wide310x150logo" i]',
    ) ||
    fromMeta(
      'meta[property="og:image" i], meta[property="og:image:url" i], meta[property="og:image:secure_url" i], meta[name="twitter:image" i], meta[name="twitter:image:src" i], meta[itemprop="image" i], meta[name="image" i], meta[name="thumbnail" i]',
    ) ||
    '';
  const first = collect();
  if (first) return Promise.resolve(first);
  // 前端框架可能在 load 之后才把 icon meta 写进 head，观察一段时间而不是只读一次
  return new Promise((done) => {
    const root = document.head || document.documentElement;
    if (!root || typeof MutationObserver === 'undefined') {
      done('');
      return;
    }
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      obs.disconnect();
      clearTimeout(timer);
      done(value);
    };
    const check = () => {
      const value = collect();
      if (value) finish(value);
    };
    const obs = new MutationObserver(check);
    obs.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['content', 'href', 'rel', 'name', 'property', 'itemprop'],
    });
    const timer = setTimeout(() => finish(collect()), 2500);
  });
})()`;

async function readMetaIcon(wc: WebContents): Promise<string | null> {
  try {
    const result: unknown = await wc.executeJavaScript(META_ICON_SCRIPT, false);
    return typeof result === 'string' && result ? result : null;
  } catch {
    return null;
  }
}

// Chromium 在页面没写图标时会直接猜站点根目录的 /favicon.ico（哪怕它 404）
function isRootFaviconGuess(icon: string, pageUrl: string): boolean {
  try {
    const a = new URL(icon);
    const b = new URL(pageUrl);
    return a.origin === b.origin && a.pathname === '/favicon.ico' && !a.search && !a.hash;
  } catch {
    return false;
  }
}

export function looksLikeUrl(input: string): boolean {
  const s = input.trim();
  if (!s) return false;
  if (/^(pidan|https?|file|ftp|about|chrome|devtools|view-source):/i.test(s)) return true;
  if (/\s/.test(s)) return false;
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(s)) return true;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?([/?#].*)?$/.test(s)) return true;
  return false;
}

export function toUrl(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  if (looksLikeUrl(s)) {
    if (/^(pidan|https?|file|ftp|about|chrome|devtools|view-source):/i.test(s)) return s;
    return 'http://' + s;
  }
  const theme = settings.getTheme();
  const engineKey =
    settings.getSetting('searchEngine') || (theme.search && theme.search.engine) || 'baidu';
  const tpl =
    (theme.search && theme.search.engines && theme.search.engines[engineKey]) ||
    'https://www.baidu.com/s?wd=%s';
  return tpl.replace('%s', encodeURIComponent(s));
}

type RadiusView = WebContentsView & { setBorderRadius?: (r: number) => void };

export class TabManager {
  win: BrowserWindow;
  partition: string;
  recordHistory: boolean;
  tabs: TabRecord[] = [];
  activeId: number | null = null;
  bounds = { x: 8, y: 116, width: 1000, height: 700 };
  changed: () => void = () => {};
  quitting = false;
  radiusSupport: boolean;
  inset: number;
  private sleepTimer: NodeJS.Timeout;

  constructor(win: BrowserWindow, opts: TabManagerOptions = {}) {
    this.win = win;
    this.partition = opts.partition || sessionMod.PERSIST;
    this.recordHistory = opts.recordHistory !== false;
    // 原生窗口外框由系统绘制，内容层不必再留透明内边距或自设圆角。
    this.radiusSupport = false;
    this.inset = 0;
    // 标签休眠：非活动标签待够时间就卸掉 WebContentsView，只留元数据，切回来再重建
    this.sleepTimer = setInterval(() => this.reap(), 20000);
    if (this.sleepTimer.unref) this.sleepTimer.unref();
  }

  newView(): WebContentsView {
    const view = new WebContentsView({
      webPreferences: {
        // 内部页靠它接收主题推送；外站页面在 preload 里按协议拦掉，不会拿到桥
        preload: path.join(__dirname, '../preload/page.js'),
        partition: this.partition,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        spellcheck: true,
      },
    });
    try {
      view.setBackgroundColor(appearance.background());
    } catch {
      /* 某些平台不支持背景色 */
    }
    if (this.radiusSupport) {
      try {
        (view as RadiusView).setBorderRadius?.(this.inset ? 12 : 0);
      } catch {
        /* 旧版 Electron 没有该方法 */
      }
    }
    return view;
  }

  sleepPolicy(): number {
    if (process.env.PIDAN_SLEEP_MIN) {
      const m = Number(process.env.PIDAN_SLEEP_MIN);
      if (Number.isFinite(m)) return m; // 调试用：直接指定分钟数
    }
    if (settings.getSetting('sleepTabs') === false) return 0;
    const n = Number(settings.getSetting('sleepMinutes'));
    if (!Number.isFinite(n) || n < 0) return 5;
    return n; // 0 = 永不休眠
  }

  find(id?: number | null): TabRecord | null {
    const target = id === undefined || id === null ? this.activeId : id;
    return this.tabs.find((t) => t.id === target) || null;
  }

  get active(): TabRecord | null {
    return this.find(this.activeId);
  }

  create(opts: { url?: string; index?: number; activate?: boolean } = {}): TabRecord {
    const url = opts.url || 'pidan://newtab';
    const view = this.newView();

    const tab: TabRecord = {
      id: ++seq,
      view,
      title: '新标签页',
      url,
      display: displayUrl(url),
      favicon: null,
      faviconDeclared: false,
      loading: false,
      canGoBack: false,
      canGoForward: false,
      isInternal: url.startsWith('pidan://'),
      error: null,
      hibernated: false,
      scrollY: 0,
      lastActiveAt: Date.now(),
    };

    this.tabs.push(tab);
    this.bind(tab);

    const index = typeof opts.index === 'number' ? opts.index : this.tabs.length - 1;
    if (opts.activate !== false) {
      if (index !== this.tabs.length - 1) {
        this.tabs.splice(this.tabs.length - 1, 1);
        this.tabs.splice(Math.max(0, Math.min(index, this.tabs.length)), 0, tab);
      }
      this.activate(tab.id);
    }

    view.webContents.loadURL(url).catch((e: Error) => {
      console.error('[tab] loadURL failed', url, e && e.message);
    });
    this.changed();
    return tab;
  }

  activate(id: number): void {
    const tab = this.find(id);
    if (!tab) return;
    if (tab.hibernated) this.wake(tab);
    const prev = this.active;
    if (prev && prev.id !== tab.id && prev.view) {
      try {
        this.win.contentView.removeChildView(prev.view);
      } catch {
        /* 视图可能已经移除 */
      }
    }
    this.activeId = id;
    tab.lastActiveAt = Date.now();
    this.raise();
    try {
      if (tab.view) tab.view.webContents.focus();
    } catch {
      /* 忽略 */
    }
    this.changed();
  }

  // 外壳与网页是两个原生 View；页面加载完成后再次置顶，避免透明窗口下外壳盖住内容层。
  raise(): void {
    const tab = this.active;
    if (!tab || !tab.view) return;
    try {
      tab.view.setVisible(true);
      this.win.contentView.addChildView(tab.view);
      tab.view.setBounds(this.bounds);
    } catch {
      /* 视图可能正在关闭 */
    }
  }

  close(id?: number | null): void {
    const target = id === undefined || id === null ? this.activeId : id;
    const idx = this.tabs.findIndex((t) => t.id === target);
    if (idx < 0) return;
    const tab = this.tabs[idx];
    if (tab.view) {
      try {
        this.win.contentView.removeChildView(tab.view);
      } catch {
        /* 忽略 */
      }
      try {
        tab.view.webContents.close();
      } catch {
        /* 忽略 */
      }
    }
    tab.view = null;
    this.tabs.splice(idx, 1);

    if (this.activeId === tab.id) {
      this.activeId = null;
      const next = this.tabs[idx] || this.tabs[idx - 1];
      if (next) this.activate(next.id);
    }

    if (this.tabs.length === 0 && !this.quitting) {
      this.create({});
      return;
    }
    this.changed();
  }

  move(id: number, toIndex: number): void {
    const from = this.tabs.findIndex((t) => t.id === id);
    if (from < 0) return;
    const [tab] = this.tabs.splice(from, 1);
    const idx = Math.max(0, Math.min(toIndex, this.tabs.length));
    this.tabs.splice(idx, 0, tab);
    this.changed();
  }

  layout(bounds: { x: number; y: number; width: number; height: number }): void {
    this.bounds = bounds;
    const tab = this.active;
    if (tab && tab.view) {
      try {
        tab.view.setBounds(bounds);
      } catch {
        /* 忽略 */
      }
    }
  }

  go(input: string, tabId?: number): void {
    const tab = this.find(tabId);
    if (!tab) return;
    const url = toUrl(input);
    if (!url) return;
    tab.error = null;
    if (tab.hibernated) {
      tab.url = url;
      tab.display = displayUrl(url);
      this.wake(tab, url);
      return;
    }
    tab.view?.webContents.loadURL(url).catch((e: Error) => {
      console.error('[tab] loadURL failed', url, e && e.message);
    });
  }

  back(tabId?: number): void {
    const tab = this.find(tabId);
    if (!tab || (!tab.view && !tab.hibernated)) return;
    if (tab.hibernated) {
      this.wake(tab);
      return;
    }
    tab.view?.webContents.navigationHistory.goBack();
  }

  forward(tabId?: number): void {
    const tab = this.find(tabId);
    if (!tab || (!tab.view && !tab.hibernated)) return;
    if (tab.hibernated) {
      this.wake(tab);
      return;
    }
    tab.view?.webContents.navigationHistory.goForward();
  }

  reload(tabId?: number, ignoreCache = false): void {
    const tab = this.find(tabId);
    if (!tab) return;
    if (tab.hibernated) {
      this.wake(tab);
      return;
    }
    if (!tab.view) return;
    if (ignoreCache) tab.view.webContents.reloadIgnoringCache();
    else tab.view.webContents.reload();
  }

  stop(tabId?: number): void {
    const tab = this.find(tabId);
    if (tab && tab.view) tab.view.webContents.stop();
  }

  // 唤醒：重建 WebContentsView 并回到原地址（顺带还原滚动位置）
  wake(tab: TabRecord | null, url?: string): void {
    if (!tab) return;
    const target = url || tab.url;
    tab.hibernated = false;
    tab.loading = true;
    tab.lastActiveAt = Date.now();
    tab.view = this.newView();
    this.bind(tab);
    const y = Math.round(tab.scrollY || 0);
    tab.scrollY = 0;
    if (y > 0) {
      tab.view.webContents.once('did-finish-load', () => {
        const v = tab.view;
        if (!v) return;
        v.webContents.executeJavaScript('window.scrollTo(0,' + y + ')').catch(() => {});
      });
    }
    tab.view.webContents.loadURL(target).catch((e: Error) => {
      console.error('[tab] wake failed', target, e && e.message);
    });
    if (tab.id === this.activeId) {
      try {
        this.win.contentView.addChildView(tab.view);
      } catch {
        /* 忽略 */
      }
      try {
        tab.view.setBounds(this.bounds);
      } catch {
        /* 忽略 */
      }
    }
    console.log('[sleep] woke', tab.id, target);
    this.changed();
  }

  // 休眠：卸掉视图释放整个渲染进程，只留 url/标题/图标/滚动位置
  async discard(tab: TabRecord | null): Promise<boolean> {
    if (!tab || tab.hibernated || !tab.view) return false;
    if (tab.id === this.activeId) return false;
    const wc = tab.view.webContents;
    try {
      if (typeof wc.isCurrentlyAudible === 'function' && wc.isCurrentlyAudible()) return false;
    } catch {
      /* 忽略 */
    }
    if (tab.loading) return false;
    let y = 0;
    try {
      y = (await wc.executeJavaScript('window.scrollY')) as number;
    } catch {
      /* 页面可能已经不可用 */
    }
    const url = (() => {
      try {
        return wc.getURL() || tab.url;
      } catch {
        return tab.url;
      }
    })();
    tab.url = url;
    tab.display = displayUrl(url);
    tab.scrollY = Number(y) || 0;
    try {
      this.win.contentView.removeChildView(tab.view);
    } catch {
      /* 忽略 */
    }
    try {
      wc.close();
    } catch {
      /* 忽略 */
    }
    tab.view = null;
    tab.hibernated = true;
    tab.loading = false;
    tab.canGoBack = false;
    tab.canGoForward = false;
    console.log('[sleep]', tab.id, url);
    this.changed();
    return true;
  }

  reap(): void {
    const mins = this.sleepPolicy();
    if (!mins) return;
    const limit = mins * 60 * 1000;
    const now = Date.now();
    for (const tab of this.tabs.slice()) {
      if (tab.id === this.activeId || tab.hibernated || !tab.view) continue;
      if (!tab.url || tab.url.startsWith('pidan://')) continue;
      if (now - (tab.lastActiveAt || 0) < limit) continue;
      this.discard(tab).catch(() => {});
    }
  }

  updateNav(tab: TabRecord): void {
    if (!tab || !tab.view) {
      if (tab) {
        tab.canGoBack = false;
        tab.canGoForward = false;
      }
      return;
    }
    const wc = tab.view.webContents;
    const nh = wc.navigationHistory;
    try {
      tab.canGoBack = nh && typeof nh.canGoBack === 'function' ? nh.canGoBack() : wc.canGoBack();
      tab.canGoForward =
        nh && typeof nh.canGoForward === 'function' ? nh.canGoForward() : wc.canGoForward();
    } catch {
      tab.canGoBack = false;
      tab.canGoForward = false;
    }
  }

  bind(tab: TabRecord): void {
    const view = tab.view;
    if (!view) return;
    const wc: WebContents = view.webContents;

    wc.on('page-title-updated', (_e, title) => {
      tab.title = title || displayUrl(tab.url);
      if (this.recordHistory) history.updateTitle(tab.url, tab.title);
      this.changed();
    });

    wc.on('page-favicon-updated', (_e, favicons) => {
      if (favicons && favicons.length) {
        const next = favicons[0];
        // 页面 head 已经声明了 icon（含 meta）时，不允许根目录 favicon.ico 的默认猜测盖掉它
        if (tab.faviconDeclared && isRootFaviconGuess(next, tab.url)) return;
        tab.favicon = next;
        this.changed();
      }
    });

    wc.on('did-start-loading', () => {
      tab.loading = true;
      this.changed();
    });

    wc.on('did-stop-loading', () => {
      tab.loading = false;
      this.updateNav(tab);
      if (tab.id === this.activeId) this.raise();
      this.changed();
    });

    wc.on('did-finish-load', () => {
      if (tab.id === this.activeId) this.raise();
      void this.loadMetaIcon(tab);
    });

    wc.on('did-navigate', (_e, url) => {
      tab.url = url;
      if (!/\/pages\/error\.html/.test(url)) {
        tab.display = displayUrl(url);
        tab.favicon = null;
        tab.faviconDeclared = false;
      }
      tab.isInternal = url.startsWith('pidan://');
      this.updateNav(tab);
      if (this.recordHistory && /^https?:/i.test(url)) history.add(url, tab.title);
      this.changed();
    });

    wc.on('did-navigate-in-page', (_e, url, isMainFrame) => {
      if (!isMainFrame) return;
      tab.url = url;
      tab.display = displayUrl(url);
      if (this.recordHistory && /^https?:/i.test(url)) history.add(url, tab.title);
      this.updateNav(tab);
      this.changed();
    });

    wc.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
      if (!isMainFrame) return;
      if (code === -3) return;
      if (url.startsWith('pidan://')) return;
      tab.error = { code, desc, url };
      tab.display = url;
      const target = `pidan://error/?url=${encodeURIComponent(url)}&code=${code}&desc=${encodeURIComponent(desc || '')}`;
      if (tab.view) tab.view.webContents.loadURL(target).catch(() => {});
      this.changed();
    });

    wc.on('render-process-gone', () => {
      tab.error = { code: -1, desc: 'render-process-gone', url: tab.url };
      const target = `pidan://error/?url=${encodeURIComponent(tab.url)}&code=-1&desc=${encodeURIComponent('页面崩溃了')}`;
      if (tab.view) tab.view.webContents.loadURL(target).catch(() => {});
      this.changed();
    });

    wc.on('context-menu', (_e, params) => {
      buildPageContextMenu(tab, params);
    });

    wc.setWindowOpenHandler(({ url }) => {
      if (/^(https?|pidan):/i.test(url)) {
        this.create({ url, activate: true });
      }
      return { action: 'deny' };
    });

    debug.logConsole(wc, 'tab' + tab.id);

    wc.on('enter-html-full-screen', () => {
      this.win.setFullScreen(true);
    });
    wc.on('leave-html-full-screen', () => {
      this.win.setFullScreen(false);
    });
  }

  // 从页面 head 的 icon 声明（link / meta）兜底；Chromium 的根目录 favicon.ico 猜测优先级最低，
  // 页面加载后再观察一段时间，等前端框架把 icon meta 注入 head
  private async loadMetaIcon(tab: TabRecord): Promise<void> {
    const view = tab.view;
    if (!view) return;
    const url = tab.url;
    if (!/^https?:/i.test(url)) return;
    const hasDeclaredFavicon = () => !!tab.favicon && !isRootFaviconGuess(tab.favicon, url);
    if (hasDeclaredFavicon()) return;
    const icon = await readMetaIcon(view.webContents);
    // 读取期间可能已经跳转、关闭，或被 page-favicon-updated 补上了真实图标
    if (!icon || tab.view !== view || tab.url !== url || hasDeclaredFavicon()) return;
    tab.favicon = icon;
    tab.faviconDeclared = true;
    this.changed();
  }

  serialize(): TabInfo[] {
    return this.tabs.map((t) => ({
      id: t.id,
      title: t.title,
      url: t.url,
      display: t.display,
      favicon: t.isInternal ? null : t.favicon,
      loading: t.loading,
      canGoBack: t.canGoBack,
      canGoForward: t.canGoForward,
      sleeping: !!t.hibernated,
      isActive: t.id === this.activeId,
    }));
  }

  get activeBookmarked(): boolean {
    const tab = this.active;
    if (!tab) return false;
    return bookmarks.has(tab.url);
  }
}

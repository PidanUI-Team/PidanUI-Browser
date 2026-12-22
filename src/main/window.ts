import { app, BrowserWindow, screen } from 'electron';
import path from 'node:path';
import * as debug from './debug';
import { TabManager } from './tabs';
import * as settings from './store/settings';
import * as bookmarks from './store/bookmarks';
import * as sessionMod from './session';
import type { StateSnapshot, ToolbarExtension, WindowState } from '@shared/types';

// 多窗口：普通窗口 + 无痕窗口各自一套标签，统一在 records 里管
interface WindowRecord {
  id: number;
  win: BrowserWindow;
  incognito: boolean;
  chromeHeight: number;
  sideWidth: number;
  tabs: TabManager | null;
  extensions: ToolbarExtension[];
  stateTimer: NodeJS.Timeout | null;
  boundsTimer: NodeJS.Timeout | null;
  resizeTimer: NodeJS.Timeout | null;
}

const records = new Map<number, WindowRecord>();
let activeId: number | null = null;
let seq = 0;
let ctx: WindowRecord | null = null; // 处理某个窗口发来的 IPC 时，临时指向那个窗口

export function current(): WindowRecord | null {
  if (ctx) return ctx;
  if (activeId && records.has(activeId)) return records.get(activeId) as WindowRecord;
  const first = records.values().next();
  return first.done ? null : first.value;
}

export function recordOf(wc: Electron.WebContents): WindowRecord | null {
  for (const r of records.values()) {
    if (r.win && !r.win.isDestroyed() && r.win.webContents === wc) return r;
  }
  return null;
}

export function getMainWindow(): BrowserWindow | null {
  const r = current();
  return r && !r.win.isDestroyed() ? r.win : null;
}

export function getTabs(): TabManager | null {
  const r = current();
  return r ? r.tabs : null;
}

export function layout(rec?: WindowRecord | null): void {
  const r = rec || current();
  if (!r || r.win.isDestroyed() || !r.tabs) return;
  const [w, h] = r.win.getContentSize();
  const max = r.win.isMaximized() || r.win.isFullScreen();
  const inset = max ? 0 : r.tabs.inset;
  // sideWidth：纵向标签栏占掉的左侧宽度，内容层要跟着右移（最大化时侧栏还在，不能归零）
  const side = Math.max(0, r.sideWidth || 0);
  r.tabs.layout({
    x: inset + side,
    y: r.chromeHeight,
    width: Math.max(1, w - inset * 2 - side),
    height: Math.max(1, h - r.chromeHeight - inset),
  });
}

function snapshot(rec: WindowRecord): StateSnapshot {
  const theme = settings.getTheme();
  return {
    tabs: rec.tabs ? rec.tabs.serialize() : [],
    activeId: rec.tabs ? rec.tabs.activeId : null,
    maximized: !rec.win.isDestroyed() && rec.win.isMaximized(),
    fullscreen: !rec.win.isDestroyed() && rec.win.isFullScreen(),
    inset: rec.tabs ? rec.tabs.inset : 8,
    radiusSupport: rec.tabs ? rec.tabs.radiusSupport : false,
    bookmarked: rec.tabs ? rec.tabs.activeBookmarked : false,
    showBookmarksBar: !!settings.getSetting('showBookmarksBar'),
    bookmarks: bookmarks.list(),
    incognito: !!rec.incognito,
    extensions: rec.extensions || [],
    theme,
  };
}

export function scheduleState(rec?: WindowRecord | null): void {
  const r = rec || current();
  if (!r) return;
  if (r.stateTimer) return;
  r.stateTimer = setTimeout(() => {
    if (!r) return;
    r.stateTimer = null;
    if (!r.win || r.win.isDestroyed()) return;
    if (r.win.webContents.isDestroyed()) return;
    const snap = snapshot(r);
    // 窗口标题跟着当前标签页走（无边框窗口看不到，但任务栏、Alt+Tab、任务管理器都用它）
    const active = r.tabs ? r.tabs.active : null;
    const name = (active && (active.title || active.display)) || '新标签页';
    const title = r.incognito ? 'PidanUI Browser（无痕） - ' + name : 'PidanUI Browser - ' + name;
    if (r.win.getTitle() !== title) r.win.setTitle(title);
    if (debug.enabled)
      console.log('[state] send', r.id, 'tabs=' + snap.tabs.length, 'active=' + snap.activeId);
    r.win.webContents.send('ui:state', snap);
  }, 16);
}

function saveBounds(rec?: WindowRecord | null): void {
  const r = rec || current();
  if (!r || !r.win || r.win.isDestroyed() || r.incognito) return;
  const b = r.win.getBounds();
  settings.setWindowState({
    width: b.width,
    height: b.height,
    x: b.x,
    y: b.y,
    maximized: r.win.isMaximized(),
  });
}

function saveBoundsDebounced(rec?: WindowRecord | null): void {
  const r = rec || current();
  if (!r) return;
  if (r.boundsTimer) clearTimeout(r.boundsTimer);
  r.boundsTimer = setTimeout(() => saveBounds(r), 500);
}

export function createWindow(opts: { incognito?: boolean; startUrl?: string } = {}): BrowserWindow {
  const incognito = !!opts.incognito;
  const saved: Partial<WindowState> = incognito ? {} : settings.getSetting('window') || {};
  let x = typeof saved.x === 'number' ? saved.x : undefined;
  let y = typeof saved.y === 'number' ? saved.y : undefined;
  const width = Math.max(900, saved.width || 1280);
  const height = Math.max(560, saved.height || 820);

  if (x !== undefined && y !== undefined) {
    const ok = screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      return (
        x! >= a.x - 60 && x! <= a.x + a.width - 120 && y! >= a.y - 20 && y! <= a.y + a.height - 120
      );
    });
    if (!ok) {
      x = undefined;
      y = undefined;
    }
  }

  const win = new BrowserWindow({
    width: incognito ? Math.min(width, 1200) : width,
    height: incognito ? Math.min(height, 800) : height,
    x: incognito ? undefined : x,
    y: incognito ? undefined : y,
    minWidth: 900,
    minHeight: 560,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    hasShadow: false,
    icon: path.join(app.getAppPath(), 'assets', 'brand', 'pidan.png'),
    title: incognito ? 'PidanUI · 无痕' : 'PidanUI Browser',
    webPreferences: {
      preload: path.join(__dirname, '../preload/shell.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: true,
    },
  });

  const rec: WindowRecord = {
    id: ++seq,
    win,
    incognito,
    chromeHeight: 116,
    sideWidth: 0,
    tabs: null,
    extensions: [],
    stateTimer: null,
    boundsTimer: null,
    resizeTimer: null,
  };
  records.set(rec.id, rec);
  activeId = rec.id;

  win.loadURL('pidan://app/shell/index.html');

  rec.tabs = new TabManager(win, {
    partition: incognito ? sessionMod.INCOGNITO_PARTITION : sessionMod.PERSIST,
    recordHistory: !incognito,
  });
  rec.tabs.changed = () => scheduleState(rec);

  win.once('ready-to-show', () => {
    rec.tabs?.raise();
    // 自动化测试（截图/执行 JS）时把窗口挪到屏幕外面、只 showInactive：
    // 不抢焦点也不挡人，但窗口算"可见"，WebContentsView 才能截到图
    const testing =
      !process.env.PIDAN_SHOW &&
      !!(
        process.env.PIDAN_SHOT ||
        process.env.PIDAN_SHOT_PAGE ||
        process.env.PIDAN_SHOT_MENU ||
        process.env.PIDAN_EXEC_SHELL
      );
    if (testing) {
      const b = win.getBounds();
      win.setBounds({ x: -4000, y: 60, width: b.width, height: b.height });
      win.showInactive();
      return;
    }
    win.show();
    if (!incognito && saved.maximized) win.maximize();
  });

  win.on('focus', () => {
    activeId = rec.id;
  });
  const relayout = () => {
    layout(rec);
    scheduleState(rec);
  };
  win.on('maximize', relayout);
  win.on('unmaximize', relayout);
  win.on('enter-full-screen', relayout);
  win.on('leave-full-screen', relayout);
  win.on('resize', () => {
    layout(rec);
    saveBoundsDebounced(rec);
  });
  win.on('move', () => saveBoundsDebounced(rec));
  win.on('close', () => {
    if (rec.tabs) rec.tabs.quitting = true;
    saveBounds(rec);
    settings.flush();
  });
  win.on('closed', () => {
    records.delete(rec.id);
    if (activeId === rec.id) {
      const next = records.values().next();
      activeId = next.done ? null : next.value.id;
    }
  });

  win.webContents.on('did-finish-load', () => {
    rec.tabs?.raise();
    scheduleState(rec);
  });
  debug.logConsole(win.webContents, incognito ? 'shell-incog' : 'shell');

  const home = settings.getSetting('homepage') || 'pidan://newtab';
  rec.tabs.create({ url: opts.startUrl || home });
  win.webContents.once('did-finish-load', () => {
    if (incognito) rec.extensions = [];
  });
  return win;
}

export function createMainWindow(startUrl?: string): BrowserWindow {
  return createWindow({ startUrl });
}

export function createIncognitoWindow(startUrl?: string): BrowserWindow {
  return createWindow({ incognito: true, startUrl });
}

export function openInternal(name: string, rec?: WindowRecord | null): void {
  const r = rec || current();
  if (!r || !r.tabs) return;
  const url = 'pidan://' + (name === 'newtab' ? 'newtab' : name) + '/';
  const exist = r.tabs.tabs.find((t) => t.url === url || t.url === url.slice(0, -1));
  if (exist) {
    r.tabs.activate(exist.id);
    return;
  }
  r.tabs.create({ url, activate: true });
}

// 图标换了之后让外壳和内部页重新加载一遍（相当于热刷新）
export function reloadAllUi(): void {
  for (const rec of records.values()) {
    if (!rec || !rec.win || rec.win.isDestroyed()) continue;
    try {
      rec.win.webContents.reload();
    } catch {
      /* 忽略 */
    }
    if (!rec.tabs) continue;
    for (const t of rec.tabs.tabs) {
      if (t && t.view && t.url && t.url.startsWith('pidan://')) {
        try {
          t.view.webContents.reload();
        } catch {
          /* 忽略 */
        }
      }
    }
  }
}

export function focusMain(argv: string[]): void {
  const r = current();
  if (!r || r.win.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (r.win.isMinimized()) r.win.restore();
  r.win.show();
  r.win.focus();
  const urlArg = (argv || []).find((a) => /^https?:\/\//i.test(a));
  if (urlArg && r.tabs) r.tabs.create({ url: urlArg, activate: true });
}

export function setChromeHeight(h: number, wc?: Electron.WebContents, side?: number): void {
  const rec = wc ? recordOf(wc) : current();
  if (!rec) return;
  const next = Math.max(40, Math.round(h));
  const nextSide = typeof side === 'number' ? Math.max(0, Math.round(side)) : rec.sideWidth || 0;
  if (Math.abs(next - rec.chromeHeight) < 1 && nextSide === (rec.sideWidth || 0)) return;
  rec.chromeHeight = next;
  rec.sideWidth = nextSide;
  layout(rec);
}

export function toggleMaximize(rec?: WindowRecord | null): void {
  const r = rec || current();
  if (!r || r.win.isDestroyed()) return;
  if (r.win.isMaximized()) r.win.unmaximize();
  else r.win.maximize();
}

export function minimize(rec?: WindowRecord | null): void {
  const r = rec || current();
  if (r && !r.win.isDestroyed()) r.win.minimize();
}

export function closeWindow(rec?: WindowRecord | null): void {
  const r = rec || current();
  if (r && !r.win.isDestroyed()) r.win.close();
}

export function beginResize(dir: string, rec?: WindowRecord | null): void {
  const r = rec || current();
  if (!r) return;
  endResize(r);
  const win = r.win;
  if (win.isDestroyed() || win.isMaximized() || win.isFullScreen()) return;
  const start = win.getBounds();
  const startPt = screen.getCursorScreenPoint();
  const MIN_W = 900;
  const MIN_H = 560;

  r.resizeTimer = setInterval(() => {
    if (win.isDestroyed()) {
      endResize(r);
      return;
    }
    const pt = screen.getCursorScreenPoint();
    const dx = pt.x - startPt.x;
    const dy = pt.y - startPt.y;
    let { x, y, width, height } = start;

    if (dir.includes('e')) width = Math.max(MIN_W, start.width + dx);
    if (dir.includes('s')) height = Math.max(MIN_H, start.height + dy);
    if (dir.includes('w')) {
      const nw = Math.max(MIN_W, start.width - dx);
      x = start.x + (start.width - nw);
      width = nw;
    }
    if (dir.includes('n')) {
      const nh = Math.max(MIN_H, start.height - dy);
      y = start.y + (start.height - nh);
      height = nh;
    }

    win.setBounds({ x, y, width, height }, false);
  }, 16);
}

export function endResize(rec?: WindowRecord | null): void {
  const r = rec || current();
  if (r && r.resizeTimer) {
    clearInterval(r.resizeTimer);
    r.resizeTimer = null;
    saveBoundsDebounced(r);
  }
}

export function withContext<T>(rec: WindowRecord | null, fn: () => T): T {
  ctx = rec || null;
  try {
    return fn();
  } finally {
    ctx = null;
  }
}

export function recordCount(): number {
  return records.size;
}

export function setExtensions(list: ToolbarExtension[]): void {
  for (const r of records.values()) {
    r.extensions = list || [];
    scheduleState(r);
  }
}

export function allRecords(): WindowRecord[] {
  return Array.from(records.values());
}

export type { WindowRecord };

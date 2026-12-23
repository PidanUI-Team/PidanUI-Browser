import { BrowserWindow, ipcMain, screen } from 'electron';
import path from 'node:path';
import * as debug from './debug';
import { getTheme } from './store/settings';
import type { MenuItem, PanelPayload } from '@shared/types';

// 自绘菜单面板：不用系统原生菜单，全部走这个透明小窗
const ROW_H = 30;
const SEP_H = 9;
const PAD_V = 12;
const PANEL_W = 236;
// 卡片四周留出的透明边距：圆角在这里裁，边缘不会出现硬色差
const PAD = 8;

type MenuHandler = ((item: MenuItem | null | undefined) => void) | null;

interface OpenMenuOptions {
  items: MenuItem[];
  handlers?: MenuHandler[];
  win?: BrowserWindow | null;
  x?: number;
  y?: number;
  width?: number;
}

let panel: BrowserWindow | null = null;
let panelReady: Promise<BrowserWindow> | null = null;
let handlers: MenuHandler[] | null = null;
let items: MenuItem[] | null = null;

function estimateHeight(list: MenuItem[]): number {
  let h = PAD_V;
  for (const it of list) h += it.type === 'separator' ? SEP_H : ROW_H;
  return Math.max(56, Math.round(h));
}

export function isOpen(): boolean {
  return !!(panel && !panel.isDestroyed() && panel.isVisible());
}

export function closePanel(): void {
  handlers = null;
  items = null;
  // 窗口留着不销毁，下次弹出来就没有创建+首屏渲染的延迟
  if (panel && !panel.isDestroyed() && panel.isVisible()) panel.hide();
}

function clampToWorkArea(
  x: number,
  y: number,
  w: number,
  h: number,
  win: BrowserWindow | null,
): { x: number; y: number } {
  let box: Electron.Rectangle | null = null;
  try {
    box = win && !win.isDestroyed() ? win.getContentBounds() : null;
  } catch {
    /* 忽略 */
  }
  if (box) {
    // 先夹在父窗口内容区里，超出就贴着边
    if (x + w > box.x + box.width) x = box.x + box.width - w - 4;
    if (y + h > box.y + box.height) y = box.y + box.height - h - 4;
    if (x < box.x + 4) x = box.x + 4;
    if (y < box.y + 4) y = box.y + 4;
  }
  const area = screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) }).workArea;
  if (x + w > area.x + area.width) x = area.x + area.width - w;
  if (y + h > area.y + area.height) y = area.y + area.height - h;
  if (x < area.x) x = area.x;
  if (y < area.y) y = area.y;
  return { x: Math.round(x), y: Math.round(y) };
}

function ensurePanel(win: BrowserWindow | null): Promise<BrowserWindow> {
  if (panel && !panel.isDestroyed() && panelReady) return panelReady;
  panel = new BrowserWindow({
    width: PANEL_W + PAD * 2,
    height: 200,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    roundedCorners: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    parent: win || undefined,
    webPreferences: {
      preload: path.join(__dirname, '../preload/panel.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  panelReady = new Promise<BrowserWindow>((resolve) => {
    panel?.webContents.once('did-finish-load', () => resolve(panel as BrowserWindow));
    panel?.loadURL('pidan://app/panel/index.html');
  });

  panel.on('blur', () => {
    if (debug.enabled) console.log('[panel] blur → close');
    if (panel && !panel.isDestroyed()) closePanel();
  });
  panel.on('closed', () => {
    panel = null;
    panelReady = null;
    handlers = null;
    items = null;
  });
  return panelReady;
}

export function openMenu(opts: OpenMenuOptions): Promise<BrowserWindow | null> | null {
  const list = opts?.items || [];
  if (!list.length) return null;

  const win = opts.win && !opts.win.isDestroyed() ? opts.win : null;
  const width = opts.width || PANEL_W;
  const height = estimateHeight(list);
  // 窗口是「卡片 + 一圈透明边」，所以整体尺寸和位置都要往外撑 PAD
  const winW = width + PAD * 2;
  const winH = height + PAD * 2;
  const at = clampToWorkArea((opts.x || 0) - PAD, (opts.y || 0) - PAD, winW, winH, win);

  items = list;
  handlers = opts.handlers || [];

  return ensurePanel(win).then((p) => {
    if (!p || p.isDestroyed()) return null;
    if (win && p.getParentWindow() !== win) {
      try {
        p.setParentWindow(win);
      } catch {
        /* 忽略 */
      }
    }
    p.setBounds({ x: at.x, y: at.y, width: winW, height: winH });
    const iconStyle = getTheme().icon?.prefer === 'mono' ? 'mono' : 'color';
    const payload: PanelPayload = { items: list, width, iconStyle };
    p.webContents.send('panel:items', payload);
    p.show();
    p.focus();
    p.webContents.focus();
    if (debug.enabled)
      console.log('[panel] open', list.length, 'items at', at.x, at.y, width + 'x' + height);
    if (debug.enabled) console.log('[panel] shown, visible=' + p.isVisible());
    return p;
  });
}

let wired = false;

export function register(): void {
  if (wired) return;
  wired = true;

  ipcMain.on('panel:pick', (event, payload: { index?: number }) => {
    if (!panel || panel.isDestroyed() || event.sender !== panel.webContents) return;
    const index = payload && typeof payload.index === 'number' ? payload.index : -1;
    const fn = handlers && handlers[index];
    const item = items && items[index];
    closePanel();
    if (typeof fn === 'function') {
      try {
        fn(item);
      } catch (e) {
        console.error('[panel] handler', (e as Error).message);
      }
    }
  });

  ipcMain.on('panel:close', (event) => {
    if (panel && !panel.isDestroyed() && event.sender === panel.webContents) closePanel();
  });

  ipcMain.on('panel:resize', (event, payload: { height?: number }) => {
    if (!panel || panel.isDestroyed() || event.sender !== panel.webContents) return;
    const h = Math.max(40, Math.round((payload && payload.height) || 0) + PAD_V) + PAD * 2;
    const b = panel.getBounds();
    if (Math.abs(b.height - h) > 2) panel.setBounds({ x: b.x, y: b.y, width: b.width, height: h });
  });
}

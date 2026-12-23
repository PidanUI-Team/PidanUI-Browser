import { BrowserWindow, ipcMain, screen } from 'electron';
import path from 'node:path';
import * as debug from './debug';
import { getTheme } from './store/settings';
import type { MenuItem, PanelPayload } from '@shared/types';

// 自绘菜单面板：不用系统原生菜单，全部走这个透明小窗
// 尺寸常量与 PanelApp.vue 的 .panel / .mrow / .msep 保持一致：
// 行高 30px，分隔线 1px + 上下各 5px 外边距 = 11px，面板上下 padding 6px、边框 1px
const ROW_H = 30;
const SEP_H = 11;
const PAD_V = 12;
const BORDER = 2;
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

// 打开菜单时先让隐藏的面板把新内容画完、量出真实高度，再一次性摆好位置并显示。
// 之前先按估算高度 show 出来、渲染完再 resize，窗口会先空一帧再跳高度，看起来像闪了两下。
let openSeq = 0;
let pendingRender: {
  seq: number;
  timer: ReturnType<typeof setTimeout>;
  resolve: (height: number | null) => void;
} | null = null;

function settlePending(height: number | null): void {
  const p = pendingRender;
  if (!p) return;
  pendingRender = null;
  clearTimeout(p.timer);
  p.resolve(height);
}

function waitRendered(seq: number): Promise<number | null> {
  return new Promise((resolve) => {
    settlePending(null);
    const timer = setTimeout(() => {
      if (pendingRender && pendingRender.seq === seq) settlePending(null);
    }, 240);
    pendingRender = { seq, timer, resolve };
  });
}

function estimateHeight(list: MenuItem[]): number {
  let h = PAD_V + BORDER;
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
  const originX = (opts.x || 0) - PAD;
  const originY = (opts.y || 0) - PAD;
  // 估算高度只用于先摆个大概位置，真正显示前会按实测高度重新夹一次
  const at = clampToWorkArea(originX, originY, winW, height + PAD * 2, win);

  items = list;
  handlers = opts.handlers || [];
  const mySeq = ++openSeq;

  return ensurePanel(win).then(async (p) => {
    if (!p || p.isDestroyed()) return null;
    // 连续打开两次时只让最新的一次继续，旧回调退出，免得旧菜单盖回去
    if (mySeq !== openSeq) return null;
    if (win && p.getParentWindow() !== win) {
      try {
        p.setParentWindow(win);
      } catch {
        /* 忽略 */
      }
    }
    p.setBounds({ x: at.x, y: at.y, width: winW, height: height + PAD * 2 });
    const theme = getTheme();
    const iconStyle = theme.icon?.prefer === 'mono' ? 'mono' : 'color';
    const payload: PanelPayload = { items: list, width, iconStyle, theme, seq: mySeq };
    const wasVisible = p.isVisible();
    p.webContents.send('panel:items', payload);
    const measured = await waitRendered(mySeq);
    if (mySeq !== openSeq || p.isDestroyed()) return null;
    const cardH = measured && measured > 0 ? measured : height;
    const winH = cardH + PAD * 2;
    const pos = clampToWorkArea(originX, originY, winW, winH, win);
    p.setBounds({ x: pos.x, y: pos.y, width: winW, height: winH });
    // 隐藏状态下内容、主题和尺寸都已经就位，show 出来就是最终样子，不会再跳
    if (!wasVisible && !p.isVisible()) p.show();
    p.focus();
    p.webContents.focus();
    if (debug.enabled)
      console.log(
        '[panel] open',
        list.length,
        'items at',
        pos.x,
        pos.y,
        width + 'x' + cardH,
        'measured=' + measured,
      );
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

  ipcMain.on('panel:rendered', (event, payload: { height?: number; seq?: number }) => {
    if (!panel || panel.isDestroyed() || event.sender !== panel.webContents) return;
    if (!pendingRender || !payload || payload.seq !== pendingRender.seq) return;
    const h = Math.round(Number(payload.height) || 0);
    settlePending(h > 0 ? h : null);
  });
}

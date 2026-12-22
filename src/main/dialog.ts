// 收藏对话框：一个居中的独立透明小窗（内容区是原生 WebContentsView，画在外壳里会被盖住）
import { BrowserWindow } from 'electron';
import path from 'node:path';

export interface BookmarkDialogInfo {
  url?: string;
  title?: string;
  favicon?: string | null;
  folders?: string[];
  folder?: string;
}

let dlg: BrowserWindow | null = null;

export function closeDialog(): void {
  if (dlg && !dlg.isDestroyed()) dlg.close();
  dlg = null;
}

export function isOpen(): boolean {
  return !!(dlg && !dlg.isDestroyed() && dlg.isVisible());
}

export function openBookmark(win: BrowserWindow | null, info: BookmarkDialogInfo): BrowserWindow {
  closeDialog();
  const W = 420;
  const H = 258;
  let x: number | undefined;
  let y: number | undefined;
  try {
    const b = win && !win.isDestroyed() ? win.getContentBounds() : null;
    if (b) {
      x = Math.round(b.x + (b.width - W) / 2);
      y = Math.round(b.y + (b.height - H) / 2 - 30);
    }
  } catch {
    /* 忽略 */
  }

  dlg = new BrowserWindow({
    width: W,
    height: H,
    x,
    y,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    roundedCorners: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: true,
    show: false,
    parent: win && !win.isDestroyed() ? win : undefined,
    webPreferences: {
      preload: path.join(__dirname, '../preload/shell.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  const q =
    '?url=' +
    encodeURIComponent(info?.url || '') +
    '&title=' +
    encodeURIComponent(info?.title || '') +
    '&favicon=' +
    encodeURIComponent(info?.favicon || '') +
    '&folder=' +
    encodeURIComponent(info?.folder || '书签栏') +
    '&folders=' +
    encodeURIComponent(JSON.stringify(info?.folders || ['书签栏']));
  dlg.loadURL('pidan://bookmark/' + q);
  dlg.once('ready-to-show', () => {
    if (!dlg || dlg.isDestroyed()) return;
    dlg.show();
    dlg.focus();
  });
  dlg.on('closed', () => {
    dlg = null;
  });
  return dlg;
}

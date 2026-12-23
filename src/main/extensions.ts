import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog } from 'electron';
import type { Session } from 'electron';
import * as crx from './crx';
import * as sessionMod from './session';
import * as windowMod from './window';
import type { ExtensionInfo, ToolbarExtension } from '@shared/types';

interface ExtensionLike {
  id: string;
  name: string;
  version: string;
  path: string;
  manifest?: Record<string, unknown>;
}

interface ActionManifest {
  default_icon?: string | Record<string, string>;
  default_popup?: string;
  default_title?: string;
}

export function extRoot(): string {
  const dir = path.join(app.getPath('userData'), 'extensions');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function allExtensions(ses: Session | null | undefined): ExtensionLike[] {
  if (!ses) return [];
  try {
    return (ses.extensions.getAllExtensions() || []) as unknown as ExtensionLike[];
  } catch {
    return [];
  }
}

export async function loadExtensions(ses: Session | null | undefined): Promise<ExtensionLike[]> {
  if (!ses) return [];
  const root = extRoot();
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const loaded: ExtensionLike[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(root, entry.name);
    if (!fs.existsSync(path.join(dir, 'manifest.json'))) continue;
    try {
      const ext = (await ses.extensions.loadExtension(dir, {
        allowFileAccess: true,
      })) as unknown as ExtensionLike;
      loaded.push(ext);
      console.log('[ext] loaded', ext.name, ext.version);
    } catch (e) {
      console.warn('[ext] load failed', entry.name, (e as Error).message);
    }
  }
  return loaded;
}

export function list(ses: Session | null | undefined): ExtensionInfo[] {
  return allExtensions(ses).map((e) => ({
    id: e.id,
    name: e.name,
    version: e.version,
    path: e.path,
    manifest: e.manifest
      ? { name: String(e.manifest.name || ''), version: String(e.manifest.version || '') }
      : null,
  }));
}

export async function installFromFolder(ses: Session): Promise<Record<string, unknown>> {
  const w = windowMod.getMainWindow();
  const opts: Electron.OpenDialogOptions = {
    title: '选择已解压的扩展目录（里面要有 manifest.json）',
    properties: ['openDirectory'],
  };
  const res = w ? await dialog.showOpenDialog(w, opts) : await dialog.showOpenDialog(opts);
  if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
  const src = res.filePaths[0];
  if (!fs.existsSync(path.join(src, 'manifest.json'))) {
    return { ok: false, error: '这个目录里没有 manifest.json，不是扩展目录' };
  }
  const name = path.basename(src);
  const dest = path.join(extRoot(), name);
  try {
    if (fs.existsSync(dest)) {
      fs.rmSync(path.resolve(dest), { recursive: true, force: true });
    }
    fs.cpSync(src, dest, { recursive: true });
    const ext = (await ses.extensions.loadExtension(dest, {
      allowFileAccess: true,
    })) as unknown as ExtensionLike;
    return { ok: true, name: ext.name, version: ext.version, id: ext.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export function remove(ses: Session, id: string): boolean {
  try {
    const before = allExtensions(ses).find((e) => e.id === id);
    ses.extensions.removeExtension(id);
    if (before && before.path) {
      try {
        fs.rmSync(before.path, { recursive: true, force: true });
      } catch {
        /* 忽略 */
      }
    }
    return true;
  } catch {
    return false;
  }
}

// ---- 工具栏图标与 popup ----

function actionOf(ext: ExtensionLike | null | undefined): ActionManifest | null {
  const m = (ext && ext.manifest) || {};
  return ((m.action || m.browser_action) as ActionManifest | undefined) || null;
}

function iconFileFor(ext: ExtensionLike): string | null {
  const action = actionOf(ext);
  if (!action || !action.default_icon || !ext.path) return null;
  let rel: string | undefined;
  if (typeof action.default_icon === 'object') {
    const keys = Object.keys(action.default_icon).sort((a, b) => Number(b) - Number(a));
    rel = action.default_icon[keys[0]];
  } else {
    rel = action.default_icon;
  }
  if (!rel) return null;
  let target = path.join(ext.path, rel);
  if (!fs.existsSync(target)) {
    const alt = path.join(ext.path, 'icons');
    if (fs.existsSync(alt)) {
      const found = fs
        .readdirSync(alt)
        .filter((f) => /\.(png|jpg|jpeg|svg|webp)$/i.test(f))
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0];
      if (found) target = path.join(alt, found);
    }
  }
  try {
    if (fs.existsSync(target) && path.resolve(target).startsWith(path.resolve(ext.path)))
      return target;
  } catch {
    /* 忽略 */
  }
  return null;
}

function findExt(id: string): { ext: ExtensionLike; ses: Session } | null {
  const sessions: Session[] = [sessionMod.getSession()];
  try {
    sessions.push(sessionMod.getIncognitoSession());
  } catch {
    /* 忽略 */
  }
  for (const ses of sessions) {
    if (!ses) continue;
    const hit = allExtensions(ses).find((e) => e.id === id);
    if (hit) return { ext: hit, ses };
  }
  return null;
}

export function iconFile(id: string): string | null {
  const hit = findExt(id);
  return hit ? iconFileFor(hit.ext) : null;
}

export function toolbar(ses: Session | null | undefined): ToolbarExtension[] {
  return allExtensions(ses).map((e) => {
    const action = actionOf(e);
    return {
      id: e.id,
      name: e.name,
      version: e.version,
      icon: iconFileFor(e) ? '/exticon/' + e.id : null,
      popup: action && action.default_popup ? action.default_popup : null,
      title: (action && action.default_title) || e.name,
    };
  });
}

let popupWin: BrowserWindow | null = null;

export function openPopup(
  id: string,
  anchor?: { x?: number; y?: number },
): { ok: boolean; error?: string } {
  const hit = findExt(id);
  if (!hit) return { ok: false, error: '扩展没在运行' };
  const action = actionOf(hit.ext);
  if (!action || !action.default_popup) return { ok: false, error: '这个扩展没有弹窗页面' };
  if (popupWin && !popupWin.isDestroyed()) {
    popupWin.close();
    popupWin = null;
  }
  const ax = anchor && typeof anchor.x === 'number' ? Math.round(anchor.x) : undefined;
  const ay = anchor && typeof anchor.y === 'number' ? Math.round(anchor.y) : undefined;
  popupWin = new BrowserWindow({
    width: 400,
    height: 540,
    x: ax,
    y: ay,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    backgroundColor: '#FFFFFF',
    webPreferences: {
      partition: sessionMod.PERSIST,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  popupWin.setMenuBarVisibility(false);
  popupWin.loadURL(`chrome-extension://${hit.ext.id}/${action.default_popup}`);
  popupWin.on('blur', () => {
    if (popupWin && !popupWin.isDestroyed()) popupWin.close();
  });
  popupWin.on('closed', () => {
    popupWin = null;
  });
  return { ok: true };
}

// ---- 商店 / crx / zip 安装 ----

export const STORES = {
  chrome: {
    home: 'https://chromewebstore.google.com/',
    crx: (id: string) =>
      'https://clients2.google.com/service/update2/crx?response=redirect&prodversion=156.0.0.0&acceptformat=crx2,crx3&x=id%3D' +
      encodeURIComponent(id) +
      '%26installsource%3Dondemand%26uc',
  },
  edge: {
    home: 'https://microsoftedge.microsoft.com/addons/Microsoft-Edge-Extensions-Home',
    crx: (id: string) =>
      'https://edge.microsoft.com/extensionwebstorebase/v1/crx?response=redirect&prodversion=156.0.0.0&acceptformat=crx3&x=id%3D' +
      encodeURIComponent(id) +
      '%26installsource%3Dondemand%26uc',
  },
};

export function storeOf(url: string): 'chrome' | 'edge' | null {
  const u = String(url || '');
  if (/chromewebstore\.google\.com|chrome\.google\.com\/webstore/.test(u)) return 'chrome';
  if (/microsoftedge\.microsoft\.com\/addons/.test(u)) return 'edge';
  return null;
}

// 商店详情页链接 -> 扩展 ID（末尾那串 a-p 的 32 位）
export function idFromInput(input: string): string | null {
  const s = String(input || '').trim();
  if (/^[a-p]{32}$/.test(s)) return s;
  const m = s.match(/([a-p]{32})/);
  return m ? m[1] : null;
}

async function fetchBuf(url: string, timeout = 20000): Promise<Buffer> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeout);
  try {
    const res = await fetch(url, {
      signal: ac.signal,
      redirect: 'follow',
      headers: {
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36 Edg/156.0.0.0',
      },
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return Buffer.from(await res.arrayBuffer());
  } finally {
    clearTimeout(t);
  }
}

export async function installBuffer(
  ses: Session,
  buf: Buffer,
  hint?: string,
): Promise<{
  ok: boolean;
  error?: string;
  id?: string;
  name?: string;
  version?: string;
  mv?: unknown;
}> {
  const tmp = path.join(extRoot(), '.unpack-' + Date.now());
  let unpacked: { dir: string; manifest: Record<string, unknown> };
  try {
    unpacked = crx.unpackTo(buf, tmp);
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    return { ok: false, error: (e as Error).message };
  }
  const { dir, manifest } = unpacked;
  const name = crx.safeName(crx.localizeName(manifest, dir) || hint, 'extension');
  const dest = path.join(extRoot(), name);
  try {
    const old = allExtensions(ses).find(
      (e) => e.path && path.resolve(e.path) === path.resolve(dest),
    );
    if (old) {
      try {
        ses.extensions.removeExtension(old.id);
      } catch {
        /* 忽略 */
      }
    }
    fs.rmSync(dest, { recursive: true, force: true });
    fs.renameSync(dir, dest);
    fs.rmSync(tmp, { recursive: true, force: true });
    const ext = (await ses.extensions.loadExtension(dest, {
      allowFileAccess: true,
    })) as unknown as ExtensionLike;
    console.log('[ext] installed', ext.name, ext.version);
    return {
      ok: true,
      id: ext.id,
      name: ext.name,
      version: ext.version,
      mv: manifest.manifest_version,
    };
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    return { ok: false, error: (e as Error).message };
  }
}

export async function installFromFile(
  ses: Session,
  file: string,
): Promise<Record<string, unknown>> {
  const buf = fs.readFileSync(file);
  return installBuffer(ses, buf, path.basename(file).replace(/\.(crx|zip)$/i, ''));
}

export async function installFromPicker(ses: Session): Promise<Record<string, unknown>> {
  const w = windowMod.getMainWindow();
  const opts: Electron.OpenDialogOptions = {
    title: '选择扩展安装包（.crx / .zip）',
    properties: ['openFile'],
    filters: [{ name: '扩展安装包', extensions: ['crx', 'zip'] }],
  };
  const res = w ? await dialog.showOpenDialog(w, opts) : await dialog.showOpenDialog(opts);
  if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
  return installFromFile(ses, res.filePaths[0]);
}

// 按商店链接 / 扩展 ID 从商店拉 crx
export async function installFromStore(
  ses: Session,
  input: string,
): Promise<Record<string, unknown>> {
  const s = String(input || '').trim();
  const id = idFromInput(s);
  const tries: [string, string][] = [];
  if (id) {
    const store = storeOf(s);
    if (store === 'edge') tries.push(['Edge', STORES.edge.crx(id)]);
    else if (store === 'chrome') tries.push(['Chrome', STORES.chrome.crx(id)]);
    else {
      tries.push(['Chrome', STORES.chrome.crx(id)]);
      tries.push(['Edge', STORES.edge.crx(id)]);
    }
  } else if (/^https?:\/\//i.test(s) && /\.crx(\?|$)/i.test(s)) {
    tries.push(['直链', s]);
  } else {
    return { ok: false, error: '认不出这个链接，贴个商店详情页地址或者 32 位扩展 ID' };
  }

  const errors: string[] = [];
  for (const [label, url] of tries) {
    try {
      const buf = await fetchBuf(url);
      if (buf.length < 64 || buf.toString('ascii', 0, 4) !== 'Cr24') {
        errors.push(label + '：返回的不是 crx');
        continue;
      }
      const res = await installBuffer(ses, buf, id || undefined);
      if (res.ok) return { ...res, from: label };
      errors.push(label + '：' + res.error);
    } catch (e) {
      const err = e as Error;
      const msg = err.name === 'AbortError' ? '超时（网络到不了商店）' : err.message;
      errors.push(label + '：' + msg);
    }
  }
  return { ok: false, error: errors.join(' / ') };
}

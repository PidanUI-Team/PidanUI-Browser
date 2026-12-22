import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import type { Bookmark } from '@shared/types';

let items: Bookmark[] = [];
let file = '';
let timer: NodeJS.Timeout | null = null;

export function load(): Bookmark[] {
  file = path.join(app.getPath('userData'), 'bookmarks.json');
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    items = Array.isArray(raw) ? (raw as Bookmark[]) : [];
  } catch {
    items = [];
  }
  return items;
}

export function list(): Bookmark[] {
  return items;
}

export function has(url: string): boolean {
  return items.some((b) => b.url === url);
}

export const DEFAULT_FOLDER = '书签栏';

export function folders(): string[] {
  const set = new Set<string>([DEFAULT_FOLDER]);
  for (const b of items) if (b.folder) set.add(b.folder);
  return [...set];
}

export function add(input: {
  url?: string;
  title?: string;
  favicon?: string | null;
  folder?: string;
}): Bookmark | null {
  const { url, title, favicon, folder } = input;
  if (!url || url.startsWith('pidan://')) return null;
  const exist = items.find((b) => b.url === url);
  if (exist) {
    if (folder && exist.folder !== folder) {
      exist.folder = folder;
      save();
    }
    return exist;
  }
  const item: Bookmark = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    url,
    title: title || url,
    favicon: favicon || null,
    folder: folder || DEFAULT_FOLDER,
    added: Date.now(),
  };
  items.push(item);
  save();
  return item;
}

export function remove(id: string): boolean {
  const idx = items.findIndex((b) => b.id === id);
  if (idx >= 0) {
    items.splice(idx, 1);
    save();
    return true;
  }
  return false;
}

export function removeByUrl(url: string): boolean {
  const idx = items.findIndex((b) => b.url === url);
  if (idx >= 0) {
    items.splice(idx, 1);
    save();
    return true;
  }
  return false;
}

export function toggle(input: { url: string; title?: string; favicon?: string | null }): boolean {
  if (has(input.url)) {
    removeByUrl(input.url);
    return false;
  }
  add(input);
  return true;
}

export function reorder(ids: string[]): void {
  const map = new Map(items.map((b) => [b.id, b]));
  const next: Bookmark[] = [];
  for (const id of ids) {
    const it = map.get(id);
    if (it) {
      next.push(it);
      map.delete(id);
    }
  }
  for (const it of map.values()) next.push(it);
  items = next;
  save();
}

function save(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(flush, 600);
}

export function flush(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!file) return;
  try {
    fs.writeFileSync(file, JSON.stringify(items, null, 2), 'utf8');
  } catch (e) {
    console.error('[bookmarks] save failed', (e as Error).message);
  }
}

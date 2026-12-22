import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import type { DownloadItem } from 'electron';
import type { DownloadRecord } from '@shared/types';

let items: DownloadRecord[] = [];
let file = '';
let timer: NodeJS.Timeout | null = null;
let seq = 0;

export function load(): DownloadRecord[] {
  file = path.join(app.getPath('userData'), 'downloads.json');
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    items = Array.isArray(raw) ? (raw as DownloadRecord[]) : [];
  } catch {
    items = [];
  }
  for (const it of items) {
    if (it.state === 'progressing') it.state = 'interrupted';
  }
  return items;
}

export function track(item: DownloadItem): DownloadRecord {
  seq += 1;
  const id = 'd' + Date.now().toString(36) + seq;
  const rec: DownloadRecord = {
    id,
    filename: item.getFilename(),
    url: item.getURL(),
    savePath: '',
    total: item.getTotalBytes(),
    received: item.getReceivedBytes(),
    state: 'progressing',
    started: Date.now(),
    mime: item.getMimeType(),
  };
  items.unshift(rec);
  if (items.length > 300) items.length = 300;

  item.on('updated', (_e, state) => {
    rec.received = item.getReceivedBytes();
    rec.total = item.getTotalBytes();
    rec.state = state === 'interrupted' ? 'interrupted' : 'progressing';
    rec.savePath = item.getSavePath() || rec.savePath;
    save();
  });

  item.once('done', (_e, state) => {
    rec.state = state as DownloadRecord['state'];
    rec.savePath = item.getSavePath();
    rec.received = item.getReceivedBytes();
    rec.total = item.getTotalBytes() || rec.received;
    rec.done = Date.now();
    flush();
  });

  return rec;
}

export function list(): DownloadRecord[] {
  return items;
}

export function remove(id: string): boolean {
  const idx = items.findIndex((d) => d.id === id);
  if (idx >= 0) {
    items.splice(idx, 1);
    flush();
    return true;
  }
  return false;
}

export function clearFinished(): void {
  items = items.filter((d) => d.state === 'progressing');
  flush();
}

export function get(id: string): DownloadRecord | undefined {
  return items.find((d) => d.id === id);
}

function save(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(flush, 1500);
}

export function flush(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!file) return;
  try {
    fs.writeFileSync(file, JSON.stringify(items), 'utf8');
  } catch (e) {
    console.error('[downloads] save failed', (e as Error).message);
  }
}

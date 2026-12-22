import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import type { HistoryItem, HistorySite } from '@shared/types';

const MAX_ITEMS = 20000;
const DEDUPE_MS = 60 * 1000;

let items: HistoryItem[] = [];
let file = '';
let timer: NodeJS.Timeout | null = null;

export function load(): HistoryItem[] {
  file = path.join(app.getPath('userData'), 'history.json');
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    items = Array.isArray(raw) ? (raw as HistoryItem[]) : [];
  } catch {
    items = [];
  }
  return items;
}

function isRecordable(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('pidan://')) return false;
  if (url.startsWith('devtools://')) return false;
  if (url.startsWith('about:')) return false;
  return /^https?:/i.test(url);
}

export function add(url: string, title: string): void {
  if (!isRecordable(url)) return;
  const now = Date.now();
  const head = items[0];
  if (head && head.url === url && now - head.time < DEDUPE_MS) {
    if (title && head.title !== title) head.title = title;
    save();
    return;
  }
  items.unshift({
    id: now.toString(36) + Math.random().toString(36).slice(2, 6),
    url,
    title: title || url,
    time: now,
  });
  if (items.length > MAX_ITEMS) items.length = MAX_ITEMS;
  save();
}

export function updateTitle(url: string, title: string): void {
  if (!url || !title) return;
  const hit = items.find((x) => x.url === url);
  if (hit && hit.title !== title) {
    hit.title = title;
    save();
  }
}

export function query(q: string, limit = 200): HistoryItem[] {
  const kw = (q || '').trim().toLowerCase();
  const out: HistoryItem[] = [];
  for (const it of items) {
    if (!kw || it.url.toLowerCase().includes(kw) || it.title.toLowerCase().includes(kw)) {
      out.push(it);
      if (out.length >= limit) break;
    }
  }
  return out;
}

export function suggest(q: string, limit = 6): HistoryItem[] {
  const kw = (q || '').trim().toLowerCase();
  if (!kw) return [];
  const scored: { score: number; item: HistoryItem }[] = [];
  for (const it of items) {
    const u = it.url.toLowerCase();
    const t = it.title.toLowerCase();
    let score = -1;
    if (u.includes(kw)) score = 100 - u.indexOf(kw);
    if (t.includes(kw)) score = Math.max(score, 90 - t.indexOf(kw));
    if (u.startsWith(kw)) score += 40;
    if (score > 0) scored.push({ score, item: it });
  }
  scored.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const out: HistoryItem[] = [];
  for (const s of scored) {
    if (seen.has(s.item.url)) continue;
    seen.add(s.item.url);
    out.push(s.item);
    if (out.length >= limit) break;
  }
  return out;
}

export function clear(): void {
  items = [];
  flush();
}

export function removeItem(id: string): number {
  const idx = items.findIndex((x) => x.id === id);
  if (idx < 0) return 0;
  items.splice(idx, 1);
  save();
  return 1;
}

export function removeUrl(url: string): number {
  const before = items.length;
  items = items.filter((x) => x.url !== url);
  save();
  return before - items.length;
}

// 按站点聚合，给历史页的「常去站点」用
export function sites(limit = 40): HistorySite[] {
  const map = new Map<string, HistorySite>();
  for (const it of items) {
    let host = '';
    try {
      host = new URL(it.url).hostname.replace(/^www\./, '');
    } catch {
      continue;
    }
    if (!host) continue;
    const rec = map.get(host);
    if (!rec) map.set(host, { host, count: 1, last: it.time, title: it.title, url: it.url });
    else {
      rec.count++;
      if (it.time > rec.last) {
        rec.last = it.time;
        rec.title = it.title;
        rec.url = it.url;
      }
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export function count(): number {
  return items.length;
}

function save(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(flush, 1200);
}

export function flush(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!file) return;
  try {
    fs.writeFileSync(file, JSON.stringify(items), 'utf8');
  } catch (e) {
    console.error('[history] save failed', (e as Error).message);
  }
}

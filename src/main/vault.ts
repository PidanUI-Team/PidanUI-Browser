import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import type { VaultEntry, VaultSaveBody, VaultStatus } from '@shared/types';

// 密码库：PBKDF2-SHA256 派生主密钥 → AES-256-GCM 加密整个条目表
// 文件再用 safeStorage（Windows 上是 DPAPI）包一层，绑当前系统账户，拷走也解不开
const ITER = 150000;
const FILE = 'vault.bin';

interface VaultEnvelope {
  v: number;
  kdf: string;
  iter: number;
  salt: string;
  blob: string;
  updated: number;
}

let key: Buffer | null = null;
let entries: VaultEntry[] | null = null;
let masterSalt: Buffer | null = null;

function file(): string {
  return path.join(app.getPath('userData'), FILE);
}

function derive(master: string, salt: Buffer): Buffer {
  return crypto.pbkdf2Sync(String(master), salt, ITER, 32, 'sha256');
}

function seal(k: Buffer, obj: VaultEntry[]): Buffer {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', k, iv);
  const body = Buffer.concat([c.update(Buffer.from(JSON.stringify(obj), 'utf8')), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}

function open_(k: Buffer, buf: Buffer): VaultEntry[] {
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const body = buf.subarray(28);
  const d = crypto.createDecipheriv('aes-256-gcm', k, iv);
  d.setAuthTag(tag);
  return JSON.parse(Buffer.concat([d.update(body), d.final()]).toString('utf8')) as VaultEntry[];
}

function readEnvelope(): VaultEnvelope | null {
  const f = file();
  if (!fs.existsSync(f)) return null;
  const raw = fs.readFileSync(f);
  try {
    const env = JSON.parse(raw.toString('utf8')) as VaultEnvelope;
    if (env && env.v) return env;
  } catch {
    /* 可能是 safeStorage 密文 */
  }
  if (safeStorage && safeStorage.isEncryptionAvailable()) {
    try {
      const env = JSON.parse(safeStorage.decryptString(raw)) as VaultEnvelope;
      if (env && env.v) return env;
    } catch {
      /* 密文损坏 */
    }
  }
  return null;
}

function writeEnvelope(env: VaultEnvelope): void {
  const text = JSON.stringify(env);
  if (safeStorage && safeStorage.isEncryptionAvailable()) {
    fs.writeFileSync(file(), safeStorage.encryptString(text));
  } else {
    fs.writeFileSync(file(), text, 'utf8');
  }
}

function exists(): boolean {
  return !!readEnvelope();
}

function isUnlocked(): boolean {
  return !!key;
}

function persist(): void {
  if (!key || !masterSalt || !entries) return;
  const env: VaultEnvelope = {
    v: 1,
    kdf: 'pbkdf2-sha256',
    iter: ITER,
    salt: masterSalt.toString('base64'),
    blob: seal(key, entries).toString('base64'),
    updated: Date.now(),
  };
  writeEnvelope(env);
}

export function create(master: string): { ok: boolean; error?: string } {
  if (!master || String(master).length < 6) return { ok: false, error: '主密码至少 6 位' };
  if (exists()) return { ok: false, error: '密码库已经存在了' };
  masterSalt = crypto.randomBytes(16);
  key = derive(master, masterSalt);
  entries = [];
  persist();
  return { ok: true };
}

export function unlock(master: string): { ok: boolean; error?: string; count?: number } {
  const env = readEnvelope();
  if (!env) return { ok: false, error: '还没有密码库' };
  const salt = Buffer.from(env.salt, 'base64');
  const k = derive(master, salt);
  try {
    const list = open_(k, Buffer.from(env.blob, 'base64'));
    masterSalt = salt;
    key = k;
    entries = Array.isArray(list) ? list : [];
    return { ok: true, count: entries.length };
  } catch {
    return { ok: false, error: '主密码不对' };
  }
}

export function lock(): { ok: boolean } {
  key = null;
  entries = null;
  masterSalt = null;
  return { ok: true };
}

export function destroy(): { ok: boolean } {
  lock();
  try {
    fs.rmSync(file(), { force: true });
  } catch {
    /* 文件不存在 */
  }
  return { ok: true };
}

function require_(): VaultEntry[] {
  if (!key || !entries) throw new Error('密码库还没解锁');
  return entries;
}

export function list(): Omit<VaultEntry, 'pass'>[] {
  const rows = require_();
  return rows
    .slice()
    .sort((a, b) => (a.site || '').localeCompare(b.site || '', 'zh'))
    .map((e) => ({
      id: e.id,
      site: e.site,
      url: e.url,
      user: e.user,
      note: e.note,
      updated: e.updated,
      hasPass: !!e.pass,
    }));
}

export function save(body: VaultSaveBody): { ok: boolean; id: string } {
  const rows = require_();
  const item: VaultEntry = {
    id: body.id || crypto.randomBytes(8).toString('hex'),
    site: String(body.site || '').trim() || '未命名站点',
    url: String(body.url || '').trim(),
    user: String(body.user || '').trim(),
    pass: String(body.pass || ''),
    note: String(body.note || ''),
    updated: Date.now(),
  };
  const idx = rows.findIndex((e) => e.id === item.id);
  if (idx >= 0) {
    if (!item.pass) item.pass = rows[idx].pass;
    rows[idx] = item;
  } else {
    rows.push(item);
  }
  persist();
  return { ok: true, id: item.id };
}

export function remove(id: string): { ok: boolean } {
  const rows = require_();
  const idx = rows.findIndex((e) => e.id === id);
  if (idx < 0) return { ok: false };
  rows.splice(idx, 1);
  persist();
  return { ok: true };
}

export function reveal(id: string): { ok: boolean; pass: string } {
  const rows = require_();
  const hit = rows.find((e) => e.id === id);
  return { ok: !!hit, pass: hit ? hit.pass || '' : '' };
}

export function changeMaster(oldPass: string, nextPass: string): { ok: boolean; error?: string } {
  const env = readEnvelope();
  if (!env) return { ok: false, error: '还没有密码库' };
  const res = unlock(oldPass);
  if (!res.ok) return res;
  if (!nextPass || String(nextPass).length < 6) return { ok: false, error: '新主密码至少 6 位' };
  masterSalt = crypto.randomBytes(16);
  key = derive(nextPass, masterSalt);
  persist();
  return { ok: true };
}

export function status(): VaultStatus {
  let count = 0;
  if (entries) count = entries.length;
  return {
    exists: exists(),
    unlocked: isUnlocked(),
    count,
    encrypted: !!(safeStorage && safeStorage.isEncryptionAvailable()),
  };
}

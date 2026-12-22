import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { SyncProvider, type SyncUser } from './provider';
import type { SyncStatus } from '@shared/types';

let file = '';
let cached: SyncUser | null | undefined = undefined;

function storageFile(): string {
  if (!file) file = path.join(app.getPath('userData'), 'account.json');
  return file;
}

function read(): SyncUser | null {
  if (cached !== undefined) return cached;
  try {
    cached = JSON.parse(fs.readFileSync(storageFile(), 'utf8')) as SyncUser | null;
  } catch {
    cached = null;
  }
  return cached;
}

function write(user: SyncUser | null): void {
  cached = user;
  try {
    fs.writeFileSync(storageFile(), JSON.stringify(user, null, 2), 'utf8');
  } catch (e) {
    console.error('[account] save failed', (e as Error).message);
  }
}

export class LocalSync extends SyncProvider {
  override async getStatus(): Promise<SyncStatus> {
    const user = read();
    return {
      loggedIn: !!user,
      cloud: false,
      user,
      provider: 'local',
      note: '本机账户：数据只存在这台电脑，云同步未开启',
    };
  }

  override async login(cred: { name?: string } = {}): Promise<SyncUser> {
    const name = (cred.name || '').trim();
    if (!name) throw new Error('昵称不能为空');
    const user: SyncUser = {
      id: 'local-' + Buffer.from(name).toString('hex').slice(0, 12),
      name,
      avatar: null,
      createdAt: Date.now(),
      cloud: false,
    };
    write(user);
    return user;
  }

  override async logout(): Promise<boolean> {
    write(null);
    return true;
  }

  override async pull(): Promise<{ items: unknown[]; cursor: number }> {
    return { items: [], cursor: 0 };
  }

  override async push(changes: unknown[]): Promise<{ applied: unknown[]; conflicts: unknown[] }> {
    return { applied: changes || [], conflicts: [] };
  }
}

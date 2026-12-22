import type { Session } from 'electron';
import * as history from './store/history';
import * as downloads from './store/downloads';
import * as vault from './vault';
import type { PrivacyStats } from '@shared/types';

const STORAGE_KINDS: Record<string, string[]> = {
  cookies: ['cookies'],
  storage: [
    'localstorage',
    'indexdb',
    'websql',
    'shadercache',
    'serviceworkers',
    'cachestorage',
    'filesystem',
  ],
};

export const LABELS: Record<string, string> = {
  cache: '缓存文件',
  cookies: 'Cookie 与登录状态',
  storage: '网站本地数据',
  history: '浏览历史',
  downloads: '下载记录',
  vault: '密码库',
};

export async function stats(ses: Session | null): Promise<PrivacyStats> {
  let cache = 0;
  try {
    cache = ses ? await ses.getCacheSize() : 0;
  } catch {
    /* 拿不到缓存大小就按 0 展示 */
  }
  return {
    cache,
    history: history.count(),
    downloads: downloads.list().length,
    vault: vault.status(),
  };
}

export async function clear(
  ses: Session | null,
  kinds: string[],
): Promise<{ ok: boolean; done: string[]; labels: string[] }> {
  const done: string[] = [];
  const list = Array.isArray(kinds) ? kinds : [];
  for (const kind of list) {
    try {
      if (kind === 'cache' && ses) {
        await ses.clearCache();
        await ses.clearHostResolverCache().catch(() => {});
        done.push(kind);
      } else if (STORAGE_KINDS[kind] && ses) {
        await ses.clearStorageData({
          storages: STORAGE_KINDS[kind] as Electron.ClearStorageDataOptions['storages'],
        });
        done.push(kind);
      } else if (kind === 'history') {
        history.clear();
        done.push(kind);
      } else if (kind === 'downloads') {
        for (const d of downloads.list()) downloads.remove(d.id);
        done.push(kind);
      } else if (kind === 'vault') {
        vault.destroy();
        done.push(kind);
      }
    } catch (e) {
      console.error('[privacy] clear', kind, (e as Error).message);
    }
  }
  return { ok: true, done, labels: done.map((k) => LABELS[k] || k) };
}

import type { SyncStatus } from '@shared/types';

export interface SyncUser {
  id: string;
  name: string;
  avatar: string | null;
  createdAt: number;
  cloud: boolean;
}

export class SyncProvider {
  async getStatus(): Promise<SyncStatus> {
    return { loggedIn: false, cloud: false, user: null, provider: 'none' };
  }

  async login(_cred?: { name?: string }): Promise<SyncUser> {
    throw new Error('当前同步实现不支持登录');
  }

  async logout(): Promise<boolean> {
    return true;
  }

  async pull(): Promise<{ items: unknown[]; cursor: number }> {
    return { items: [], cursor: 0 };
  }

  async push(changes: unknown[]): Promise<{ applied: unknown[]; conflicts: unknown[] }> {
    return { applied: changes || [], conflicts: [] };
  }

  on(): void {
    /* 预留事件订阅 */
  }
}

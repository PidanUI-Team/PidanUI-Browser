import { LocalSync } from './local';
import { CloudSync } from './cloud';
import type { SyncProvider } from './provider';

let instance: SyncProvider | null = null;

export function getProvider(config?: { baseUrl?: string }): SyncProvider {
  if (instance) return instance;
  const cloud = new CloudSync(config || {});
  instance = cloud.enabled ? cloud : new LocalSync();
  return instance;
}

export function resetProvider(): void {
  instance = null;
}

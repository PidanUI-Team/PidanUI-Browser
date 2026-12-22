import { session } from 'electron';
import type { Session, WebContents } from 'electron';
import * as downloads from './store/downloads';
import * as settings from './store/settings';
import type { PermissionLogItem } from '@shared/types';

export const PERSIST = 'persist:pidan';
export const INCOGNITO_PARTITION = 'incognito-pidan';

let ses: Session | null = null;
let incognitoSes: Session | null = null;

function chromeUA(): string {
  const chrome = process.versions.chrome || '120.0.0.0';
  let plat = 'X11; Linux x86_64';
  if (process.platform === 'win32') plat = 'Windows NT 10.0; Win64; x64';
  else if (process.platform === 'darwin') plat = 'Macintosh; Intel Mac OS X 10_15_7';
  return `Mozilla/5.0 (${plat}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chrome} Safari/537.36`;
}

export const ALLOWED_PERMISSIONS = new Set([
  'fullscreen',
  'clipboard-sanitized-write',
  'pointerLock',
  'accessibility-events',
]);

// 站点权限：默认只放行上面几个安全的，别的一律拒；用户可以在「隐私与安全」里给某个站点单独放行
const log: PermissionLogItem[] = [];
const MAX_LOG = 200;

function originOf(wc: WebContents | null): string {
  try {
    const url = wc && wc.getURL ? wc.getURL() : '';
    return url ? new URL(url).origin : '';
  } catch {
    return '';
  }
}

function ruleFor(origin: string, permission: string): boolean | null {
  const rules = settings.getSetting('permissionRules') || {};
  const site = rules[origin];
  if (site && typeof site[permission] === 'boolean') return site[permission];
  return null;
}

function record(origin: string, permission: string, allowed: boolean): void {
  if (!origin) return;
  log.unshift({ origin, permission, allowed, at: Date.now() });
  if (log.length > MAX_LOG) log.length = MAX_LOG;
}

function decide(wc: WebContents | null, permission: string): boolean {
  const origin = originOf(wc);
  const forced = ruleFor(origin, permission);
  const allowed = forced === null ? ALLOWED_PERMISSIONS.has(permission) : forced;
  record(origin, permission, allowed);
  return allowed;
}

export function initSession(): Session {
  ses = session.fromPartition(PERSIST);
  ses.setUserAgent(chromeUA());
  ses.setPermissionRequestHandler((wc, permission, callback) => {
    callback(decide(wc as WebContents | null, permission));
  });
  ses.setPermissionCheckHandler((wc, permission) => decide(wc as WebContents | null, permission));
  ses.on('will-download', (_event, item) => {
    downloads.track(item);
  });
  return ses;
}

export function getSession(): Session {
  return ses || session.fromPartition(PERSIST);
}

// 无痕分区：内存态，关掉窗口就没了
export function initIncognitoSession(): Session {
  incognitoSes = session.fromPartition(INCOGNITO_PARTITION);
  incognitoSes.setUserAgent(chromeUA());
  incognitoSes.setPermissionRequestHandler((wc, permission, callback) => {
    callback(decide(wc as WebContents | null, permission));
  });
  incognitoSes.setPermissionCheckHandler((wc, permission) =>
    decide(wc as WebContents | null, permission),
  );
  incognitoSes.on('will-download', (_event, item) => {
    downloads.track(item);
  });
  return incognitoSes;
}

export function getIncognitoSession(): Session {
  return incognitoSes || session.fromPartition(INCOGNITO_PARTITION);
}

export function permissionLog(): PermissionLogItem[] {
  return log.slice(0, 60);
}

export function setRule(
  origin: string,
  permission: string,
  allowed: boolean | null,
): Record<string, Record<string, boolean>> {
  const rules: Record<string, Record<string, boolean>> = Object.assign(
    {},
    settings.getSetting('permissionRules'),
  );
  if (!rules[origin]) rules[origin] = {};
  if (allowed === null) delete rules[origin][permission];
  else rules[origin][permission] = !!allowed;
  if (Object.keys(rules[origin]).length === 0) delete rules[origin];
  settings.setSettings({ permissionRules: rules });
  return rules;
}

export function clearPermissions(): Record<string, Record<string, boolean>> {
  settings.setSettings({ permissionRules: {} });
  return {};
}

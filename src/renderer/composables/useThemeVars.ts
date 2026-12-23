import { apiGet } from './useApi';
import { kebab } from './format';
import { setIconStyle } from '@/icons/plates';
import { schemeColors } from '@shared/appearance';
import type { ResolvedScheme } from '@shared/appearance';
import type { Theme } from '@shared/types';

// 主题色 / 圆角 / 图标风格统一写进 :root；深浅模式按解析结果覆盖基础界面色
let cached: Theme | null = null;
let schemeBound = false;
let pushBound = false;

type ThemeListener = (theme: Theme) => void;
const listeners = new Set<ThemeListener>();

export function systemPrefersDark(): boolean {
  return (
    typeof window !== 'undefined' &&
    !!window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

// 订阅主题数据变化（不是系统深浅色切换，只在外壳 / 其他页面改了主题时触发）
export function onThemeChange(fn: ThemeListener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function notify(theme: Theme): void {
  for (const fn of Array.from(listeners)) {
    try {
      fn(theme);
    } catch (e) {
      console.error(e);
    }
  }
}

// 不传 scheme 时以当前 prefers-color-scheme 为准：主进程已把三态偏好同步到 nativeTheme，
// 这样缓存的主题即使还是旧 mode，也不会把已经切换过的页面按旧模式再画回去
export function paintTheme(theme: Theme, scheme?: ResolvedScheme): ResolvedScheme {
  const target: ResolvedScheme = scheme || (systemPrefersDark() ? 'dark' : 'light');
  const root = document.documentElement;
  root.dataset.theme = target;
  root.style.colorScheme = target;
  setIconStyle(theme.icon && theme.icon.prefer);
  const colors = schemeColors(theme, target);
  const style = root.style;
  for (const k in colors) {
    if (colors[k]) style.setProperty('--' + kebab(k), colors[k]);
  }
  if (theme.radius) {
    style.setProperty('--r-card', (theme.radius.card || 18) + 'px');
    style.setProperty('--r-control', (theme.radius.control || 14) + 'px');
  }
  return target;
}

export function syncThemeCache(theme: Theme | null | undefined): void {
  if (theme) cached = theme;
}

function bindSchemeWatcher(): void {
  if (schemeBound || typeof window === 'undefined' || !window.matchMedia) return;
  schemeBound = true;
  // 主进程改 nativeTheme.themeSource 或系统深浅色变化时，所有页面都会收到 prefers-color-scheme 变化
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (cached) paintTheme(cached);
  });
}

function applyRemoteTheme(theme: Theme): void {
  const same = !!cached && JSON.stringify(cached) === JSON.stringify(theme);
  cached = theme;
  if (same) return;
  paintTheme(theme);
  notify(theme);
}

// 主进程写入主题后会推 page:theme（见 window.ts 的 broadcastTheme）：
// 标签页内部页走 pidanPage 桥，书签弹窗复用 shell preload 的 pidan.onTheme；
// 主题页是编辑源头，靠本地草稿和 paintTheme 实时预览，不订阅推送，避免旧回包把正在拖动的控件画回去
function bindThemePush(): void {
  if (pushBound) return;
  if (typeof document !== 'undefined' && document.body?.dataset.page === 'theme') return;
  const bridge = window.pidanPage || window.pidan;
  if (!bridge || typeof bridge.onTheme !== 'function') return;
  pushBound = true;
  bridge.onTheme((theme) => applyRemoteTheme(theme));
}

export async function applyThemeVars(): Promise<Theme | null> {
  try {
    const theme = await apiGet<Theme>('theme');
    if (theme) {
      cached = theme;
      bindSchemeWatcher();
      paintTheme(theme);
      bindThemePush();
    }
    return theme;
  } catch {
    return null;
  }
}

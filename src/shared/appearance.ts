// 深浅模式解析：主进程（窗口底色、滚动条）与渲染层（写回 CSS 变量）共用同一套规则。
// 颜色真值仍在 theme/theme.json：color 是浅色基础表，dark 只覆盖深色下需要换掉的界面色。

import type { AppearanceMode, Theme, ThemeColor } from './types';

export type ResolvedScheme = 'light' | 'dark';

export const APPEARANCE_MODES: AppearanceMode[] = ['system', 'light', 'dark'];

export function normalizeAppearanceMode(value: unknown): AppearanceMode {
  return value === 'light' || value === 'dark' ? value : 'system';
}

// 跟随系统时看操作系统的偏好（主进程已把 nativeTheme.themeSource 同步过去，渲染层以此为准）
export function resolveScheme(
  theme: Theme | null | undefined,
  systemPrefersDark: boolean,
): ResolvedScheme {
  const mode = normalizeAppearanceMode(theme?.appearance?.mode);
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  return systemPrefersDark ? 'dark' : 'light';
}

export function schemeColors(theme: Theme | null | undefined, scheme: ResolvedScheme): ThemeColor {
  const base = (theme && theme.color) || ({} as ThemeColor);
  if (scheme !== 'dark') return base;
  return Object.assign({}, base, theme && theme.dark) as ThemeColor;
}

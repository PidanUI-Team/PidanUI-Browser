// 深浅模式的主进程入口：把主题里的三态偏好同步给 Electron 的 nativeTheme，
// 这样窗口外框、表单控件、网页内容的 prefers-color-scheme 与菜单/内部页都会一起切换。

import { nativeTheme } from 'electron';
import { schemeColors } from '@shared/appearance';
import type { ResolvedScheme } from '@shared/appearance';
import type { AppearanceMode, Theme, ThemeColor } from '@shared/types';
import * as settings from './store/settings';

export function mode(): AppearanceMode {
  const raw = settings.getTheme().appearance?.mode;
  return raw === 'light' || raw === 'dark' ? raw : 'system';
}

// 启动时和主题保存 / 重置后调用
export function apply(): void {
  const next = mode();
  if (nativeTheme.themeSource !== next) nativeTheme.themeSource = next;
}

export function resolved(): ResolvedScheme {
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
}

export function colorsOf(theme: Theme): ThemeColor {
  return schemeColors(theme, resolved());
}

// 窗口与标签视图的首帧底色取当前解析模式的底色，避免深色下先闪一下浅色
export function background(): string {
  const scheme = resolved();
  const colors = schemeColors(settings.getTheme(), scheme);
  return colors.cream || (scheme === 'dark' ? '#1E1A16' : '#FFFDF5');
}

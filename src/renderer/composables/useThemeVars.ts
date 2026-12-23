import { apiGet } from './useApi';
import { kebab } from './format';
import { setIconStyle } from '@/icons/plates';
import type { Theme } from '@shared/types';

// 把主题色 / 圆角写进 :root，内部页面与外壳共用同一套变量
export async function applyThemeVars(): Promise<Theme | null> {
  try {
    const theme = await apiGet<Theme>('theme');
    if (theme) setIconStyle(theme.icon && theme.icon.prefer);
    const c = (theme && theme.color) || {};
    const r = document.documentElement.style;
    for (const k in c) r.setProperty('--' + kebab(k), c[k]);
    if (theme && theme.radius) {
      r.setProperty('--r-card', (theme.radius.card || 18) + 'px');
      r.setProperty('--r-control', (theme.radius.control || 14) + 'px');
    }
    return theme;
  } catch {
    return null;
  }
}

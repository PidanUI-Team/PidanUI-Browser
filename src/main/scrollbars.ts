// 给所有页面（外壳、内部页、网页）统一注入默认滚动条配色，
// 不再替换 ::-webkit-scrollbar 图片或尺寸，只显式设置 scrollbar-color。
import { app, webContents } from 'electron';
import type { WebContents } from 'electron';
import * as settings from './store/settings';
import * as appearance from './appearance';

let css: string | null = null;
const injectedKeys = new Map<number, string>();

function build(): string {
  // 深浅模式下的轨道 / 滑块都跟着解析后的配色走：滑块用主色深一档，轨道用 surfaceAlt
  const color = appearance.colorsOf(settings.getTheme());
  const thumb = color.primaryDeep || '#F5C518';
  const track = color.surfaceAlt || '#FFF8E1';
  css = `:root { scrollbar-color: ${thumb} ${track}; }\n`;
  return css;
}

export function apply(wc: WebContents | null | undefined): void {
  if (!wc || wc.isDestroyed()) return;
  const rule = css || build();
  const prev = injectedKeys.get(wc.id);
  if (prev) {
    wc.removeInsertedCSS(prev).catch(() => {});
    injectedKeys.delete(wc.id);
  }
  try {
    wc.insertCSS(rule, { cssOrigin: 'user' })
      .then((key) => {
        if (!wc.isDestroyed()) injectedKeys.set(wc.id, key);
      })
      .catch(() => {});
  } catch {
    /* 页面可能正在销毁 */
  }
}

export function refresh(): void {
  build();
  for (const wc of webContents.getAllWebContents()) apply(wc);
}

// 兼容旧调用点（菜单刷新图标资源等）
export function reloadAsset(): void {
  refresh();
}

export function register(): void {
  app.on('web-contents-created', (_e, wc) => {
    wc.on('did-finish-load', () => apply(wc));
    wc.on('destroyed', () => injectedKeys.delete(wc.id));
  });
}

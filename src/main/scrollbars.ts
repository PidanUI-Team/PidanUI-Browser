// 给所有页面（含外壳、内部页、网页）注入蛋仔滚动条
// 图片转成 data URL 内联，避免 https 站点的 CSP 把 pidan:// 资源挡掉
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import type { WebContents } from 'electron';

let css: string | null = null;

function build(): string | null {
  const dir = path.join(app.getAppPath(), 'assets', 'scroll');
  try {
    const base = fs.readFileSync(path.join(dir, 'pidan-scroll.css'), 'utf8');
    const dataUrl = (f: string) =>
      'data:image/webp;base64,' + fs.readFileSync(path.join(dir, f)).toString('base64');
    css = base
      .replace('var(--pidan-fish, none)', `url("${dataUrl('fish.webp')}")`)
      .replace('var(--pidan-fish-h, none)', `url("${dataUrl('fish-h.webp')}")`)
      .replace(/var\(--pidan-egg-up, none\)/g, `url("${dataUrl('egg-up.webp')}")`)
      .replace(/var\(--pidan-egg-down, none\)/g, `url("${dataUrl('egg-down.webp')}")`);
  } catch (e) {
    console.warn('[scrollbar]', (e as Error).message);
    css = null;
  }
  return css;
}

export function apply(wc: WebContents | null | undefined): void {
  if (!wc || wc.isDestroyed()) return;
  if (!css) build();
  if (!css) return;
  try {
    wc.insertCSS(css, { cssOrigin: 'user' }).catch(() => {});
  } catch {
    /* 页面可能正在销毁 */
  }
}

export function reloadAsset(): void {
  css = null;
}

export function register(): void {
  app.on('web-contents-created', (_e, wc) => {
    wc.on('did-finish-load', () => apply(wc));
  });
}

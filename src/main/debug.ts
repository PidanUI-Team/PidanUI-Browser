import fs from 'node:fs';
import path from 'node:path';
import type { WebContents } from 'electron';

export const enabled = !!process.env.PIDAN_DEBUG;

export function logConsole(wc: WebContents | null | undefined, tag: string): void {
  if (!enabled || !wc) return;
  wc.on('console-message', (...args: unknown[]) => {
    // Electron 45 的 console-message 参数形状与旧版不同，统一用 JSON 打出来便于定位 CSP / 模块错误。
    const detail = args[1];
    if (detail && typeof detail === 'object' && 'message' in detail) {
      const d = detail as {
        level?: string;
        message?: string;
        sourceId?: string;
        lineNumber?: number;
      };
      console.log(`[${tag}]`, d.level, d.message, (d.sourceId || '') + ':' + (d.lineNumber || ''));
    } else {
      console.log(`[${tag}] console`, JSON.stringify(args.slice(1)));
    }
  });
  wc.on('preload-error', (_e, p, err) => {
    console.log(`[${tag}] preload-error`, p, err && err.message);
  });
  wc.on('render-process-gone', (_e, details) => {
    console.log(`[${tag}] render-process-gone`, JSON.stringify(details));
  });
  wc.on('did-start-loading', () => console.log(`[${tag}] did-start-loading`));
  wc.on('dom-ready', () => console.log(`[${tag}] dom-ready`, wc.getURL()));
  wc.on('did-finish-load', () => console.log(`[${tag}] did-finish-load`, wc.getTitle()));
  wc.on('did-fail-load', (_e, code, desc, url) => {
    if (code !== -3) console.log(`[${tag}] did-fail-load`, code, desc, url);
  });
}

export async function capture(
  wc: WebContents | null | undefined,
  file: string | undefined,
): Promise<void> {
  if (!enabled || !wc || !file) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    const img = await wc.capturePage();
    fs.writeFileSync(file, img.toPNG());
    console.log('[shot] saved', file);
    return;
  } catch (e) {
    // WebContentsView 在透明窗口里 capturePage 偶尔报 UnknownVizError，退回 CDP 截图
    try {
      if (!wc.debugger.isAttached()) wc.debugger.attach('1.3');
      const shot = (await wc.debugger.sendCommand('Page.captureScreenshot', { format: 'png' })) as {
        data: string;
      };
      fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
      console.log('[shot] saved (cdp)', file);
    } catch (e2) {
      console.log('[shot] failed', (e as Error).message, '| cdp:', (e2 as Error).message);
    }
  }
}

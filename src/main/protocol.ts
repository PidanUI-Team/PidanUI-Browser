import { app, net, protocol, session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import * as icons from './icons';
import * as extensions from './extensions';
import type { ApiHandler } from './api';

const RENDERER = path.join(app.getAppPath(), 'out', 'renderer');
const ASSETS = icons.ASSETS;
const SCHEME = 'pidan';

const PAGES = new Set([
  'newtab',
  'settings',
  'history',
  'bookmarks',
  'bookmark',
  'downloads',
  'extensions',
  'passwords',
  'privacy',
  'theme',
  'engines',
  'about',
  'shortcuts',
  'error',
]);

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

const PROD_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: http: https:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'";
const DEV_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: http: https:; font-src 'self' data:; connect-src 'self' http://localhost:5173 ws://localhost:5173; object-src 'none'; base-uri 'self'";

function devServerUrl(): string | null {
  const url = process.env.ELECTRON_RENDERER_URL;
  return url ? url.replace(/\/$/, '') : null;
}

export function registerSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
        bypassCSP: false,
        allowServiceWorkers: false,
      },
    },
  ]);
}

function isHtml(file: string): boolean {
  return path.extname(file).toLowerCase() === '.html';
}

function fileResponse(file: string, dev = false): Response {
  try {
    const st = fs.statSync(file);
    if (!st.isFile()) return new Response('Not found', { status: 404 });
    const buf = fs.readFileSync(file);
    const headers: Record<string, string> = {
      'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-store',
    };
    if (isHtml(file)) headers['content-security-policy'] = dev ? DEV_CSP : PROD_CSP;
    return new Response(new Uint8Array(buf), { status: 200, headers });
  } catch {
    return new Response('Not found: ' + path.basename(file), { status: 404 });
  }
}

function svgResponse(svg: string): Response {
  return new Response(svg, {
    headers: { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' },
  });
}

function safeJoin(root: string, rel: string): string | null {
  const target = path.resolve(root, '.' + (rel.startsWith('/') ? rel : '/' + rel));
  const rootResolved = path.resolve(root);
  if (target !== rootResolved && !target.startsWith(rootResolved + path.sep)) return null;
  return target;
}

// 开发期直接把 pidan 请求代理到 Vite dev server，保留 pidan:// 源与 HMR
async function proxyDev(devUrl: string, targetPath: string): Promise<Response> {
  try {
    const res = await net.fetch(devUrl + targetPath, { bypassCustomProtocolHandlers: true });
    const headers = new Headers(res.headers);
    headers.set('cache-control', 'no-store');
    if ((headers.get('content-type') || '').includes('text/html')) {
      headers.set('content-security-policy', DEV_CSP);
    }
    return new Response(res.body, { status: res.status, headers });
  } catch (e) {
    return new Response('Dev server unavailable: ' + (e as Error).message, { status: 502 });
  }
}

function makeHandler(api: ApiHandler) {
  return async (request: Request): Promise<Response> => {
    let url: URL;
    try {
      url = new URL(request.url);
    } catch {
      return new Response('Bad request', { status: 400 });
    }
    const p = decodeURIComponent(url.pathname);
    const devUrl = devServerUrl();

    try {
      if (p.startsWith('/api/')) return await api(p.slice(5), url, request);

      if (p.startsWith('/exticon/')) {
        const id = p.slice(9).replace(/[^a-z0-9]/gi, '');
        const file = extensions.iconFile(id);
        if (file) return fileResponse(file);
        return svgResponse(icons.fallbackSvg('extension'));
      }

      if (p.startsWith('/icon/')) {
        let rest = p.slice(6).toLowerCase();
        // /icon/plain/xxx：强制用内置矢量线稿（小尺寸位置用，别把 3D 圆片缩成一个色点）
        let plain = false;
        if (rest.startsWith('plain/')) {
          plain = true;
          rest = rest.slice(6);
        }
        const name = rest.replace(/[^a-z0-9_-]/g, '');
        if (name === 'logo') {
          const logo = path.join(ASSETS, 'logo', 'logo.webp');
          if (fs.existsSync(logo)) return fileResponse(logo);
          return svgResponse(icons.logoSvg());
        }
        if (plain) return svgResponse(icons.plainSvg(name));
        const file = icons.getIconPath(name);
        if (file) return fileResponse(file);
        return svgResponse(icons.fallbackSvg(name));
      }

      if (p.startsWith('/asset/')) {
        const target = safeJoin(ASSETS, p.slice(7));
        return target ? fileResponse(target) : new Response('Forbidden', { status: 403 });
      }

      const host = (url.hostname || '').toLowerCase();

      // ==== 开发模式：全部交给 Vite ====
      if (devUrl) {
        if (host === 'app' || host === '') {
          if (p === '/' || p === '/shell' || p === '/shell/' || p === '/shell/index.html') {
            return proxyDev(devUrl, '/shell/index.html');
          }
          if (p === '/panel' || p === '/panel/' || p === '/panel/index.html') {
            return proxyDev(devUrl, '/panel/index.html');
          }
          const appPage = /^\/pages\/([a-z0-9_-]+)\.html$/i.exec(p);
          if (appPage && PAGES.has(appPage[1]))
            return proxyDev(devUrl, `/pages/${appPage[1]}.html`);
        }
        // 书签弹窗是独立 HTML，外层地址是 pidan://bookmark/，
        // 其相对 ./main.ts 会解析到 /main.ts，不能把该 host 的所有请求都返回 HTML。
        if (host === 'bookmark') {
          if (p === '/' || p === '' || p === '/index.html')
            return proxyDev(devUrl, '/bookmark/index.html');
          if (p === '/main.ts') return proxyDev(devUrl, '/bookmark/main.ts' + url.search);
        }
        if (PAGES.has(host)) {
          if (p === '/' || p === '' || p === `/${host}.html`)
            return proxyDev(devUrl, `/pages/${host}.html`);
          // 内部页 HTML 的 ./main.ts 是按外层 pidan://<page>/ 解析的，
          // 必须映射到 Vite root 下的 /pages/main.ts。
          if (p === '/main.ts') return proxyDev(devUrl, '/pages/main.ts' + url.search);
        }
        // Vite 模块、HMR、静态资源
        return proxyDev(devUrl, p + url.search);
      }

      // ==== 生产模式：从 out/renderer 读构建产物 ====
      if (p.startsWith('/assets/')) {
        const target = safeJoin(RENDERER, p);
        return target ? fileResponse(target) : new Response('Forbidden', { status: 403 });
      }

      if (host === 'app' || host === '') {
        if (p === '/' || p === '/shell' || p === '/shell/')
          return fileResponse(path.join(RENDERER, 'shell', 'index.html'));
        if (p === '/panel' || p === '/panel/')
          return fileResponse(path.join(RENDERER, 'panel', 'index.html'));
        if (p === '/bookmark' || p === '/bookmark/')
          return fileResponse(path.join(RENDERER, 'bookmark', 'index.html'));
        const target = safeJoin(RENDERER, p === '/' ? '/shell/index.html' : p);
        return target ? fileResponse(target) : new Response('Forbidden', { status: 403 });
      }

      if (host === 'bookmark') {
        return fileResponse(path.join(RENDERER, 'bookmark', 'index.html'));
      }

      // pidan://newtab / pidan://settings 之类：内部页面
      const rel = p === '/' || p === '' ? '/' + host + '.html' : p;

      // 页内链接写成 /about.html 时会被解析成 pidan://<当前host>/about.html，
      // 不去纠正的话地址栏会越叠越长（比如 pidan://passwords/settings.html）。
      // 这里统一跳到规范地址 pidan://about/
      const m = /^\/([A-Za-z0-9_-]+)\.html$/.exec(rel);
      if (m && m[1].toLowerCase() !== host) {
        return Response.redirect('pidan://' + m[1].toLowerCase() + '/', 302);
      }

      if (PAGES.has(host)) {
        const page = path.join(RENDERER, 'pages', `${host}.html`);
        if (fs.existsSync(page)) return fileResponse(page);
      }
      const target = safeJoin(RENDERER, rel);
      return target ? fileResponse(target) : new Response('Forbidden', { status: 403 });
    } catch (e) {
      return new Response('Protocol error: ' + (e as Error).message, { status: 500 });
    }
  };
}

export function registerProtocol(api: ApiHandler): void {
  const handler = makeHandler(api);
  // 协议处理器是按 session 注册的：默认 session 给外壳用，
  // 独立的 persist 分区给标签页用，无痕分区也要一份，否则标签页加载不了 pidan://
  protocol.handle(SCHEME, handler);
  for (const partition of ['persist:pidan', 'incognito-pidan']) {
    try {
      const ses = session.fromPartition(partition);
      if (ses && ses.protocol) ses.protocol.handle(SCHEME, handler);
    } catch (e) {
      console.error('[protocol] partition register failed', partition, (e as Error).message);
    }
  }
}

export { RENDERER, PAGES, ASSETS };

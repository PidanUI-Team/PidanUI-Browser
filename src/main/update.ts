// 自更新：查 GitHub Release → 走加速镜像下载安装包 → 静默覆盖安装
// 不做代码签名，Windows 蓝色 SmartScreen 提示不管它（覆盖安装会保留用户数据）
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { spawn } from 'node:child_process';
import { app, net } from 'electron';
import type { UpdateCheckResult, UpdateProgress } from '@shared/types';
import { APP_REPO, APP_SLUG, APP_VERSION } from '@shared/constants';

const API_LATEST = `https://api.github.com/repos/${APP_REPO}/releases/latest`;

// 依次试：直连 → gh-proxy.com → ghfast.top → ghproxy.net → hub.gitmirror.com
export const MIRRORS = [
  { name: '直连 GitHub', wrap: (u: string) => u },
  { name: 'gh-proxy.com', wrap: (u: string) => 'https://gh-proxy.com/' + u },
  { name: 'ghfast.top', wrap: (u: string) => 'https://ghfast.top/' + u },
  { name: 'ghproxy.net', wrap: (u: string) => 'https://ghproxy.net/' + u },
  { name: 'hub.gitmirror.com', wrap: (u: string) => 'https://hub.gitmirror.com/' + u },
];

let job: UpdateProgress = {
  status: 'idle', // idle | downloading | done | error
  version: null,
  mirror: null,
  received: 0,
  total: 0,
  file: null,
  error: null,
  startedAt: 0,
};

interface GithubRelease {
  tag_name?: string;
  html_url?: string;
  published_at?: string;
  assets?: { name: string; size: number; browser_download_url: string }[];
}

function githubGet(
  url: string,
  timeout = 8000,
): Promise<{ ok: true; data: GithubRelease } | { ok: false; reason: string }> {
  return new Promise((resolve) => {
    const req = https.get(
      url,
      {
        headers: { 'user-agent': APP_SLUG, accept: 'application/vnd.github+json' },
        timeout,
      },
      (r) => {
        // 跟随重定向
        if (r.statusCode && r.statusCode >= 300 && r.statusCode < 400 && r.headers.location) {
          r.resume();
          resolve(githubGet(r.headers.location, timeout));
          return;
        }
        let buf = '';
        r.on('data', (d: Buffer | string) => (buf += d));
        r.on('end', () => {
          if (r.statusCode === 404) {
            resolve({ ok: false, reason: 'no-release' });
            return;
          }
          if (r.statusCode !== 200) {
            resolve({ ok: false, reason: 'HTTP ' + r.statusCode });
            return;
          }
          try {
            resolve({ ok: true, data: JSON.parse(buf) as GithubRelease });
          } catch {
            resolve({ ok: false, reason: '返回内容解析失败' });
          }
        });
        r.on('error', (e) => resolve({ ok: false, reason: e.message }));
      },
    );
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, reason: 'timeout' });
    });
    req.on('error', (e: NodeJS.ErrnoException) =>
      resolve({ ok: false, reason: e.code || e.message }),
    );
  });
}

export async function check(): Promise<UpdateCheckResult> {
  const res = await githubGet(API_LATEST);
  if (!res.ok) return { ok: false, reason: res.reason };
  const j = res.data;
  const latest = String(j.tag_name || '').replace(/^v/, '');
  const assets = Array.isArray(j.assets) ? j.assets : [];
  // 找 Windows 安装包（PidanUI Browser-<ver>-x64.exe）
  const setup =
    assets.find((a) => /\.exe$/i.test(a.name) && /x64/i.test(a.name)) ||
    assets.find((a) => /\.exe$/i.test(a.name)) ||
    null;
  const zip = assets.find((a) => /\.zip$/i.test(a.name)) || null;
  return {
    ok: true,
    latest,
    current: APP_VERSION,
    publishedAt: j.published_at || null,
    url: j.html_url || null,
    asset: setup ? { name: setup.name, size: setup.size, url: setup.browser_download_url } : null,
    zip: zip ? { name: zip.name, size: zip.size, url: zip.browser_download_url } : null,
  };
}

function targetDir(): string {
  const dir = path.join(app.getPath('userData'), 'updates');
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    /* 忽略 */
  }
  return dir;
}

function downloadOne(url: string, file: string): Promise<{ size: number }> {
  return new Promise((resolve, reject) => {
    const req = net.request({ url, redirect: 'follow' });
    req.setHeader('user-agent', APP_SLUG);
    req.on('response', (rawRes) => {
      // Electron 的类型把 net 响应标成 IncomingMessage，但运行时是可读流
      const res = rawRes as unknown as NodeJS.ReadableStream & {
        statusCode: number;
        headers: Record<string, string | string[]>;
        resume: () => void;
        pipe: (dest: NodeJS.WritableStream) => void;
        on: (event: string, listener: (...args: any[]) => void) => void;
      };
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error('HTTP ' + res.statusCode));
        return;
      }
      const rawLen = res.headers['content-length'];
      const len = Number(Array.isArray(rawLen) ? rawLen[0] : rawLen || 0);
      job.total = len || 0;
      job.received = 0;
      const ws = fs.createWriteStream(file);
      res.on('data', (chunk: Buffer) => {
        job.received += chunk.length;
      });
      res.pipe(ws);
      ws.on('finish', () => resolve({ size: job.received }));
      ws.on('error', reject);
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

export async function download(
  assetUrl: string,
  version?: string,
): Promise<Record<string, unknown>> {
  if (!assetUrl) return { ok: false, reason: '没有可下载的安装包' };
  if (job.status === 'downloading') return { ok: true, already: true, status: job.status };
  job = {
    status: 'downloading',
    version: version || null,
    mirror: null,
    received: 0,
    total: 0,
    file: null,
    error: null,
    startedAt: Date.now(),
  };
  const name = path.basename(new URL(assetUrl).pathname) || `${APP_SLUG}-${version}-x64.exe`;
  const file = path.join(targetDir(), name);

  const fails: string[] = [];
  for (const m of MIRRORS) {
    const url = m.wrap(assetUrl);
    job.mirror = m.name;
    job.received = 0;
    job.total = 0;
    try {
      const r = await downloadOne(url, file);
      // 小于 20MB 基本是被中间页/错误页顶了
      if (!r.size || r.size < 20 * 1024 * 1024) {
        throw new Error('文件太小（' + Math.round((r.size || 0) / 1024) + ' KB）');
      }
      job.status = 'done';
      job.file = file;
      return { ok: true, file, size: r.size, mirror: m.name };
    } catch (e) {
      fails.push(m.name + '：' + (e as Error).message);
      try {
        fs.unlinkSync(file);
      } catch {
        /* 忽略 */
      }
    }
  }
  job.status = 'error';
  job.error = fails.join(' / ');
  return { ok: false, reason: job.error };
}

export function progress(): UpdateProgress {
  return { ...job };
}

// 静默覆盖安装：先让本体退出，再让安装包自己跑（/S = 全默认静默装，保留用户数据）
export function install(file?: string): { ok: boolean; reason?: string; installing?: boolean } {
  const exe = file || job.file;
  if (!exe || !fs.existsSync(exe)) return { ok: false, reason: '安装包不存在，请先下载' };
  const cmd = `timeout /t 2 >nul & start "" "${exe}" /S`;
  try {
    spawn('cmd.exe', ['/c', cmd], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } catch (e) {
    return { ok: false, reason: (e as Error).message };
  }
  setTimeout(() => app.quit(), 700);
  return { ok: true, installing: true };
}

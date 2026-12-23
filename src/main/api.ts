import { app, clipboard, shell } from 'electron';
import * as settings from './store/settings';
import * as history from './store/history';
import * as bookmarks from './store/bookmarks';
import * as downloads from './store/downloads';
import * as extensions from './extensions';
import * as privacy from './privacy';
import * as vault from './vault';
import * as sessionMod from './session';
import * as scrollbars from './scrollbars';
import * as appearance from './appearance';
import * as windowMod from './window';
import * as shortcuts from './shortcuts';
import * as update from './update';
import { getProvider } from './sync';
import type { AboutInfo, VaultSaveBody } from '@shared/types';
import { APP_NAME, APP_REPO_URL, APP_VERSION } from '@shared/constants';

export type ApiHandler = (route: string, url: URL, request: Request) => Promise<Response>;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

async function readBody(req: Request): Promise<Record<string, any>> {
  try {
    const text = await req.text();
    return text ? (JSON.parse(text) as Record<string, any>) : {};
  } catch {
    return {};
  }
}

// 检查更新走主进程：渲染进程直接 fetch api.github.com 会被 CORS 拦掉，看起来就像按钮没反应
// 具体逻辑在 update.ts（查版本 / 镜像下载 / 静默覆盖安装）
export const handle: ApiHandler = async (route, url, request) => {
  const q = url.searchParams;
  const body = request.method === 'POST' ? await readBody(request) : {};

  switch (route) {
    case 'theme':
      return json(settings.getTheme());

    case 'settings':
      return json(settings.getSettings());

    case 'settings/set': {
      settings.setSettings(body || {});
      windowMod.scheduleState();
      return json(settings.getSettings());
    }

    case 'history': {
      const list = history.query(q.get('q') || '', Number(q.get('limit')) || 300);
      return json({ items: list, total: history.count() });
    }

    case 'history/remove': {
      const n = history.removeItem(body.id);
      return json({ ok: true, removed: n });
    }

    case 'history/clear': {
      history.clear();
      return json({ ok: true });
    }

    case 'history/sites': {
      return json({ items: history.sites(Number(q.get('limit')) || 40) });
    }

    case 'bookmarks':
      return json(bookmarks.list());

    case 'bookmarks/add': {
      const item = bookmarks.add(body);
      windowMod.scheduleState();
      return json({ ok: !!item, item });
    }

    case 'bookmarks/remove': {
      const ok = bookmarks.remove(body.id);
      windowMod.scheduleState();
      return json({ ok });
    }

    case 'bookmarks/reorder': {
      bookmarks.reorder(body.ids || []);
      windowMod.scheduleState();
      return json({ ok: true });
    }

    case 'downloads':
      return json(downloads.list());

    case 'downloads/open': {
      const d = downloads.get(body.id);
      if (d && d.savePath) shell.openPath(d.savePath);
      return json({ ok: !!d });
    }

    case 'downloads/show': {
      const d = downloads.get(body.id);
      if (d && d.savePath) shell.showItemInFolder(d.savePath);
      return json({ ok: !!d });
    }

    case 'downloads/remove':
      return json({ ok: downloads.remove(body.id) });

    case 'downloads/clear': {
      downloads.clearFinished();
      return json({ ok: true });
    }

    case 'extensions':
      return json({ items: extensions.list(sessionMod.getSession()), dir: extensions.extRoot() });

    case 'extensions/install': {
      const res = await extensions.installFromFolder(sessionMod.getSession());
      return json(res);
    }

    case 'extensions/installFile': {
      const res = await extensions.installFromPicker(sessionMod.getSession());
      return json(res);
    }

    case 'extensions/installData': {
      let buf: Buffer | null = null;
      try {
        buf = Buffer.from(
          String(body.data || '')
            .split(',')
            .pop() || '',
          'base64',
        );
      } catch {
        /* 非法 base64 */
      }
      if (!buf || !buf.length) return json({ ok: false, error: '没拿到文件内容' });
      const res = await extensions.installBuffer(sessionMod.getSession(), buf, body.name);
      return json(res);
    }

    case 'extensions/installId': {
      const res = await extensions.installFromStore(sessionMod.getSession(), body.input);
      return json(res);
    }

    case 'extensions/stores':
      return json({
        chrome: extensions.STORES.chrome.home,
        edge: extensions.STORES.edge.home,
      });

    case 'extensions/remove':
      return json({ ok: extensions.remove(sessionMod.getSession(), body.id) });

    case 'sync/status': {
      const provider = getProvider();
      return json(await provider.getStatus());
    }

    case 'sync/login': {
      const provider = getProvider();
      try {
        const user = await provider.login(body);
        return json({ ok: true, user });
      } catch (e) {
        return json({ ok: false, error: (e as Error).message }, 200);
      }
    }

    case 'sync/logout': {
      await getProvider().logout();
      return json({ ok: true });
    }

    case 'about': {
      const info: AboutInfo = {
        app: APP_VERSION,
        name: APP_NAME,
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
        platform: process.platform,
        userData: app.getPath('userData'),
        repo: APP_REPO_URL,
      };
      return json(info);
    }

    case 'vault/status':
      return json(vault.status());

    case 'vault/create':
      return json(vault.create(body.master));

    case 'vault/unlock':
      return json(vault.unlock(body.master));

    case 'vault/lock':
      return json(vault.lock());

    case 'vault/list': {
      try {
        return json({ ok: true, items: vault.list() });
      } catch (e) {
        return json({ ok: false, error: (e as Error).message, items: [] });
      }
    }

    case 'vault/save': {
      try {
        return json(vault.save(body as VaultSaveBody));
      } catch (e) {
        return json({ ok: false, error: (e as Error).message });
      }
    }

    case 'vault/remove': {
      try {
        return json(vault.remove(body.id));
      } catch (e) {
        return json({ ok: false, error: (e as Error).message });
      }
    }

    case 'vault/reveal': {
      try {
        const res = vault.reveal(body.id);
        if (res.ok && body.copy) clipboard.writeText(res.pass);
        return json(res);
      } catch (e) {
        return json({ ok: false, error: (e as Error).message });
      }
    }

    case 'vault/master': {
      try {
        return json(vault.changeMaster(body.old, body.next));
      } catch (e) {
        return json({ ok: false, error: (e as Error).message });
      }
    }

    case 'privacy/stats':
      return json(await privacy.stats(sessionMod.getSession()));

    case 'privacy/clear': {
      const res = await privacy.clear(sessionMod.getSession(), body.kinds);
      windowMod.scheduleState();
      return json(res);
    }

    case 'privacy/permissions':
      return json({
        allowed: Array.from(sessionMod.ALLOWED_PERMISSIONS),
        log: sessionMod.permissionLog(),
        rules: settings.getSetting('permissionRules') || {},
      });

    case 'privacy/rule': {
      const rules = sessionMod.setRule(body.origin, body.permission, body.allowed);
      return json({ ok: true, rules });
    }

    case 'privacy/rulesClear': {
      sessionMod.clearPermissions();
      return json({ ok: true });
    }

    case 'theme/set': {
      const theme = settings.setUserTheme(body || {});
      appearance.apply();
      scrollbars.refresh();
      windowMod.scheduleAll();
      windowMod.broadcastTheme();
      return json(theme);
    }

    case 'theme/reset': {
      const theme = settings.setUserTheme(null);
      appearance.apply();
      scrollbars.refresh();
      windowMod.scheduleAll();
      windowMod.broadcastTheme();
      return json(theme);
    }

    case 'engines/set': {
      settings.setSettings({ searchEngines: body.engines || {} });
      windowMod.scheduleState();
      return json(settings.getSettings());
    }

    case 'shortcuts':
      return json({ items: shortcuts.list() });

    case 'extensions/toolbar':
      return json({ items: extensions.toolbar(sessionMod.getSession()) });

    case 'extensions/popup': {
      const res = extensions.openPopup(body.id, body.anchor);
      return json(res);
    }

    case 'window/newIncognito': {
      windowMod.createIncognitoWindow(body.url);
      return json({ ok: true });
    }

    case 'window/minimize':
    case 'window/maximize':
    case 'window/close': {
      const rec = windowMod.current();
      if (!rec) return json({ ok: false, error: 'no window' });
      if (route === 'window/minimize') windowMod.minimize(rec);
      else if (route === 'window/maximize') windowMod.toggleMaximize(rec);
      else windowMod.closeWindow(rec);
      return json({ ok: true });
    }

    case 'tabs/open': {
      const tabs = windowMod.getTabs();
      if (tabs && body.url) tabs.create({ url: body.url, activate: true });
      return json({ ok: true });
    }

    case 'window/openExternal': {
      if (body.url) shell.openExternal(body.url);
      return json({ ok: true });
    }

    case 'window/openFolder': {
      if (body.path) shell.openPath(body.path);
      return json({ ok: true });
    }

    case 'update/check':
      return json(await update.check());

    case 'update/download': {
      if (!body.url) return json({ ok: false, reason: '缺少安装包地址' });
      const r = await update.download(body.url, body.version);
      return json(r);
    }

    case 'update/progress':
      return json(update.progress());

    case 'update/install':
      return json(update.install(body.file));

    default:
      return json({ error: 'unknown route: ' + route }, 404);
  }
};

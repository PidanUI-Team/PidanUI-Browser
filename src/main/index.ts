import { app, BrowserWindow, nativeTheme } from 'electron';
import { registerSchemes, registerProtocol } from './protocol';
import * as settings from './store/settings';
import * as history from './store/history';
import * as bookmarks from './store/bookmarks';
import * as downloads from './store/downloads';
import * as api from './api';
import * as debug from './debug';
import { initSession, initIncognitoSession } from './session';
import * as win from './window';
import { registerIpc } from './ipc';
import { attachShortcuts } from './shortcuts';
import { loadExtensions } from './extensions';
import * as panel from './panel';
import * as scrollbars from './scrollbars';
import * as appearance from './appearance';
import * as devtools from './devtools';
import { showAppMenu } from './menu';
import { APP_ID, APP_NAME } from '@shared/constants';

registerSchemes();

app.setName(APP_NAME);
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    win.focusMain(argv);
  });

  app.whenReady().then(boot);

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) win.createMainWindow();
  });

  app.on('before-quit', () => {
    settings.flush();
    history.flush();
    bookmarks.flush();
    downloads.flush();
  });
}

let booted = false;

function refreshExtensionToolbar(): void {
  try {
    const list = require('./extensions').toolbar(require('./session').getSession());
    win.setExtensions(list);
  } catch (e) {
    console.warn('[ext] toolbar', (e as Error).message);
  }
}

async function boot(): Promise<void> {
  if (booted) return;
  booted = true;

  settings.loadSettings();
  // 先同步三态偏好再建窗口，首帧就按目标深浅色绘制
  appearance.apply();
  nativeTheme.on('updated', () => {
    scrollbars.refresh();
    win.scheduleAll();
  });
  history.load();
  bookmarks.load();
  downloads.load();

  const ses = initSession();
  initIncognitoSession();
  registerProtocol(api.handle);
  registerIpc();
  panel.register();
  scrollbars.register();
  devtools.register();
  attachShortcuts();

  // 命令行可以直接带一个网址，也支持 pidan://settings 这种内部页（调试和快捷方式都用得上）
  const startUrl = (process.argv || []).find((a) => /^(https?|pidan):\/\//i.test(a));
  win.createMainWindow(startUrl);

  if (settings.getSetting('enableExtensions')) {
    loadExtensions(ses)
      .then(() => refreshExtensionToolbar())
      .catch((e: Error) => console.warn('[ext]', e.message));
  }

  if (process.env.PIDAN_SHOT || process.env.PIDAN_SHOT_PAGE) {
    setTimeout(async () => {
      const w = win.getMainWindow();
      const tabs = win.getTabs();
      try {
        if (w && process.env.PIDAN_MAX) {
          w.maximize();
          await new Promise((r) => setTimeout(r, 700));
        }
        if (w) await debug.capture(w.webContents, process.env.PIDAN_SHOT);

        // 在外壳里跑 JS（调试按钮点击用：PIDAN_EXEC_SHELL）
        if (w && process.env.PIDAN_EXEC_SHELL) {
          try {
            const r: unknown = await w.webContents.executeJavaScript(process.env.PIDAN_EXEC_SHELL);
            await new Promise((res) => setTimeout(res, Number(process.env.PIDAN_WAIT || 600)));
            const extra = BrowserWindow.getAllWindows().filter(
              (x) => x !== w && x.isVisible(),
            ).length;
            console.log('[shell-exec]', JSON.stringify(r), 'visiblePanels=' + extra);
            if (process.env.PIDAN_SHOT_EXTRA && extra) {
              const t = BrowserWindow.getAllWindows().filter((x) => x !== w && x.isVisible())[0];
              if (process.env.PIDAN_EXEC_EXTRA) {
                try {
                  await t.webContents.executeJavaScript(process.env.PIDAN_EXEC_EXTRA);
                  await new Promise((res) => setTimeout(res, 400));
                } catch (e) {
                  console.log('[extra-exec]', (e as Error).message);
                }
              }
              await debug.capture(t.webContents, process.env.PIDAN_SHOT_EXTRA);
            }
          } catch (e) {
            console.log('[shell-exec]', (e as Error).message);
          }
        }

        // 自绘菜单截图（调试用：PIDAN_SHOT_MENU=路径）
        if (process.env.PIDAN_SHOT_MENU && w) {
          try {
            showAppMenu(w, 40, 48);
            await new Promise((r) => setTimeout(r, 800));
            const panelWin = BrowserWindow.getAllWindows().find((x) => x !== w && x.isVisible());
            if (panelWin) await debug.capture(panelWin.webContents, process.env.PIDAN_SHOT_MENU);
            else console.log('[menu-shot] panel not found');
          } catch (e) {
            console.log('[menu-shot]', (e as Error).message);
          }
        }

        if (tabs && tabs.active && tabs.active.view) {
          const wc = tabs.active.view.webContents;
          // 滚动条拖动自测（PIDAN_DRAG=1）：在滚动条上按一下拖一段，看 scrollY 有没有变
          if (process.env.PIDAN_DRAG) {
            try {
              const b = tabs.active.view.getBounds();
              const sx = b.width - 11;
              const y0 = Math.round(b.height * 0.25);
              const y1 = y0 + 90;
              const send = (type: string, y: number) =>
                wc.sendInputEvent({
                  type,
                  x: sx,
                  y,
                  button: 'left',
                  clickCount: 1,
                } as Electron.MouseInputEvent);
              const before = await wc.executeJavaScript('window.scrollY');
              send('mouseDown', y0);
              for (let i = 1; i <= 6; i++) {
                send('mouseMove', Math.round(y0 + ((y1 - y0) * i) / 6));
                await new Promise((r) => setTimeout(r, 30));
              }
              send('mouseUp', y1);
              await new Promise((r) => setTimeout(r, 150));
              const after = await wc.executeJavaScript('window.scrollY');
              console.log('[drag]', JSON.stringify({ sx, y0, y1, before, after }));
            } catch (e) {
              console.log('[drag]', (e as Error).message);
            }
          }
          // 截图前可以在页面里跑一段 JS（调试用：PIDAN_EXEC="window.scrollTo(0,9999)"）
          if (process.env.PIDAN_EXEC) {
            try {
              await wc.executeJavaScript(process.env.PIDAN_EXEC);
              await new Promise((r) => setTimeout(r, Number(process.env.PIDAN_WAIT || 350)));
            } catch (e) {
              console.log('[exec]', (e as Error).message);
            }
          }
          if (process.env.PIDAN_SHOT_PAGE) {
            await debug.capture(wc, process.env.PIDAN_SHOT_PAGE);
          }
          console.log(
            '[probe]',
            JSON.stringify({
              url: wc.getURL(),
              title: wc.getTitle(),
              loading: wc.isLoading(),
              crashed: wc.isCrashed(),
              views: w ? w.contentView.children.length : 0,
              viewVisible: tabs.active.view.getVisible(),
              viewTopmost:
                !!w &&
                w.contentView.children[w.contentView.children.length - 1] === tabs.active.view,
              bounds: tabs.active.view.getBounds(),
            }),
          );
          if (process.env.PIDAN_DEBUG && process.env.ELECTRON_RENDERER_URL) {
            const diag = await Promise.race([
              wc.executeJavaScript(
                'fetch("./main.ts", { cache: "no-store" }).then(async (r) => r.status + " " + (r.headers.get("content-type") || "") + " " + (await r.text()).slice(0, 120))',
              ),
              new Promise((res) => setTimeout(() => res('FETCH-TIMEOUT'), 3000)),
            ]);
            console.log('[diag] main.ts', diag);
          }
          const r = await Promise.race([
            wc.executeJavaScript(
              'document.title + " || " + (document.body ? document.body.innerText.replace(/\\s+/g, " ").slice(0, 160) : "no-body") + " || app=" + (document.getElementById("app")?.innerHTML.length ?? -1) + " scripts=" + document.scripts.length + " styles=" + document.styleSheets.length + " scrollbar=" + getComputedStyle(document.documentElement).scrollbarColor',
            ),
            new Promise((res) => setTimeout(() => res('EXEC-TIMEOUT'), 3000)),
          ]);
          console.log('[exec]', r);
        }
      } catch (e) {
        console.log('[probe/failed]', (e as Error).message);
      } finally {
        app.quit();
      }
    }, 4500);
  }
}

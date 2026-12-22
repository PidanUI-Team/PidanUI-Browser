// 给 DevTools 换一层皮，别让它跟蛋仔界面反差太大
// 只改背景/高亮这类容器色，正文色不动，保证可读
import { app, nativeTheme, webContents } from 'electron';

const SKIN = `
:root, body {
  --sys-color-cdt-base-container: #fffdf5 !important;
  --sys-color-cdt-base: #fffdf5 !important;
  --sys-color-surface: #fffdf5 !important;
  --sys-color-surface-variant: #fff8e1 !important;
  --sys-color-surface-container: #fff8e1 !important;
  --sys-color-primary: #b8891b !important;
  --sys-color-tonal-container: #fff3cc !important;
  --sys-color-tonal-outline: #f0e6d2 !important;
  --sys-color-divider: #f0e6d2 !important;
  --sys-color-outline: #e6d9bd !important;
  --app-color-toolbar-background: #fff8e1 !important;
  --app-color-toolbar-divider: #f0e6d2 !important;
}

.toolbar {
  background: #fff8e1 !important;
}

.tabbed-pane-header,
.tabbed-pane-header-tabs-container {
  background: #fffdf5 !important;
}

.panel {
  background: #fffdf5 !important;
}
`;

let wired = false;

export function skinAll(): void {
  for (const wc of webContents.getAllWebContents()) {
    try {
      if (wc.isDestroyed()) continue;
      if (wc.getType() !== 'remote') continue; // remote = DevTools 前端
      wc.insertCSS(SKIN, { cssOrigin: 'user' }).catch(() => {});
    } catch {
      /* DevTools 可能正在销毁 */
    }
  }
}

// 主题亮暗跟外壳同步，DevTools 至少不会一半亮一半暗
export function syncThemeSource(): void {
  try {
    nativeTheme.themeSource = 'light';
  } catch {
    /* 个别平台不支持 */
  }
}

export function register(): void {
  if (wired) return;
  wired = true;
  syncThemeSource();

  app.on('web-contents-created', (_e, wc) => {
    try {
      wc.on('devtools-opened', () => {
        // DevTools 前端是异步加载的，多补几次
        setTimeout(skinAll, 350);
        setTimeout(skinAll, 1200);
        setTimeout(skinAll, 2500);
      });
    } catch {
      /* 忽略 */
    }
  });
}

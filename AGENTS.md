# AGENTS.md — PidanUI-Browser 开发约定

本文件面向在本仓库工作的 AI / 协作者。改代码前先读这里，再读相关源码；不要照搬 `PidanUI-Website-Nuxt` 或 `egge-browswer` 的实现。

## 项目定位

- Electron 桌面浏览器外壳：不改 Chromium 内核，所有功能在应用层。
- 技术栈固定：**Electron 45.8.2 + Vite 8.4.1 + Vue 3.5.48 + TypeScript 7.0.2 + Sass**，构建用 `electron-vite 6.0.0`；交互控件基于 **Reka UI 2.12.0**，通用线性图标使用 **Iconify Vue + Lucide**。Tailwind CSS 仅用于原型，不参与当前构建。
- 包管理器：`pnpm@12.18.0`，`pnpm-workspace.yaml` 设置 `nodeLinker: hoisted`（避免 Windows 下 isolated 布局依赖只链一半）。
- 包名 `pidanui-browser`，产品名 `PidanUI Browser`，协议 `pidan://`，数据目录 `%APPDATA%\PidanUI Browser\`。品牌、协议、preload 桥（`window.pidan` / `window.pidanPanel`）已从旧项目 Eggy 平移改名，不要混回 `eggy`。

## 常用命令

```bash
pnpm install        # postinstall 调 tools/install-electron.mjs 安装 Electron 二进制
pnpm dev            # electron-vite dev（Vite dev server + Electron）
pnpm build          # electron-vite build → out/
pnpm start          # electron-vite preview（跑 out/ 产物）
pnpm lint           # oxlint .
pnpm typecheck      # tsc -p tsconfig.node.json && tsc -p tsconfig.web.json
pnpm format         # prettier --write .
pnpm format:check   # prettier --check .
pnpm pack / dist / dist:linux
pnpm icons          # 需要 ffmpeg；把 icons/ 大图生成 96×96 WebP 到 assets/ui
pnpm icons:lucide   # 按 tools/lucide-icons.json 从 @iconify-json/lucide 抽取图标子集
```

- 终端若带 `ELECTRON_RUN_AS_NODE=1`，Electron 会退化成 Node，启动前必须 `env -u ELECTRON_RUN_AS_NODE ...`。
- 自动化截图调试环境变量：`PIDAN_DEBUG=1`、`PIDAN_SHOW=1`（窗口不挪到屏外）、`PIDAN_SHOT=<shell.png>`、`PIDAN_SHOT_PAGE=<page.png>`、`PIDAN_SHOT_MENU=<menu.png>`、`PIDAN_EXEC_SHELL=<js>`、`PIDAN_SHOT_EXTRA=<extra.png>`、`PIDAN_EXEC_EXTRA=<js>`。截图默认落在 `.debug/`（已 gitignore）。`WebContentsView` 的 `capturePage` 偶发 `UnknownVizError`，`debug.ts` 已带 CDP 兜底。

## 架构速览

- `src/main/index.ts`：入口。先 `registerSchemes()`，再 `app.whenReady()` → 载入 store、session、协议、IPC、面板、滚动条、DevTools 皮肤、快捷键、主窗口。
- `src/main/protocol.ts`：`pidan://` 协议。
  - 开发期（存在 `ELECTRON_RENDERER_URL`）：`/api/*`、`/icon/*`、`/exticon/*`、`/asset/*` 自己处理，其余代理到 Vite；`pidan://app/shell/index.html`、`pidan://app/panel/index.html`、`pidan://<page>/` 分别映射到 Vite 的 `shell/index.html`、`panel/index.html`、`pages/<page>.html`。
  - 生产期：从 `out/renderer` 读文件；`/assets/*` 是 Vite 产物；内部页 `pidan://<page>/` → `out/renderer/pages/<page>.html`；`pidan://app/...` → 对应目录。HTML 响应带 CSP（生产严格、开发放宽到 Vite HMR）。
- `src/shared/constants.ts`：应用身份常量（`APP_NAME` / `APP_SHORT_NAME` / `APP_SLUG` / `APP_ID` / `APP_VERSION` / `APP_REPO` / `APP_REPO_URL`），版本号直接读取 `package.json`；主进程、渲染层、HTML 模板之外的代码不要再硬编码应用名或仓库地址。`electron-builder.yml` 的 `appId` / `productName` 与静态 HTML 的 `<title>` 仍需手动保持同步。
- `src/main/window.ts`：多窗口记录、内容区布局（`chromeHeight` / `sideWidth` 由外壳上报）、系统窗口外框与状态快照 `ui:state`。
- `src/main/tabs.ts`：`TabManager`，`WebContentsView` 标签、导航历史、错误页、休眠 / 唤醒（`PIDAN_SLEEP_MIN` 可调试）。`viewSourceUrl` 给 http/https/file 网页生成 `view-source:` 地址（内部页与源码页自身返回 null）；`looksLikeUrl` / `toUrl` 放行 `view-source:`，地址栏可直接输入源码链接。
- `src/main/ipc.ts`：`ui:action` 的动作表（标签、导航、窗口、查找、缩放、书签、菜单、建议、扩展弹窗、查看源代码等）。
- `src/main/panel.ts` + `src/renderer/panel/PanelApp.vue`：自绘菜单面板。打开时先给隐藏窗口发 `panel:items`（携带 `theme` 与打开序号 `seq`），等渲染层画完并通过 `panel:rendered` 回传实测 `offsetHeight` 后，主进程才一次性 `setBounds` + `show`，不要再先按估算高度显示、显示后再 `resize`（会先空一帧再跳高度，看起来像闪两下）。`ROW_H` / `SEP_H` / `PAD_V` / `BORDER` 要与 `.panel` / `.mrow` / `.msep` 的实际尺寸保持一致，`.panel` 只固定上左右、高度随内容自适应。
- `src/main/api.ts`：内部页 `/api/*` 路由（主题、设置、历史、书签、下载、扩展、同步、密码库、隐私、更新等）。
- `src/main/store/*`：JSON 存储（settings / theme、history、bookmarks、downloads），写入有防抖，退出前 `flush()`。
- `src/main/appearance.ts` + `src/shared/appearance.ts`：深浅模式解析与主进程落地。主进程把 `theme.appearance.mode`（`system` / `light` / `dark`）写给 `nativeTheme.themeSource`，渲染层按 `prefers-color-scheme` 解析当前深浅；窗口 / 标签底色与滚动条配色取解析后的颜色。
- `src/main/extensions.ts` + `crx.ts`：扩展加载、工具栏图标、popup、crx / zip 解包安装、商店拉取。
- `src/main/vault.ts`：密码库（PBKDF2-SHA256 150k 次 → AES-256-GCM → safeStorage 包一层）。
- `src/main/session.ts`：`persist:pidan` 与 `incognito-pidan` 分区、UA、权限默认策略与站点规则。
- `src/main/update.ts`：GitHub Release 检查 + 镜像下载 + 静默安装；仓库与 User-Agent 取自 `@shared/constants` 的 `APP_REPO` / `APP_SLUG`。
- `src/preload/shell.ts` 暴露 `window.pidan`（`action` / `chromeHeight` / `ready` / `onState` / `onCommand` / `onTheme` / `platform`，书签弹窗复用它的 `onTheme`）；`src/preload/panel.ts` 暴露 `window.pidanPanel`；`src/preload/page.ts` 给标签页 WebContentsView 用，只在 `location.protocol === 'pidan:'` 时暴露 `window.pidanPage.onTheme`，外站页面什么都不挂；它还在 window 捕获阶段接管源码页「自动换行」复选框的 change（Blink 原生监听会调 Electron 未实现的 PersistentRendererPrefsService，触发即崩渲染进程），自己切换 `.source-container table` 的 `line-wrap` 类。三者 sandbox 下运行，构建为 CJS 到 `out/preload/{shell,panel,page}.js`。
- `src/renderer/shell/ShellApp.vue`：外壳全部交互（标签拖拽、地址栏收缩 / 展开、建议、查找、加载文案轮换、书签栏、扩展栏、标题栏双击最大化）。scoped Sass 里的 `body.vertical` 控制纵向侧栏。
- `src/renderer/pages/main.ts`：按 `<body data-page="...">` 选择 `views/*View.vue`，并全局挂 `UiDialog`。每个内部页是独立 HTML 入口（`src/renderer/pages/<name>.html`），构建为 `out/renderer/pages/<name>.html`。
- `src/renderer/styles/global.scss`：全局主题变量、文档重置与 Reka UI 基础样式入口；`styles/reka.scss`：`.btn`、`.field` 与 Reka 弹出层 / 选择器 / 开关 / 滑块 / 复选框的共用外观（弹层会传送到 body，必须全局定义）；`styles/_page.scss`：内部页共享 scoped mixin。组件专属样式仍写在对应 Vue 文件的 `<style lang="scss" scoped>` 中，不使用 Tailwind 工具类。
- `src/renderer/components/`：`UiDialog`（Reka Dialog）、`ColorPicker`（Reka Popover）、`UiSelect`（Reka Select）、`UiSwitch`、`UiSlider`、`UiCheckbox` 封装；`MascotEgg` 为品牌装饰。
- `src/renderer/icons/`：`index.ts` 注册 `lucide.json` 并导出 `UiIcon`（`UiIcon.vue` 封装 Iconify，支持 `plate` / `plateSize` 彩色圆底；圆底用 `border-radius: 50%` 裁背景，`overflow: visible` 避免 svg 把描线一起按圆形裁掉）；`plates.ts` 维护原图标背景色映射与图标风格状态 `setIconStyle`；`lucide.json` 由 `tools/extract-lucide.mjs` 生成，只包含 `tools/lucide-icons.json` 列出的图标与别名。

## 必须遵守的约定

1. **分号**：语句结束必须有分号（Prettier `semi: true`）。提交前跑 `pnpm format`，保证 `pnpm format:check` 通过。
2. **Lint**：`pnpm lint` 必须 0 error。oxlint 当前把 `unicorn(no-useless-spread)`、`unicorn(no-useless-fallback-in-spread)` 当 correctness 错误：不要写 `[...arr]` 这种无意义拷贝（用 `arr.slice()`），也不要在对象展开里写 `...(x || {})`（用 `Object.assign({}, x)`）。
3. **TypeScript**：TS 7 已移除 `baseUrl`，路径别名写在 `paths` 里且用相对路径（`./src/...`）。`vue-tsc` 不兼容 TS 7，渲染层类型检查用 `tsc -p tsconfig.web.json`（`.vue` 由 `shims-vue.d.ts` 声明为 `DefineComponent`）。主进程 / preload 的 tsconfig 是 `tsconfig.node.json`。
4. **Vue 资源 URL**：`electron.vite.config.ts` 里 `@vitejs/plugin-vue` 显式关闭了 `transformAssetUrls`。模板里的 `/icon/...`、`/asset/...` 是运行时由 `pidan://` 协议动态提供的，**不要**让 Vite 在构建期解析；不要改回默认值，也不要把它们改成 `import` 资源。
5. **内部页链接**：内部页面之间用规范地址 `pidan://settings/` 这类绝对链接；旧式 `/settings.html` 会被协议 302 到规范地址。访问网页才用 `location.href = url`。
6. **主题与深浅模式**：颜色 / 圆角真值只在 `theme/theme.json`，用户覆盖写 `userData/theme.json`。`theme.color` 是浅色基础表，`theme.dark` 只在深色模式下覆盖界面色（cream / surface / surfaceAlt / line / text / textDim / danger），主色与辅助色沿用 `color`。三态偏好 `theme.appearance.mode` 默认 `system`（跟随系统），在「主题与外观 → 外观 → 深浅模式」切换；窗口使用系统外框，不再有窗口圆角字段（`window.radius` / `radius.window` 已移除）；主进程 `appearance.ts` 是 `nativeTheme.themeSource` 的唯一写入方（不要在 devtools 等其他模块再改），渲染层统一由 `composables/useThemeVars.ts` 的 `paintTheme` 按实际解析出的深浅写回 `--*` 变量与 `data-theme` / `color-scheme`，外壳 `applyTheme`、内部页 / 菜单 / 书签弹窗 `applyThemeVars` 与主题页实时预览都走它。CSS 变量统一使用 kebab-case（如 `--primary-deep`、`--surface-alt`、`--text-dim`）；基础色默认值在 `styles/global.scss` 用 `light-dark()` 写了一份与 theme.json 一致的兜底，组件里不要再写死浅色 RGB / 白色字面量，改用 `--on-primary`、`--shadow`（配 `color-mix`）、`--glass*`、`--wash*`、`--scrim`、`--ok-*` / `--warn-*` / `--bad-*` 等语义变量。主题页没有保存按钮：控件直接改本地草稿并由 `watchEffect` 即时预览，深度监听以 120ms 防抖调用 `theme/set`（`pagehide` 与卸载时补写，恢复默认前必须先清掉待写定时器；首帧加载要等 `nextTick` 再开启自动保存，别把默认值当改动写盘）。主进程写主题后除 `windowMod.scheduleAll()`（外壳走 `ui:state`）还要调 `windowMod.broadcastTheme()`，向所有 `pidan://` 页面发送 `page:theme`：内部页经 `window.pidanPage.onTheme`、书签弹窗经 `window.pidan.onTheme` 收到后由 `useThemeVars.ts` 的 `applyRemoteTheme` 重画并通知 `onThemeChange` 订阅者（新标签页 / 错误页的蛋仔与文案）；主题页本身是编辑源头，不订阅推送。不要再引入协议长轮询来同步主题。新增主题字段要同时改 `src/shared/types.ts`、`settings.ts` 的 `loadTheme` 合并列表与 `setUserTheme` 的 `nestedKeys`。
7. **新页面 / 新入口**：内部页要同时加 `src/renderer/pages/<name>.html`、`views/<Name>View.vue`、`pages/main.ts` 的 registry、`electron.vite.config.ts` 的 `pageEntries`、`protocol.ts` 的 `PAGES`。新增 Vite 入口 key 不要重名（曾因 `bookmark` 同时用作弹窗入口与页面入口导致弹窗产物被覆盖，弹窗入口 key 现为 `bookmark-dialog`，页面 key 带 `page-` 前缀）。
8. **图标**：工具栏、设置项、菜单、状态提示等通用线性 UI 图标统一用 `@/icons` 的 `UiIcon`（Iconify，Lucide，例如 `<UiIcon icon="lucide:search" :width="16" :height="16" />`）；新增 Lucide 图标要先加进 `tools/lucide-icons.json` 再跑 `pnpm icons:lucide`，不要直接导入整套 `@iconify-json/lucide`，也不要让 Iconify 走在线 API（CSP `connect-src 'self'` 会拦截）。**图标风格**由主题 `icon.prefer` 驱动：功能入口图标（标签页、工具栏按钮、设置导航、菜单项、列表图标、密码库锁等）传 `plate`（个别尺寸用 `plateSize`）；`color` 时 `UiIcon` 加彩色圆底（底色由 `icons/plates.ts` 按 `assets/ui/1-*.webp` 原背景主色映射并略提饱和度，原包没有的用琥珀黄回退）和白色描线；圆底的圆形裁剪只作用于背景，不要给图标本体加 `clip-path` 或让 svg 的 `overflow` 重新裁掉描线，`mono` 时不加底、保持现有深色描线。外壳 `applyTheme`、内部页 `applyThemeVars`、菜单面板 `PanelPayload.iconStyle`、主题页 `ThemeView` 的实时预览都要调用 `setIconStyle`；小尺寸工具图标（下拉箭头、勾选、查找栏、窗口控制等）不加 `plate`。标签页图标：站点真实 favicon 仍用 `<img>`，页面没给出 favicon 时 `TabManager.loadMetaIcon` 会在加载完成后从 head 里按 `link` 图标（`icon` / `apple-touch-icon` / `mask-icon`）→ 专用 `icon` meta（`name=icon`、`msapplication-*logo` / `TileImage`）→ 社交图（`og:image` / `twitter:image` 等）的顺序兜底；主进程对内部页返回 `favicon: null`，由 `ShellApp.vue` 的 `tabIcon` 按 `pidan://` 路由映射到 Lucide，仍无图标的外站回退 `lucide:globe`。品牌素材、favicon、扩展图标与蛋仔装饰继续走 `/icon/<用途>`：`icons.ts` 扫描 `assets/ui`（优先）与 `icons/`，命名 `1-用途.webp`（彩色）/ `0-用途.webp`（无色），缺图回退内置 SVG；新增用途要补 `ALIASES` / `PATHS`。主进程菜单项里的 `/icon/<用途>` 路径由 `PanelApp.vue` 的 `MENU_ICONS` 映射到 Lucide，新增菜单图标时同步补映射。
9. **素材**：运行时图片统一 WebP（`assets/ui`、`assets/mascot`、`assets/logo`）。仅 `assets/brand/pidan.png`、`assets/brand/pidan.ico`、`build/icon.png` 保留 PNG / ICO 供窗口与 electron-builder 使用。转图命令：`ffmpeg -y -i in.png -c:v libwebp -quality 86 -compression_level 6 -preset picture out.webp`。新增蛋仔 / 序列帧图都要同步改引用后缀（`MascotEgg.vue`、`protocol.ts` 的 logo、`AboutView.vue`、`ThemeView.vue`）。
10. **窗口与协议**：不要随便改 `pidan://` scheme 名、`persist:pidan` / `incognito-pidan` 分区名、`appId`、`productName`、`main` 字段、preload 输出文件名（主进程按 `out/preload/shell.js`、`out/preload/panel.js`、`out/preload/page.js` 引用）。
11. **安全**：内部页没有 Node 能力；`contextIsolation: true`、`sandbox: true`、`nodeIntegration: false` 不要放宽。preload 只暴露白名单方法。CSP 由协议响应头注入，不要在 HTML 里加会冲突的 meta CSP。
12. **格式 / 构建**：`out/`、`dist/`、`.debug/`、`node_modules/` 不入库。`assets/`、`build/`、`theme/`、`pnpm-lock.yaml` 在 `.prettierignore` 里，不要对它们跑 Prettier。
13. **样式与控件**：能用 Reka UI 的交互控件（Dialog、Popover、Select、Switch、Checkbox、Slider 等）优先用 Reka 与 `components/Ui*.vue` 封装，不要重新手写弹层、键盘导航或遮罩逻辑；只有品牌化 / 特殊布局部分才手写 CSS。共用骨架类放 `styles/reka.scss`（`.btn`、`.field`、`.rk-*`），页面专属样式写 Vue 组件的 `<style lang="scss" scoped>`，共享页面规则通过 `styles/_page.scss` 的 mixin 注入；`styles/global.scss` 只放主题变量、重置、挂载点与 `@use './reka'`。Tailwind CSS 仅用于原型，不要加回依赖、Vite 插件或工具类。交互控件 hover / active 只保留颜色、边框、透明度等必要反馈，不做位移、缩放或阴影悬浮；蛋仔等装饰元素除外。
14. **滚动条**：不再使用自定义图片或 `::-webkit-scrollbar` 伪元素；`src/main/scrollbars.ts` 按当前解析出的深浅配色注入 `:root { scrollbar-color: <primaryDeep> <surfaceAlt>; }`（深色用 `theme.dark.surfaceAlt`），换主题或系统深浅色变化时调用 `scrollbars.refresh()` 更新所有已打开页面。移除自定义图片样式是因为滚动条比较窄，而滚动条素材比较宽，拉伸后看起来会比较奇怪。

## 提交与协作

- 分支：`feat/stage-one` 上开发；不直接推 `main` / `master`，合并走 PR。
- 提交信息用中文，带 `feat:` / `fix:` / `style:` / `refactor:` / `chore:` / `docs:` 前缀；正文说明为什么与影响面，不要用反引号包代码片段。
- **分阶段提交**：按「工程配置 → 主进程 / preload → 渲染层 → 文档 → 素材」拆分提交；**图片素材留到收尾提交**。每次 `git add` 用具体路径，不要 `git add -A` 把图片混进代码提交。
- 提交前至少跑通：`pnpm format:check`、`pnpm lint`、`pnpm typecheck`、`pnpm build`；改了 UI 再按 `README` 的调试变量截图核对。CI 目前只有 `Lint & Typecheck` 与 `Prettier`，构建 / 发布 CI 暂未引入，不要擅自加 `build.yml`。
- 依赖变更必须同时提交 `pnpm-lock.yaml`（CI 用 `--frozen-lockfile`）。改 `electron.vite.config.ts` 后先 `pnpm build` 验证产物齐全（尤其是 `out/renderer/bookmark/index.html`、`out/renderer/pages/*.html`）。
- 不要用 `git checkout <file>` / `git restore` 撤临时改动；要撤就精确编辑或先提交。

## 已知坑

- `electron-vite` 的 renderer 多入口 key 冲突会导致某个 HTML 不产出（见第 7 条）。
- Vite 会把 Vue 模板里的静态 `src="/icon/..."` 当构建期资源解析，必须保持 `transformAssetUrls: false`。
- 开发期 CSP 只允许 `http://localhost:5173` 与 `ws://localhost:5173`；改 dev server 端口要同步改 `electron.vite.config.ts` 与 `protocol.ts`。
- 开发期 `pidan://<page>/` 代理 Vite 的 `/pages/<page>.html`，但 HTML 里的相对 `./main.ts` 会按外层地址解析成 `pidan://<page>/main.ts`；`protocol.ts` 必须把它映射到 `/pages/main.ts`，书签弹窗同理映射到 `/bookmark/main.ts`，否则 Vue 不会挂载。
- `app.getAppPath()` 在开发期是项目根，打包后是 asar 根；`theme/`、`assets/`、`out/renderer` 都按它拼接，所以 `electron-builder.yml` 的 `files` 必须包含 `out/**/*`、`assets/**/*`、`theme/**/*`、`package.json`。
- 外壳与网页是两个原生 View；外壳加载、网页加载完成和窗口显示时都要调用 `TabManager.raise()`，确保 `WebContentsView` 位于最上层。窗口使用 `frame: true` + `titleBarStyle: 'hidden'`，由系统绘制外框、投影和缩放 / 最大化最小化动画，自绘标题栏按钮保留，不再使用 `transparent: true`、自绘缩放热区与 `.pageframe`。
- 扩展相关 API 统一走 `session.extensions`（`getAllExtensions` / `loadExtension` / `removeExtension`）；旧的 `session.getAllExtensions()` / `session.loadExtension()` / `session.removeExtension()` 在 Electron 45 已弃用，调用会打印弃用警告。

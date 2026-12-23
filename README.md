# PidanUI-Browser

![Last Commit](https://img.shields.io/github/last-commit/PidanUI-Team/PidanUI-Browser?label=Last%20Commit)
[![Electron](https://img.shields.io/badge/Electron-45.8.2-47848F?logo=Electron&logoColor=white)](https://www.electronjs.org/zh/)
[![Vue](https://img.shields.io/badge/Vue-3.5.48-4FC08D?logo=Vue.js&logoColor=white)](https://cn.vuejs.org/)
[![Vite](https://img.shields.io/badge/Vite-8.4.1-9135FF?logo=Vite&logoColor=white)](https://cn.vitejs.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.0.2-3178C6?logo=TypeScript&logoColor=white)](https://www.typescriptlang.org/)
[![Sass](https://img.shields.io/badge/Sass-scoped-CC6699?logo=sass&logoColor=white)](https://sass-lang.com/)
![License](https://img.shields.io/badge/License-AGPL--3.0-orange)

PidanUI 的浏览器：基于 **Electron 45.8.2 + Vite 8.4.1 + Vue 3.5.48 + TypeScript 7.0.2 + Sass** 的定制浏览器外壳。不改 Chromium 内核，所有能力都在应用层实现；外壳、菜单、书签弹窗与全部内部页面均为 Vue 单文件组件。交互控件渐进使用 **Reka UI**（Dialog、Popover、Select、Switch、Checkbox、Slider 等），通用线性图标使用 **Iconify + Lucide**，页面专属样式写在 scoped Sass，主题变量驱动外观。Tailwind CSS 仅用于早期原型，不参与当前构建。

## 功能

- 多标签页：新建 / 关闭 / 切换 / 拖拽排序 / 中键关闭 / 右键菜单 / 标签休眠与唤醒
- 地址栏：网址与搜索词自动判别（放行 `view-source:` 源码链接）、历史建议、安全状态图标、域名收缩与展开动画
- 导航：前进 / 后退 / 刷新 / 强制刷新 / 停止 / 主页、加载进度、蛋仔加载动画
- 书签栏 + 书签页、历史记录、下载管理器、扩展加载、设置页
- 扩展：支持 crx / zip / 已解压目录安装，支持按 Chrome 商店 / Edge 加载项链接或 32 位 ID 直装
- 页面内查找、缩放、DevTools、打印、查看网页源代码（菜单 / 右键 / Ctrl+U，新标签页以 `view-source:` 打开）、原生右键菜单（自绘面板）
- Chrome 同款快捷键
- 系统窗口外框 + 隐藏标题栏 + 自绘标题栏按钮（保留最大化 / 最小化 / 贴靠原生动画）
- 自定义 `pidan://` 协议承载外壳、内部页面与 `/api/*`
- 本地加密密码库（PBKDF2-SHA256 + AES-256-GCM + safeStorage）
- 隐私与安全：缓存 / Cookie / 站点数据清理、站点权限规则与请求日志
- 本机账户 + `SyncProvider` 接口（云同步留位）
- 主题与外观：深浅模式（跟随系统 / 浅色 / 深色，默认跟随系统）、主色、侧栏 / 顶部标签栏、图标风格、主页蛋仔、动效开关；所有改动即时生效并自动保存（没有保存按钮），窗口沿用系统外框、不提供窗口圆角设置
- 自更新：检查 GitHub Release，按镜像下载并静默覆盖安装

## 开发

环境要求：Node 22+、pnpm（版本由 `packageManager` 固定为 pnpm 12.18.0，可用 Corepack 启用）、本机 `ffmpeg`（仅重新生成图标素材时需要）。

```bash
pnpm install
pnpm dev
```

`pnpm dev` 会启动 electron-vite 的 Vite dev server 与 Electron；开发期 `pidan://` 请求由主进程代理到 Vite（保留 HMR 与 `pidan://` 源）。

> 如果终端里设置了 `ELECTRON_RUN_AS_NODE=1`（部分 IDE / Agent 环境会注入），Electron 会退化成普通 Node 进程，启动前请先取消该变量。

## 检查与格式

```bash
pnpm lint         # oxlint
pnpm typecheck    # tsc（主进程 / preload / 渲染层 TS）
pnpm format       # Prettier 写入
pnpm format:check # Prettier 检查
```

配置参照 `PidanUI-Website-Nuxt`：oxlint 只查 correctness，Prettier 负责排版（分号、单引号、100 列、尾逗号、`endOfLine: auto`）。CI 目前只包含 `Lint & Typecheck` 与 `Prettier` 两个独立工作流，构建 / 发布 CI 暂未引入。

## 样式约定

- 交互控件优先使用 Reka UI；共用封装在 `components/UiDialog.vue`、`UiSelect.vue`、`UiSwitch.vue`、`UiSlider.vue`、`UiCheckbox.vue`，颜色选择器基于 Reka Popover，不需要重复手写遮罩、定位和键盘逻辑。
- 通用骨架类（`.btn`、`.field`、`.rk-*`）集中在 `styles/reka.scss`，因为 Reka 弹层会传送到 `body`；组件专属外观仍写在对应 Vue 文件的 `<style lang="scss" scoped>` 中。
- `styles/global.scss` 只保留主题变量、文档重置、挂载点和 Reka 基础样式入口；`styles/_page.scss` 用 mixin 分发内部页面的共享规则，避免重复维护。
- 主题变量统一使用 kebab-case，例如 `--primary-deep`、`--surface-alt`、`--text-dim`，与 `applyTheme` / `applyThemeVars` / `paintTheme` 的注入方式一致。
- 深浅模式：`theme.appearance.mode` 支持 `system` / `light` / `dark`，默认跟随系统；主进程把它写入 `nativeTheme.themeSource`，渲染层按 `prefers-color-scheme` 解析后用 `theme.dark` 覆盖界面色（主色不变）。`styles/global.scss` 用 `light-dark()` 给首帧兜底，并定义 `--on-primary`、`--shadow`、`--glass*`、`--wash*`、`--scrim`、`--ok-*` / `--warn-*` / `--bad-*` 等语义变量；组件里不要写死浅色字面量。
- Tailwind CSS 仅作为原型工具，未安装依赖、未接入 Vite，也不要在正式组件里添加工具类。
- 滚动条使用浏览器默认样式，并由主进程按主题色显式设置 `scrollbar-color`（滑块 `--primary-deep`、轨道 `--surface-alt`）。移除自定义图片样式是因为滚动条比较窄，而滚动条素材比较宽，拉伸后看起来会比较奇怪。
- 交互控件 hover / active 只保留颜色、边框、透明度等必要反馈，不做位移、缩放或阴影悬浮；蛋仔等装饰元素仍保留动效。

## 构建与打包

```bash
pnpm build        # electron-vite build → out/
pnpm start        # 用构建产物启动（electron-vite preview）
pnpm pack         # 生成未打包目录（electron-builder --dir）
pnpm dist         # Windows NSIS 安装包，输出到 dist/
pnpm dist:linux   # Linux AppImage + deb
```

构建产物在 `out/`：`out/main/index.js`、`out/preload/{shell,panel,page}.js`、`out/renderer/**`。生产模式下 `pidan://` 直接从 `out/renderer` 读文件并附带严格 CSP。

## 目录

```
src/main/            主进程（TypeScript）：窗口、标签、协议、IPC、存储、扩展、隐私、密码库、更新、同步
src/preload/         shell / panel / page 三个安全桥（只暴露白名单方法；page 仅对 pidan:// 页面暴露主题推送）
src/renderer/        Vue 3 渲染层
  shell/             浏览器外壳（标签栏、工具栏、地址栏、查找栏、书签栏、建议列表）
  panel/             自绘菜单面板
  bookmark/          收藏弹窗
  pages/             内部页面（每个 HTML 一个入口，共用 pages/main.ts 与 views/*.vue）
  components/        MascotEgg、UiDialog、UiSelect、UiSwitch、UiSlider、UiCheckbox、ColorPicker 等共用组件
  composables/       useApi、useDialog、format、useThemeVars
  icons/             Iconify 注册入口与按需生成的 lucide.json 子集
  styles/            global.scss（主题变量与重置）、reka.scss（Reka 基础外观）、_page.scss（scoped 共享 mixin）
src/shared/types.ts  主进程与渲染层共用的数据类型
theme/theme.json     默认主题：配色、圆角、动效、文案、布局、搜索引擎
assets/              运行时素材（WebP）、图标与蛋仔
build/icon.png       electron-builder 图标
tools/               Electron 二进制安装、图标生成脚本
```

## 内部页面

| 地址                  | 页面       |
| --------------------- | ---------- |
| `pidan://newtab/`     | 新标签页   |
| `pidan://settings/`   | 设置       |
| `pidan://history/`    | 历史记录   |
| `pidan://bookmarks/`  | 书签       |
| `pidan://downloads/`  | 下载       |
| `pidan://extensions/` | 扩展程序   |
| `pidan://passwords/`  | 密码库     |
| `pidan://privacy/`    | 隐私与安全 |
| `pidan://theme/`      | 主题与外观 |
| `pidan://engines/`    | 搜索引擎   |
| `pidan://shortcuts/`  | 快捷键     |
| `pidan://about/`      | 关于       |
| `pidan://error/`      | 加载失败页 |

内部页面通过 `pidan://<host>/api/*` 取数据，拿不到 Node 能力；标签页的 `preload/page.js` 只对 `pidan://` 页面暴露 `window.pidanPage.onTheme` 主题推送桥，外站页面不挂任何对象。

## 素材与图标

运行时素材已统一转为 WebP（`assets/ui`、`assets/mascot`、`assets/logo`），体积由约 3.8 MB 降到约 0.9 MB（运行时图片约 0.6 MB）；只有打包链路需要的 `assets/brand/pidan.png`、`assets/brand/pidan.ico` 与 `build/icon.png` 保留 PNG / ICO。

图标分两层：工具栏、设置项、菜单、状态提示等通用线性图标用 `@iconify/vue` 渲染 Lucide（`import { UiIcon } from '@/icons'`），图标数据由 `pnpm icons:lucide` 按 `tools/lucide-icons.json` 从 `@iconify-json/lucide` 抽成 `src/renderer/icons/lucide.json` 子集，运行时不请求 Iconify API。功能入口图标（标签页、工具栏按钮、设置导航、菜单项、列表图标、密码库锁等）在主题「图标风格」选「彩色」时带彩色圆底与白色描线，底色按原图标包 `assets/ui/1-*.webp` 的背景主色映射（缺失用途沿用琥珀黄回退），选「无色」时去掉圆底并改用深色描线；彩色圆底的圆形裁剪只作用于背景，图标描线不会被圆形裁切；主题页切换即时预览并自动保存，外壳与已打开的内部页同步生效。标签页图标在站点有真实 favicon 时仍显示图片，没有 favicon 时依次从 head 的 `link` 图标、专用 icon meta（`name=icon`、`msapplication-*`）和社交图（`og:image` / `twitter:image`）兜底，仍无则回退 `lucide:globe`；内部页按路由映射 Lucide 图标，品牌素材、favicon、扩展图标与蛋仔装饰继续走 `/icon/<用途>`，按 `1-用途.webp`（彩色）/ `0-用途.webp`（无色）放进 `assets/ui/`，中英文用途名都认，缺图时使用内置矢量占位图标。`pnpm icons` 会把 `icons/` 里的大图缩成 96×96 WebP（依赖 `ffmpeg` 的 libwebp，缺失时退回 PNG）。完整清单见 `assets/ui/README.md`。

## 已知限制

- **DRM 加密流媒体不可用**（Netflix、部分会员片源）：Electron 不带 Widevine，无解
- 扩展的 `chrome.action` 弹出面板宿主已实现，但部分商店扩展仍依赖 Chromium 安装通道
- 窗口使用 `frame: true` + `titleBarStyle: 'hidden'`，由系统绘制外框与投影；自绘标题栏按钮保留，缩放 / 贴靠 / 最大化最小化动画由 Windows 提供，因此不再有透明窗口圆角、窗口圆角设置与自绘缩放热区

## 数据位置

`%APPDATA%\PidanUI Browser\`：`settings.json`、`theme.json`、`bookmarks.json`、`history.json`、`downloads.json`、`account.json`、`vault.bin`、`extensions/`、`updates/`

## 许可证

本项目采用 **AGPL v3** 许可证。

**禁止商业用途。** 任何个人或组织不得将本项目及其衍生作品用于商业目的。使用、修改、分发本项目时，请遵守 AGPL v3 的相关条款。

## 版权声明

- 本项目为《蛋仔派对》粉丝二次创作，非官方出品，禁止用于商业用途。
- 所有视觉素材均来自合规渠道或团队重绘，未使用游戏拆包/解包资源。
- 《蛋仔派对》是网易游戏的注册商标，Windows 是微软公司的注册商标。
- 本项目与网易、微软无任何隶属或赞助关系。

应用图标放这里：

- `logo.webp` — 512×512，关于页 / 站内 Logo（由 `assets/brand/pidan.png` 转出）
- `../brand/pidan.png` — 窗口图标与安装包图标源文件（Electron / electron-builder 在 Windows 上需要 PNG / ICO，故保留 PNG）
- `../brand/pidan.ico` — Windows 安装包图标

运行时素材已统一转为 WebP（`assets/ui`、`assets/mascot`、`assets/scroll`、`assets/logo`），只有 `assets/brand/pidan.png` 与 `build/icon.png` 保留 PNG 供打包链路使用。

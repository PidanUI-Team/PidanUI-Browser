// 安装 Electron 二进制（electron 45 不再自带 postinstall，由项目根 postinstall 调用）
// 已安装则 install.js 会直接跳过；本地优先走镜像复用 @electron/get 缓存，CI 走官方源
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const installScript = join(root, 'node_modules', 'electron', 'install.js');

if (!existsSync(installScript)) {
  console.error('[install-electron] 未找到 node_modules/electron，请先执行 pnpm install');
  process.exit(1);
}

const isCI = Boolean(process.env.CI || process.env.GITHUB_ACTIONS);
const env = { ...process.env };

// pnpm 不会把 .npmrc 里的自定义键透传给生命周期脚本，这里显式补镜像
if (!isCI && !env.ELECTRON_MIRROR && !env.npm_config_electron_mirror) {
  env.ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/';
}

// 传参透传，便于手动指定 --force 等调试行为
const result = spawnSync(process.execPath, [installScript, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env,
});

if (result.error) {
  console.error(`[install-electron] 启动失败：${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 0);

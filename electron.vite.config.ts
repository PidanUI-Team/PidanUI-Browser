import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';

const sharedAlias = {
  '@shared': resolve(__dirname, 'src/shared'),
  '@': resolve(__dirname, 'src/renderer'),
};

const pageEntries = [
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
];

export default defineConfig({
  main: {
    resolve: { alias: sharedAlias },
    build: {
      rollupOptions: {
        input: { index: resolve(__dirname, 'src/main/index.ts') },
      },
    },
  },
  preload: {
    resolve: { alias: sharedAlias },
    build: {
      rollupOptions: {
        input: {
          shell: resolve(__dirname, 'src/preload/shell.ts'),
          panel: resolve(__dirname, 'src/preload/panel.ts'),
        },
        output: { entryFileNames: '[name].js' },
      },
    },
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    base: '/',
    resolve: { alias: sharedAlias },
    // 图标 / 素材由 pidan:// 协议动态提供，禁止 Vue 把静态 src 当构建期资源去解析
    plugins: [vue({ template: { transformAssetUrls: false } }), tailwindcss()],
    server: {
      port: 5173,
      strictPort: true,
      hmr: { host: 'localhost', port: 5173, protocol: 'ws' },
    },
    build: {
      rollupOptions: {
        input: {
          shell: resolve(__dirname, 'src/renderer/shell/index.html'),
          panel: resolve(__dirname, 'src/renderer/panel/index.html'),
          'bookmark-dialog': resolve(__dirname, 'src/renderer/bookmark/index.html'),
          ...Object.fromEntries(
            pageEntries.map((name) => [
              name,
              resolve(__dirname, `src/renderer/pages/${name}.html`),
            ]),
          ),
        },
      },
    },
  },
});

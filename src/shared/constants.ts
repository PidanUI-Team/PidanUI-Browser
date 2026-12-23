// 应用身份常量：主进程、preload 与渲染层共用，避免名称、仓库等在各处硬编码。
// electron-builder.yml 的 appId / productName 由打包配置自己读取，修改这里时需同步。
import pkg from '../../package.json';

export const APP_NAME = 'PidanUI Browser';
export const APP_SHORT_NAME = 'PidanUI';
// 安装包文件名、GitHub 请求 User-Agent 用的无空格写法
export const APP_SLUG = 'PidanUI-Browser';
export const APP_ID = 'com.pidanui.browser';
// 版本号唯一真值在 package.json，升版只改 package.json
export const APP_VERSION = String(pkg.version);
export const APP_REPO = 'PidanUI-Team/PidanUI-Browser';
export const APP_REPO_URL = `https://github.com/${APP_REPO}`;

import { addCollection } from '@iconify/vue';
import lucide from './lucide.json';

// 只注册 tools/lucide-icons.json 中列出的图标；缺失图标不会动态请求 Iconify API（CSP 也不允许）。
addCollection(lucide);

export { default as UiIcon } from './UiIcon.vue';

import { ref } from 'vue';

// 图标风格对应旧版 1-/0- 两套素材：彩色 = 彩色圆底 + 白色描线；无色 = 去掉圆底，描线沿用当前深色。
export type IconStyle = 'color' | 'mono';

export const iconStyle = ref<IconStyle>('color');

export function setIconStyle(prefer?: string | null): void {
  const value: IconStyle = prefer === 'mono' ? 'mono' : 'color';
  iconStyle.value = value;
  if (typeof document !== 'undefined') document.documentElement.dataset.iconStyle = value;
}

// 彩色底取原图标包 assets/ui/1-*.webp 的背景主色；原图标包没有的用途沿用 icons.ts 回退图的琥珀黄。
const PLATE_COLORS: Record<string, string> = {
  'arrow-left': '#325691', // 1-back
  'arrow-right': '#3E68AC', // 1-forward
  'rotate-cw': '#94C58F', // 1-reload
  'refresh-cw': '#94C58F', // 1-reload
  house: '#B4CFEB', // 1-home
  menu: '#EFD67B', // 1-menu
  search: '#EC9C66', // 1-search
  history: '#9BAEDD', // 1-history
  download: '#A7CBED', // 1-download
  star: '#E5BB6C', // 1-star
  puzzle: '#CCBDE0', // 1-extension
  copy: '#B09EC4', // 1-copy
  printer: '#8BC2D2', // 1-print
  terminal: '#7FB890', // 1-terminal
  sparkles: '#A4CCD9', // 1-clean
  'circle-help': '#D686B8', // 1-help
  'circle-alert': '#76808A', // 1-crash
  x: '#D46665', // 1-close
};

const FALLBACK_PLATE = '#FBB63C';

// 原素材带玻璃高光，平均色偏灰；渲染前把饱和度稍微提一点，小尺寸下更有彩色圆点的辨识度
function boostSaturation(hex: string, amount: number): string {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return hex;
  const rgb = [1, 2, 3].map((i) => parseInt(m[i], 16));
  const luma = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
  return (
    '#' +
    rgb
      .map((v) =>
        Math.max(0, Math.min(255, Math.round(luma + (v - luma) * (1 + amount))))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

export function plateColor(icon: string): string {
  const name = icon.startsWith('lucide:') ? icon.slice('lucide:'.length) : icon;
  return boostSaturation(PLATE_COLORS[name] || FALLBACK_PLATE, 0.22);
}

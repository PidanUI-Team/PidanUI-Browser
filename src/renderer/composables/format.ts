// 时间、大小、颜色等展示格式化工具（内部页面共用）

function pad2(n: number): string {
  return n < 10 ? '0' + n : '' + n;
}

export function fmtTime(ts: number): string {
  const d = new Date(ts);
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

export function fmtDate(ts: number): string {
  const d = new Date(ts);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

export function fmtDay(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return '今天';
  const y = new Date(now.getTime() - 86400000);
  if (d.toDateString() === y.toDateString()) return '昨天';
  return fmtDate(ts);
}

export function fmtSize(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return (i === 0 ? n : n.toFixed(1)) + ' ' + units[i];
}

export function mb(n: number): string {
  return (n / 1048576).toFixed(1) + ' MB';
}

const COLORS = [
  '#F5C518',
  '#FF9AA2',
  '#7FC8F8',
  '#7FD1AE',
  '#C4A2F5',
  '#F7A072',
  '#6FD3D3',
  '#E58BB5',
];

export function palette(seed: string): string {
  let h = 0;
  const s = String(seed || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973;
  return COLORS[h % COLORS.length];
}

export function letterOf(text: string | null | undefined): string {
  const s = String(text || '?').replace(/^https?:\/\/(www\.)?/, '');
  return s.slice(0, 1).toUpperCase() || '?';
}

// 把主色压暗/提亮一点，得到 primaryDeep 之类的派生色
export function shade(hex: string, amt: number): string {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return hex;
  const rgb = [1, 2, 3].map((i) => {
    let v = parseInt(m[i], 16) / 255;
    v = amt < 0 ? v * (1 + amt) : v + (1 - v) * amt;
    return Math.max(0, Math.min(255, Math.round(v * 255)));
  });
  return '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
}

export function kebab(s: string): string {
  return s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
}

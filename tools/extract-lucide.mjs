import fs from 'node:fs';
import path from 'node:path';

// 从 @iconify-json/lucide 抽出界面实际用到的图标，避免把整套 2000+ 图标打进安装包。
const root = path.resolve(import.meta.dirname, '..');
const source = JSON.parse(
  fs.readFileSync(path.join(root, 'node_modules/@iconify-json/lucide/icons.json'), 'utf8'),
);
const requested = JSON.parse(fs.readFileSync(path.join(root, 'tools/lucide-icons.json'), 'utf8'));

const icons = {};
const aliases = {};
const pending = requested.slice();
const seen = new Set();

while (pending.length) {
  const name = pending.pop();
  if (seen.has(name)) continue;
  seen.add(name);
  if (source.icons[name]) {
    icons[name] = source.icons[name];
  } else if (source.aliases && source.aliases[name]) {
    aliases[name] = source.aliases[name];
    pending.push(source.aliases[name].parent);
  } else {
    throw new Error('Lucide 图标不存在: ' + name);
  }
}

const output = {
  prefix: source.prefix,
  icons,
  width: source.width,
  height: source.height,
};
if (Object.keys(aliases).length) output.aliases = aliases;

const target = path.join(root, 'src/renderer/icons/lucide.json');
fs.writeFileSync(target, JSON.stringify(output) + '\n', 'utf8');
console.log(
  '已生成 ' +
    Object.keys(icons).length +
    ' 个图标 + ' +
    Object.keys(aliases).length +
    ' 个别名 → ' +
    target,
);

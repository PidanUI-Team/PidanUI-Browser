/**
 * 把 icons/ 里的大图缩成 assets/ui/ 里的小图标。
 * 用法：pnpm run icons
 *
 * 规则：只处理 1-xxx / 0-xxx 这种命名的文件，输出统一 96×96 WebP（界面显示 17px，@2x 也够清晰）。
 * 优先用 ffmpeg 的 libwebp 编码；机器上没有 ffmpeg 时退回 PNG，图标加载器两种格式都认。
 */
const { app, nativeImage } = require('electron');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'icons');
const OUT = path.join(ROOT, 'assets', 'ui');
const SIZE = 96;

app.whenReady().then(() => {
  fs.mkdirSync(OUT, { recursive: true });

  let files = [];
  try {
    files = fs.readdirSync(SRC);
  } catch {
    console.log('没有找到 icons/ 目录');
    app.quit();
    return;
  }

  let done = 0;
  let skipped = 0;

  for (const f of files) {
    const m = /^([01])-(.+)\.(png|jpg|jpeg|webp)$/i.exec(f);
    if (!m) {
      skipped++;
      continue;
    }
    const img = nativeImage.createFromPath(path.join(SRC, f));
    if (img.isEmpty()) {
      console.log('读不了：' + f);
      skipped++;
      continue;
    }
    const size = img.getSize();
    const resized =
      size.width > SIZE ? img.resize({ width: SIZE, height: SIZE, quality: 'best' }) : img;
    const base = m[1] + '-' + m[2];
    const tmp = path.join(OUT, base + '.tmp.png');
    const webp = path.join(OUT, base + '.webp');
    fs.writeFileSync(tmp, resized.toPNG());

    const r = spawnSync(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-i',
        tmp,
        '-c:v',
        'libwebp',
        '-quality',
        '86',
        '-compression_level',
        '6',
        '-preset',
        'picture',
        webp,
      ],
      { stdio: 'inherit' },
    );
    if (r.status === 0 && fs.existsSync(webp)) {
      fs.rmSync(tmp, { force: true });
      console.log('✓ ' + f + '  ->  assets/ui/' + base + '.webp');
    } else {
      const fallback = path.join(OUT, base + '.png');
      fs.renameSync(tmp, fallback);
      console.log('! ' + f + '  ->  assets/ui/' + base + '.png（未找到 ffmpeg，保留 PNG）');
    }
    done++;
  }

  console.log(
    '\n完成：生成 ' + done + ' 个，跳过 ' + skipped + ' 个（没按 1-xxx / 0-xxx 命名的会跳过）',
  );
  app.quit();
});

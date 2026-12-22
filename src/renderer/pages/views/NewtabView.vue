<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue';
import MascotEgg from '@/components/MascotEgg.vue';
import { apiGet } from '@/composables/useApi';
import { letterOf, palette } from '@/composables/format';
import type { Settings, Theme } from '@shared/types';

const SHORTCUTS = [
  { name: '百度', url: 'https://www.baidu.com' },
  { name: '哔哩哔哩', url: 'https://www.bilibili.com' },
  { name: '知乎', url: 'https://www.zhihu.com' },
  { name: 'GitHub', url: 'https://github.com' },
  { name: '网易云', url: 'https://music.163.com' },
  { name: '淘宝', url: 'https://www.taobao.com' },
  { name: '微博', url: 'https://weibo.com' },
  { name: '豆瓣', url: 'https://www.douban.com' },
  { name: 'Gitee', url: 'https://gitee.com' },
  { name: 'Bing', url: 'https://cn.bing.com' },
  { name: 'Chrome 商店', url: 'https://chromewebstore.google.com/' },
  {
    name: 'Edge 加载项',
    url: 'https://microsoftedge.microsoft.com/addons/Microsoft-Edge-Extensions-Home',
  },
  { name: 'YouTube', url: 'https://www.youtube.com' },
  { name: '维基', url: 'https://zh.wikipedia.org' },
];

const q = ref('');
const qInput = ref<HTMLInputElement | null>(null);
const mascotRef = ref<InstanceType<typeof MascotEgg> | null>(null);
const title = ref('今天想去哪儿逛逛？');
const placeholder = ref('搜点什么，或者输个网址');
const mascotId = ref('egg-d');
let engines: Record<string, string> = { baidu: 'https://www.baidu.com/s?wd=%s' };
let engine = 'baidu';
let leaving = false;

function looksLikeUrl(s: string): boolean {
  if (/^(pidan|https?):/i.test(s)) return true;
  if (/\s/.test(s)) return false;
  return (
    /^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(s) || /^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(s)
  );
}

function resolve(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  if (looksLikeUrl(s)) return /^[a-z]+:\/\//i.test(s) ? s : 'http://' + s;
  const tpl = engines[engine] || engines.baidu;
  return tpl.replace('%s', encodeURIComponent(s));
}

// 离场动画：蛋仔跳走再换页
function leave(url: string): void {
  if (leaving) return;
  leaving = true;
  mascotRef.value?.leave();
  setTimeout(() => {
    location.href = url;
  }, 300);
}

function go(): void {
  const url = resolve(q.value);
  if (url) leave(url);
}

onMounted(async () => {
  try {
    const [theme, settings] = await Promise.all([
      apiGet<Theme>('theme'),
      apiGet<Settings>('settings'),
    ]);
    engines = (theme.search && theme.search.engines) || engines;
    engine = settings.searchEngine || (theme.search && theme.search.engine) || 'baidu';
    if (theme.copy) {
      if (theme.copy.newtabTitle) title.value = theme.copy.newtabTitle;
      if (theme.copy.searchPlaceholder) placeholder.value = theme.copy.searchPlaceholder;
    }
    mascotId.value = (theme.home && theme.home.mascot) || 'egg-d';
  } catch {
    /* 主题拿不到就用默认值 */
  }
  await nextTick();
  qInput.value?.focus();
});
</script>

<template>
  <div class="nt">
    <MascotEgg ref="mascotRef" :mascot-id="mascotId" />
    <h1>{{ title }}</h1>

    <div class="searchbox">
      <img src="/icon/plain/search" alt="" />
      <input
        ref="qInput"
        v-model="q"
        :placeholder="placeholder"
        autocomplete="off"
        spellcheck="false"
        @keydown.enter="go"
        @keydown.esc="qInput?.blur()"
      />
    </div>

    <div class="grid">
      <div v-for="item in SHORTCUTS" :key="item.name" class="tile" @click="leave(item.url)">
        <div
          class="ico"
          :style="{
            background: `linear-gradient(160deg, ${palette(item.name)} 0%, rgba(255,255,255,.35) 160%)`,
          }"
        >
          {{ letterOf(item.name) }}
        </div>
        <div class="lbl">{{ item.name }}</div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
:global(body.newtab) {
  display: grid;
  min-height: 100vh;
  place-items: center;
  background:
    radial-gradient(
      680px 320px at 50% -10%,
      rgba(255, 225, 104, 0.55) 0%,
      rgba(255, 253, 245, 0) 70%
    ),
    radial-gradient(
      520px 300px at 88% 108%,
      rgba(255, 182, 193, 0.35) 0%,
      rgba(255, 253, 245, 0) 70%
    ),
    var(--cream);
}

.nt {
  width: min(720px, 88vw);
  padding-bottom: 6vh;
  text-align: center;

  h1 {
    margin: 0 0 20px;
    font-size: 19px;
    font-weight: 600;
    letter-spacing: 0.5px;
  }
}

.searchbox {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 44px;
  padding: 0 18px;
  border: 1px solid var(--line);
  border-radius: var(--pill);
  background: var(--surface);
  box-shadow: 0 6px 20px rgba(74, 63, 53, 0.07);
  transition:
    box-shadow 160ms ease,
    border-color 160ms ease,
    transform 160ms var(--spring);

  &:focus-within {
    border-color: var(--primary-deep);
    box-shadow: 0 8px 26px rgba(245, 197, 24, 0.26);
    transform: translateY(-1px);
  }

  img {
    width: 16px;
    height: 16px;
    opacity: 0.45;
  }

  input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: none;
    background: transparent;
    color: var(--text);
    font-family: inherit;
    font-size: 14px;
  }
}

.grid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 12px;
  margin-top: 30px;
}

.tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 12px 4px;
  border-radius: var(--r-card);
  cursor: pointer;
  transition:
    background 140ms ease,
    transform 160ms var(--spring);

  &:hover {
    background: rgba(255, 255, 255, 0.75);
    transform: translateY(-2px);
  }

  .ico {
    display: grid;
    width: 42px;
    height: 42px;
    place-items: center;
    border-radius: 15px;
    color: #fff;
    font-size: 17px;
    font-weight: 700;
    box-shadow: 0 6px 14px rgba(74, 63, 53, 0.14);
  }

  .lbl {
    max-width: 84px;
    overflow: hidden;
    color: var(--text);
    font-size: 11.5px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

@media (max-width: 640px) {
  .grid {
    grid-template-columns: repeat(3, 1fr);
  }
}
</style>

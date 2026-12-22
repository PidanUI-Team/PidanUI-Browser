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
  <div class="nt mx-auto text-center">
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

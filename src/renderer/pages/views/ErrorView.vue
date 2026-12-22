<script setup lang="ts">
import { onMounted, ref } from 'vue';
import MascotEgg from '@/components/MascotEgg.vue';
import { apiGet } from '@/composables/useApi';
import type { Theme } from '@shared/types';

const params = new URLSearchParams(location.search);
const target = params.get('url') || '';
const code = params.get('code') || '';
const desc = params.get('desc') || '';

const title = ref('这个页面蛋仔滚丢了');
const descText = ref('检查一下网址，或者换个地方逛逛');
const retryText = ref('再滚一次');
const homeText = ref('回蛋仔窝');
const mascotId = ref('egg-d');

const codeText = code ? '错误码 ' + code + (desc ? ' · ' + desc : '') : desc;

function retry(): void {
  if (target) location.href = target;
  else location.reload();
}

onMounted(async () => {
  try {
    const theme = await apiGet<Theme>('theme');
    if (theme.copy) {
      if (theme.copy.errorTitle) title.value = theme.copy.errorTitle;
      if (theme.copy.errorDesc) descText.value = theme.copy.errorDesc;
      if (theme.copy.errorRetry) retryText.value = theme.copy.errorRetry;
      if (theme.copy.errorHome) homeText.value = theme.copy.errorHome;
    }
    // 和主页用同一只蛋仔（设置 → 主题与外观 → 主页蛋仔）
    mascotId.value = (theme.home && theme.home.mascot) || 'egg-d';
  } catch {
    /* 用默认文案 */
  }
});
</script>

<template>
  <div class="err">
    <MascotEgg class="err-mascot" :mascot-id="mascotId" />
    <h1>{{ title }}</h1>
    <p>{{ descText }}</p>
    <p>{{ target }}</p>
    <p>{{ codeText }}</p>
    <div class="actions">
      <button class="btn primary" @click="retry">{{ retryText }}</button>
      <button class="btn" @click="location.href = 'pidan://newtab'">{{ homeText }}</button>
    </div>
  </div>
</template>

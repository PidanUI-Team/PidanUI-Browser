<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import MascotEgg from '@/components/MascotEgg.vue';
import { apiGet } from '@/composables/useApi';
import { onThemeChange } from '@/composables/useThemeVars';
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

function applyTheme(theme: Theme): void {
  if (theme.copy) {
    if (theme.copy.errorTitle) title.value = theme.copy.errorTitle;
    if (theme.copy.errorDesc) descText.value = theme.copy.errorDesc;
    if (theme.copy.errorRetry) retryText.value = theme.copy.errorRetry;
    if (theme.copy.errorHome) homeText.value = theme.copy.errorHome;
  }
  // 和主页用同一只蛋仔（设置 → 主题与外观 → 主页蛋仔）
  mascotId.value = (theme.home && theme.home.mascot) || 'egg-d';
}

const stopTheme = onThemeChange((theme) => applyTheme(theme));
onUnmounted(stopTheme);

onMounted(async () => {
  try {
    applyTheme(await apiGet<Theme>('theme'));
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

<style lang="scss" scoped>
@use '../../styles/page' as page;

@include page.shared;

:global(body.error-page) {
  display: grid;
  min-height: 100vh;
  place-items: center;
  background:
    radial-gradient(600px 320px at 50% 0%, var(--glow-pink) 0%, transparent 70%), var(--cream);
}

.err {
  width: min(520px, 86vw);
  text-align: center;

  h1 {
    margin: 0 0 10px;
    font-size: 21px;
  }

  p {
    margin: 0 0 6px;
    color: var(--text-dim);
    font-size: 12.5px;
    word-break: break-all;
  }

  .actions {
    justify-content: center;
    margin-top: 22px;

    .btn {
      height: 36px;
      padding: 0 20px;
      border: 1px solid color-mix(in srgb, var(--primary-deep) 55%, transparent);
      border-radius: 999px;
      background: var(--surface);
      color: var(--text);
      font-family: inherit;
      font-size: 13.5px;
      font-weight: 600;
      box-shadow: 0 3px 10px color-mix(in srgb, var(--shadow) 14%, transparent);

      &:hover {
        border-color: var(--primary-deep);
        background: var(--surface-alt);
      }

      &.primary {
        border-color: #e8b423;
        background: linear-gradient(180deg, #ffd95c 0%, #f5c518 100%);
        color: var(--on-primary);
      }
    }
  }
}

.err-mascot {
  width: 132px;
  height: 132px;
  margin: 0 auto 8px;
}
</style>

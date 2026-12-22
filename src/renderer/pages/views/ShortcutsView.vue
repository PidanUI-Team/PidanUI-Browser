<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { apiGet } from '@/composables/useApi';
import type { ShortcutGroup } from '@shared/types';

const items = ref<ShortcutGroup[]>([]);

function kbdGroups(keys: string): string[][] {
  // 一个格子里可能写了两个备选键位，用 / 隔开，分别渲染
  return String(keys || '')
    .split(/\s+\/\s+/)
    .map((alt) => alt.split('+').map((k) => k.trim()));
}

onMounted(async () => {
  const res = await apiGet<{ items: ShortcutGroup[] }>('shortcuts');
  items.value = res.items || [];
});
</script>

<template>
  <div class="wrap">
    <div class="crumb"><a href="pidan://settings/">← 设置</a><span>快捷键</span></div>

    <div class="head">
      <div>
        <h1>快捷键</h1>
        <p class="hint">目前是固定的，改键位要改 src/main/shortcuts.ts</p>
      </div>
    </div>

    <div v-if="!items.length" class="card"><div class="empty">没有读到快捷键表</div></div>
    <div v-for="group in items" :key="group.group" class="section">
      <h2>{{ group.group }}</h2>
      <div class="card">
        <div v-for="it in group.items" :key="it[0] + it[1]" class="row">
          <span class="grow">{{ it[1] }}</span>
          <span class="flex flex-wrap items-center gap-1">
            <template v-for="(alt, ai) in kbdGroups(it[0])" :key="ai">
              <span v-if="ai > 0" style="opacity: 0.4">/</span>
              <template v-for="(k, ki) in alt" :key="ki">
                <span v-if="ki > 0" style="opacity: 0.4">+</span>
                <span class="kbd">{{ k }}</span>
              </template>
            </template>
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

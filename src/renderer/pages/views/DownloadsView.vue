<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { UiIcon } from '@/icons';
import { apiGet, apiPost } from '@/composables/useApi';
import { fmtSize } from '@/composables/format';
import type { DownloadRecord } from '@shared/types';

const items = ref<DownloadRecord[]>([]);
let timer: ReturnType<typeof setInterval> | null = null;

const hint = computed(() => '共 ' + items.value.length + ' 项');

function label(state: string): string {
  if (state === 'completed') return '已完成';
  if (state === 'cancelled') return '已取消';
  if (state === 'interrupted') return '已中断';
  return '下载中';
}

function pct(d: DownloadRecord): number {
  return d.total ? Math.min(100, Math.round((d.received / d.total) * 100)) : 0;
}

async function load(): Promise<void> {
  items.value = (await apiGet<DownloadRecord[]>('downloads')) || [];
}

async function open(id: string): Promise<void> {
  await apiPost('downloads/open', { id });
}

async function show(id: string): Promise<void> {
  await apiPost('downloads/show', { id });
}

async function del(id: string): Promise<void> {
  await apiPost('downloads/remove', { id });
  await load();
}

async function clearFinished(): Promise<void> {
  await apiPost('downloads/clear', {});
  await load();
}

onMounted(() => {
  load();
  timer = setInterval(load, 1000);
});
onUnmounted(() => {
  if (timer) clearInterval(timer);
});
</script>

<template>
  <div class="wrap">
    <div class="head">
      <div>
        <h1>下载内容</h1>
        <p class="hint">{{ hint }}</p>
      </div>
      <button class="btn" @click="clearFinished">清掉已完成</button>
    </div>

    <div v-if="!items.length" class="card"><div class="empty">还没有下载过东西</div></div>
    <div v-else class="card">
      <div v-for="d in items" :key="d.id" class="item">
        <div class="ico"><UiIcon plate icon="lucide:download" :width="14" :height="14" /></div>
        <div class="grow">
          <div class="name">{{ d.filename }}</div>
          <div class="meta">
            {{ label(d.state) }} · {{ fmtSize(d.received)
            }}{{ d.total ? ' / ' + fmtSize(d.total) : ''
            }}{{ d.savePath ? ' · ' + d.savePath : '' }}
          </div>
          <div v-if="d.state === 'progressing'" class="bar">
            <i :style="{ width: pct(d) + '%' }"></i>
          </div>
        </div>
        <template v-if="d.state === 'completed'">
          <button class="btn sm" @click="open(d.id)">打开</button>
          <button class="btn ghost sm" @click="show(d.id)">定位</button>
        </template>
        <button class="btn ghost sm" @click="del(d.id)">移除</button>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../../styles/page' as page;

@include page.shared;
</style>

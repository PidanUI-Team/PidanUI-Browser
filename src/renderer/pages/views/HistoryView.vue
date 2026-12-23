<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { UiIcon } from '@/icons';
import { apiGet, apiPost } from '@/composables/useApi';
import { fmtDay, fmtTime } from '@/composables/format';
import type { HistoryItem } from '@shared/types';

const items = ref<HistoryItem[]>([]);
const total = ref(0);
const kw = ref('');
let timer: ReturnType<typeof setTimeout> | null = null;

const hint = computed(
  () =>
    '共 ' +
    total.value +
    ' 条' +
    (items.value.length !== total.value ? '（显示 ' + items.value.length + ' 条）' : ''),
);

interface DayGroup {
  day: string;
  items: HistoryItem[];
}

const groups = computed<DayGroup[]>(() => {
  const out: DayGroup[] = [];
  for (const it of items.value) {
    const d = fmtDay(it.time);
    const last = out[out.length - 1];
    if (last && last.day === d) last.items.push(it);
    else out.push({ day: d, items: [it] });
  }
  return out;
});

async function load(): Promise<void> {
  const q = kw.value.trim();
  const data = await apiGet<{ items: HistoryItem[]; total: number }>(
    'history?limit=300' + (q ? '&q=' + encodeURIComponent(q) : ''),
  );
  items.value = data.items || [];
  total.value = data.total || 0;
}

function onInput(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(load, 180);
}

async function clearAll(): Promise<void> {
  await apiPost('history/clear', {});
  await load();
}

onMounted(load);
</script>

<template>
  <div class="wrap">
    <div class="head">
      <div>
        <h1>历史记录</h1>
        <p class="hint">{{ hint }}</p>
      </div>
      <button class="btn" @click="clearAll">清空</button>
    </div>

    <div class="toolbar-line">
      <input
        v-model="kw"
        class="field"
        placeholder="搜历史记录"
        autocomplete="off"
        @input="onInput"
      />
    </div>

    <div v-if="!items.length" class="card"><div class="empty">还没逛过什么地方</div></div>
    <template v-for="g in groups" :key="g.day">
      <div class="day">{{ g.day }}</div>
      <div class="card">
        <div v-for="it in g.items" :key="it.id" class="item" @click="location.href = it.url">
          <div class="ico">
            <UiIcon plate icon="lucide:history" :width="14" :height="14" />
          </div>
          <div class="grow">
            <div class="name">{{ it.title || it.url }}</div>
            <div class="meta">{{ it.url }}</div>
          </div>
          <div class="time">{{ fmtTime(it.time) }}</div>
        </div>
      </div>
    </template>
  </div>
</template>

<style lang="scss" scoped>
@use '../../styles/page' as page;

@include page.shared;
</style>

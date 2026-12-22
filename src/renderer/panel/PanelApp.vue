<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import type { MenuItem } from '@shared/types';

const boxRef = ref<HTMLElement | null>(null);
const items = ref<MenuItem[]>([]);
const index = ref(-1);

interface Row {
  i: number;
  item: MenuItem;
}

const rows = computed<Row[]>(() =>
  items.value.map((item, i) => ({ i, item })).filter((r) => r.item.type !== 'separator'),
);

function pick(i: number): void {
  if (i < 0 || i >= items.value.length) return;
  const it = items.value[i];
  if (!it || it.type === 'separator' || it.enabled === false) return;
  window.pidanPanel?.pick(i);
}

function highlightFirst(): void {
  const first = rows.value.find((r) => r.item.enabled !== false);
  index.value = first ? first.i : -1;
}

function move(dir: number): void {
  const usable = rows.value.filter((r) => r.item.enabled !== false);
  if (!usable.length) return;
  const at = usable.findIndex((r) => r.i === index.value);
  const next = usable[(at + dir + usable.length) % usable.length];
  index.value = next.i;
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault();
    window.pidanPanel?.close();
    return;
  }
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    move(1);
    return;
  }
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    move(-1);
    return;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    pick(index.value);
  }
}

function onBlur(): void {
  // 主进程也会在 blur 时关掉，这里兜底
  window.pidanPanel?.close();
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown);
  window.addEventListener('blur', onBlur);
  window.pidanPanel?.onItems(async (payload) => {
    items.value = (payload && payload.items) || [];
    index.value = -1;
    await nextTick();
    highlightFirst();
    const h = Math.ceil(boxRef.value?.scrollHeight || 0);
    if (h > 0) window.pidanPanel?.resize(h);
  });
});

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
  window.removeEventListener('blur', onBlur);
});
</script>

<template>
  <div ref="boxRef" class="panel">
    <template v-for="(it, i) in items" :key="i">
      <div v-if="it.type === 'separator'" class="msep"></div>
      <div
        v-else
        class="mrow"
        :class="{ on: i === index, disabled: it.enabled === false, danger: it.danger }"
        @mouseenter="index = i"
        @click="pick(i)"
      >
        <div class="mslot">
          <img v-if="it.icon" :src="it.icon" alt="" />
          <span v-else-if="it.checked" class="mcheck">✓</span>
        </div>
        <div class="mlabel">{{ it.label || '' }}</div>
        <div v-if="it.accel" class="maccel">{{ it.accel }}</div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { UiIcon } from '@/icons';
import { setIconStyle } from '@/icons/plates';
import { applyThemeVars } from '@/composables/useThemeVars';
import type { MenuItem } from '@shared/types';

// 主进程菜单项仍用 /icon/<用途> 传图标名，这里映射到 Lucide 线性图标。
const MENU_ICONS: Record<string, string> = {
  '/icon/reload': 'lucide:rotate-cw',
  '/icon/copy': 'lucide:copy',
  '/icon/close': 'lucide:x',
  '/icon/external': 'lucide:external-link',
  '/icon/download': 'lucide:download',
  '/icon/globe': 'lucide:globe',
  '/icon/search': 'lucide:search',
  '/icon/print': 'lucide:printer',
  '/icon/terminal': 'lucide:terminal',
  '/icon/newtab': 'lucide:plus',
  '/icon/private': 'lucide:eye-off',
  '/icon/history': 'lucide:history',
  '/icon/star': 'lucide:star',
  '/icon/extension': 'lucide:puzzle',
  '/icon/lock': 'lucide:lock',
  '/icon/clean': 'lucide:sparkles',
  '/icon/settings': 'lucide:settings',
  '/icon/palette': 'lucide:palette',
  '/icon/keyboard': 'lucide:keyboard',
};

function menuIcon(src?: string | null): string | undefined {
  return src ? MENU_ICONS[src] : undefined;
}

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
    setIconStyle(payload && payload.iconStyle);
    // 面板窗口常驻，主题可能在两次打开之间改过，每次弹出时重新取一遍
    void applyThemeVars();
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
          <UiIcon
            v-if="menuIcon(it.icon)"
            plate
            :icon="menuIcon(it.icon) || ''"
            :width="15"
            :height="15"
          />
          <img v-else-if="it.icon" :src="it.icon" alt="" />
          <span v-else-if="it.checked" class="mcheck">
            <UiIcon icon="lucide:check" :width="14" :height="14" />
          </span>
        </div>
        <div class="mlabel">{{ it.label || '' }}</div>
        <div v-if="it.accel" class="maccel">{{ it.accel }}</div>
      </div>
    </template>
  </div>
</template>

<style lang="scss" scoped>
:global(html),
:global(body) {
  height: 100%;
  margin: 0;
  overflow: hidden;
  background: transparent;
  user-select: none;
  -webkit-user-select: none;
}

:global(#app) {
  height: 100%;
}

.panel {
  position: absolute;
  inset: 8px;
  padding: 6px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 16px;
  overflow: hidden;
}

.mrow {
  height: 30px;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 0 10px;
  border-radius: 9px;
  cursor: default;
  white-space: nowrap;
}

.mrow:hover,
.mrow.on {
  background: var(--surface-alt);
}

.mrow.disabled {
  opacity: 0.36;
  pointer-events: none;
}

.mrow.danger {
  color: var(--bad-text);
}

.mrow.danger:hover {
  background: var(--bad-bg);
}

.mslot {
  width: 16px;
  height: 16px;
  flex: 0 0 16px;
  display: grid;
  place-items: center;
  opacity: 0.72;
}

.mslot img,
.mslot svg {
  width: 15px;
  height: 15px;
  object-fit: contain;
}

.mlabel {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
}

.maccel {
  font-size: 11px;
  color: var(--text-dim);
  letter-spacing: 0.2px;
}

.mcheck {
  font-size: 11px;
  color: var(--primary-deep);
}

.msep {
  height: 1px;
  margin: 5px 10px;
  background: var(--line);
}
</style>

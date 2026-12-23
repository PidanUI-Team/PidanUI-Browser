<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { UiIcon } from '@/icons';
import { apiGet, apiPost } from '@/composables/useApi';
import type { Bookmark } from '@shared/types';

const items = ref<Bookmark[]>([]);

async function load(): Promise<void> {
  items.value = (await apiGet<Bookmark[]>('bookmarks')) || [];
}

async function del(id: string): Promise<void> {
  await apiPost('bookmarks/remove', { id });
  await load();
}

function open(url: string): void {
  location.href = url;
}

const hint = computed(() => '共 ' + items.value.length + ' 个');

onMounted(load);
</script>

<template>
  <div class="wrap">
    <div class="head">
      <div>
        <h1>书签</h1>
        <p class="hint">{{ hint }}</p>
      </div>
      <button class="btn primary" @click="location.href = 'pidan://newtab'">打开新标签页</button>
    </div>

    <div v-if="!items.length" class="card">
      <div class="empty">书签还空着，按 Ctrl+D 收一个</div>
    </div>
    <div v-else class="card">
      <div v-for="b in items" :key="b.id" class="item" @click="open(b.url)">
        <div class="ico">
          <UiIcon plate icon="lucide:bookmark" :width="14" :height="14" />
        </div>
        <div class="grow">
          <div class="name">{{ b.title || b.url }}</div>
          <div class="meta">{{ b.url }}</div>
        </div>
        <button class="btn ghost sm" @click.stop="del(b.id)">删除</button>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../../styles/page' as page;

@include page.shared;
</style>

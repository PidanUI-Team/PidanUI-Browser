<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';

const api = window.pidan;
const q = new URLSearchParams(location.search);
const url = q.get('url') || '';
const title = q.get('title') || url;
const favicon = q.get('favicon') || '';
const folder = ref(q.get('folder') || '书签栏');
let initialFolders: string[] = [];
try {
  initialFolders = JSON.parse(q.get('folders') || '["书签栏"]') as string[];
} catch {
  initialFolders = ['书签栏'];
}
const folders = ref<string[]>(initialFolders);

const wrapRef = ref<HTMLElement | null>(null);
const nameEl = ref<HTMLInputElement | null>(null);
const newInput = ref<HTMLInputElement | null>(null);
const name = ref(title);
const folderOpen = ref(false);
const newFolderOpen = ref(false);
const newFolder = ref('');
const flying = ref(false);

const host = computed(() => {
  try {
    return new URL(url).hostname || '收个书签';
  } catch {
    return '收个书签';
  }
});

const folderText = computed(() => {
  const typed = newFolderOpen.value ? newFolder.value.trim() : '';
  return typed || folder.value;
});

function selectFolder(f: string): void {
  folder.value = f;
  folderOpen.value = false;
  newFolderOpen.value = false;
}

function openNewFolder(): void {
  folderOpen.value = false;
  newFolderOpen.value = true;
  newFolder.value = '';
  nextTick(() => newInput.value?.focus());
}

function onFolderBtn(e: MouseEvent): void {
  e.stopPropagation();
  folderOpen.value = !folderOpen.value;
}

function close(): void {
  api.action('dialog.close');
}

async function save(): Promise<void> {
  if (flying.value) return;
  flying.value = true;
  const target = folderText.value;
  await api.action('bookmark.save', {
    url,
    title: name.value.trim() || title,
    favicon,
    folder: target,
  });
  wrapRef.value?.classList.add('fly');
  setTimeout(close, 230);
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    if (folderOpen.value) folderOpen.value = false;
    else close();
  }
  if (e.key === 'Enter') save();
}

function onDocClick(): void {
  folderOpen.value = false;
}

onMounted(() => {
  document.addEventListener('keydown', onKeydown);
  document.addEventListener('click', onDocClick);
  nameEl.value?.focus();
  nameEl.value?.select();
});
onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown);
  document.removeEventListener('click', onDocClick);
});
</script>

<template>
  <div ref="wrapRef" class="wrap">
    <div class="head">
      <img v-if="favicon" :src="favicon" alt="" />
      <span>{{ host }}</span>
    </div>
    <div class="row"><span>名称</span><input ref="nameEl" v-model="name" spellcheck="false" /></div>
    <div class="row">
      <span>文件夹</span>
      <div class="folder">
        <button class="folder-btn" :aria-expanded="folderOpen" type="button" @click="onFolderBtn">
          <span>{{ folderText }}</span><span class="chev">▼</span>
        </button>
        <div v-if="folderOpen" class="folder-list" @click.stop>
          <div
            v-for="f in folders"
            :key="f"
            class="folder-item"
            :class="{ on: f === folder }"
            @click="selectFolder(f)"
          >
            {{ f }}
          </div>
          <div class="folder-item new" @click="openNewFolder">＋ 新建文件夹</div>
        </div>
      </div>
    </div>
    <div v-if="newFolderOpen" class="row newfolder">
      <span></span
      ><input ref="newInput" v-model="newFolder" placeholder="新文件夹的名字" spellcheck="false" />
    </div>
    <div class="actions">
      <button type="button" @click="close">取消</button>
      <button type="button" class="primary" @click="save">完成</button>
    </div>
  </div>
</template>

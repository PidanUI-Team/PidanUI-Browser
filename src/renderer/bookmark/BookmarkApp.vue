<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui';
import { UiIcon } from '@/icons';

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

onMounted(() => {
  document.addEventListener('keydown', onKeydown);
  nameEl.value?.focus();
  nameEl.value?.select();
});
onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown);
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
        <PopoverRoot v-model:open="folderOpen">
          <PopoverTrigger class="folder-btn" type="button">
            <span>{{ folderText }}</span>
            <UiIcon class="chev" icon="lucide:chevron-down" :width="14" :height="14" />
          </PopoverTrigger>
          <PopoverPortal>
            <PopoverContent class="rk-layer folder-pop" align="start" :side-offset="4" @click.stop>
              <button
                v-for="f in folders"
                :key="f"
                type="button"
                class="folder-item"
                :class="{ on: f === folder }"
                @click="selectFolder(f)"
              >
                <UiIcon icon="lucide:folder" :width="14" :height="14" />
                {{ f }}
              </button>
              <button type="button" class="folder-item new" @click="openNewFolder">
                <UiIcon icon="lucide:folder-plus" :width="14" :height="14" />
                新建文件夹
              </button>
            </PopoverContent>
          </PopoverPortal>
        </PopoverRoot>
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

/* 外层留 8px 透明边，圆角在卡片上裁，边缘没有硬色差 */
.wrap {
  position: absolute;
  inset: 8px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 14px 18px 12px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  transform-origin: 82% 8%;
  animation: pop 190ms cubic-bezier(0.22, 1.35, 0.4, 1) both;
}

@keyframes pop {
  0% {
    opacity: 0;
    transform: translateY(-10px) scale(0.86);
  }
  60% {
    opacity: 1;
    transform: translateY(1px) scale(1.02);
  }
  100% {
    transform: none;
  }
}

/* 点「完成」后卡片朝右上角的收藏星缩着飞走 */
.wrap.fly {
  animation: fly 260ms cubic-bezier(0.5, 0, 0.9, 0.55) both;
}

@keyframes fly {
  0% {
    transform: none;
    opacity: 1;
  }
  100% {
    transform: translate(150px, -96px) scale(0.14) rotate(8deg);
    opacity: 0;
  }
}

.head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
  font-weight: 700;
}

.head img {
  width: 18px;
  height: 18px;
  border-radius: 5px;
}

.row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--text-dim);
}

.row > span {
  flex: 0 0 42px;
  white-space: nowrap;
}

.row input,
.folder-btn {
  flex: 1;
  height: 32px;
  padding: 0 10px;
  font-size: 13px;
  font-family: inherit;
  color: var(--text);
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  outline: none;
  text-align: left;
}

.row input:focus,
.folder-btn[aria-expanded='true'] {
  border-color: var(--primary-deep);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary-deep) 18%, transparent);
}

/* 文件夹下拉 */
.folder {
  position: relative;
  flex: 1;
}

.folder-btn {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  transition:
    border-color 120ms ease,
    box-shadow 120ms ease;
}

.folder-btn .chev {
  margin-left: auto;
  color: var(--text-dim);
  transition: transform 160ms cubic-bezier(0.34, 1.56, 0.64, 1);
}

.folder-btn[aria-expanded='true'] .chev {
  transform: rotate(180deg);
}

.folder-pop {
  width: var(--reka-popover-trigger-width);
  max-height: 148px;
  overflow: auto;
  padding: 5px;
  border-radius: 12px;
}

@keyframes drop {
  0% {
    opacity: 0;
    transform: translateY(-6px) scale(0.94);
  }
  100% {
    opacity: 1;
    transform: none;
  }
}

.folder-item {
  width: 100%;
  height: 28px;
  padding: 0 9px;
  display: flex;
  align-items: center;
  gap: 6px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: 12.5px;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.folder-item:hover {
  background: var(--surface-alt);
}

.folder-item.on {
  background: var(--primary);
  color: var(--on-primary);
  font-weight: 600;
}

.folder-item.new {
  color: var(--primary-deep);
  border-top: 1px dashed var(--line);
  margin-top: 3px;
  padding-top: 3px;
  height: 30px;
}

.newfolder {
  display: flex;
  gap: 8px;
  animation: drop 150ms cubic-bezier(0.22, 1.4, 0.4, 1) both;
}

.actions {
  margin-top: auto;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.actions button {
  height: 32px;
  padding: 0 16px;
  font-size: 13px;
  font-weight: 600;
  font-family: inherit;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
  transition: background 120ms ease;
}

.actions button:hover {
  background: var(--surface-alt);
}

.actions button.primary {
  background: var(--primary);
  border-color: var(--primary-deep);
  color: var(--on-primary);
}

.actions button.primary:hover {
  background: var(--primary);
}
</style>

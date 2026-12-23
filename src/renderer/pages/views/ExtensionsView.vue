<script setup lang="ts">
import { onMounted, onUnmounted, reactive, ref } from 'vue';
import { UiIcon } from '@/icons';
import { apiGet, apiPost } from '@/composables/useApi';
import type { ExtensionInfo } from '@shared/types';

const items = ref<ExtensionInfo[]>([]);
const dir = ref('-');
const storeInput = ref('');
const statusText = ref('');
const statusKind = ref('');
const dropOver = ref(false);
const stores = reactive({
  chrome: 'https://chromewebstore.google.com/',
  edge: 'https://microsoftedge.microsoft.com/addons/Microsoft-Extensions-Home',
});

function say(text: string, kind = ''): void {
  statusText.value = text || '';
  statusKind.value = kind;
}

async function load(): Promise<void> {
  const data = await apiGet<{ items: ExtensionInfo[]; dir: string }>('extensions');
  items.value = data.items || [];
  dir.value = data.dir || '-';
}

async function report(res: any, who: string): Promise<void> {
  if (res && res.ok) {
    say(
      '装好了：' +
        (res.name || '') +
        ' v' +
        (res.version || '') +
        (res.from ? '（来自 ' + res.from + '）' : ''),
      'ok',
    );
    await load();
  } else if (res && res.canceled) {
    say('');
  } else {
    say('没装上：' + ((res && res.error) || who || '未知原因'), 'err');
  }
}

async function uninstall(id: string): Promise<void> {
  await apiPost('extensions/remove', { id });
  await load();
}

async function installFile(): Promise<void> {
  const res = await apiPost('extensions/installFile', {});
  await report(res, '安装失败');
}

async function installId(): Promise<void> {
  const input = storeInput.value.trim();
  if (!input) {
    say('先贴个链接或者 ID', 'err');
    return;
  }
  say('正在从商店拉取…');
  const res = await apiPost('extensions/installId', { input });
  await report(res, '拉取失败');
}

function openStore(which: 'chrome' | 'edge'): void {
  location.href = stores[which] || stores.chrome;
}

function openDir(): void {
  apiPost('window/openFolder', { path: dir.value });
}

const okExt = /\.(crx|zip)$/i;

function stop(e: Event): void {
  e.preventDefault();
  e.stopPropagation();
}

function onDragEnter(e: Event): void {
  stop(e);
  dropOver.value = true;
}

function onDragLeave(e: Event): void {
  stop(e);
  dropOver.value = false;
}

function onDrop(e: DragEvent): void {
  stop(e);
  dropOver.value = false;
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (!f) return;
  if (!okExt.test(f.name)) {
    say('只认 .crx 和 .zip，这个是 ' + f.name, 'err');
    return;
  }
  say('正在解析 ' + f.name + ' …');
  const reader = new FileReader();
  reader.onload = async () => {
    const res = await apiPost('extensions/installData', {
      name: f.name,
      data: String(reader.result),
    });
    await report(res, '安装失败');
  };
  reader.onerror = () => say('读文件失败', 'err');
  reader.readAsDataURL(f);
}

onMounted(async () => {
  document.addEventListener('dragenter', onDragEnter);
  document.addEventListener('dragover', onDragEnter);
  document.addEventListener('dragleave', onDragLeave);
  document.addEventListener('drop', onDrop);
  try {
    const s = await apiGet<{ chrome?: string; edge?: string }>('extensions/stores');
    if (s && s.chrome) stores.chrome = s.chrome;
    if (s && s.edge) stores.edge = s.edge;
  } catch {
    /* 用默认商店地址 */
  }
  await load();
});

onUnmounted(() => {
  document.removeEventListener('dragenter', onDragEnter);
  document.removeEventListener('dragover', onDragEnter);
  document.removeEventListener('dragleave', onDragLeave);
  document.removeEventListener('drop', onDrop);
});
</script>

<template>
  <div class="wrap">
    <div class="head">
      <div>
        <h1>扩展程序</h1>
        <p class="hint">支持 crx / zip / 已解压目录，也能按商店链接直接装</p>
      </div>
      <button class="btn primary" @click="installFile">选择安装包</button>
    </div>

    <div v-if="!items.length" class="card"><div class="empty">还没有装扩展</div></div>
    <div v-else class="card">
      <div v-for="e in items" :key="e.id" class="item">
        <div class="ico"><UiIcon plate icon="lucide:puzzle" :width="14" :height="14" /></div>
        <div class="grow">
          <div class="name">{{ e.name }}</div>
          <div class="meta">v{{ e.version }} · {{ e.id }}</div>
        </div>
        <button class="btn ghost sm" @click="uninstall(e.id)">卸载</button>
      </div>
    </div>

    <div class="section store-section">
      <h2>扩展商店</h2>
      <div class="card">
        <div class="store-row">
          <div class="store-btn" @click="openStore('chrome')">
            <span class="dot"></span>Chrome 应用商店
          </div>
          <div class="store-btn edge" @click="openStore('edge')">
            <span class="dot"></span>Edge 加载项
          </div>
        </div>
        <div class="idrow">
          <input
            v-model="storeInput"
            placeholder="粘贴商店详情页链接或 32 位扩展 ID"
            spellcheck="false"
            @keydown.enter="installId"
          />
          <button class="btn" @click="installId">安装</button>
        </div>
        <div class="drop" :class="{ over: dropOver }">把 .crx / .zip 拖到这里安装</div>
        <div class="status" :class="statusKind">
          <UiIcon
            v-if="statusText"
            :icon="
              statusKind === 'ok'
                ? 'lucide:circle-check'
                : statusKind === 'err'
                  ? 'lucide:circle-alert'
                  : 'lucide:loader-circle'
            "
            :width="14"
            :height="14"
            :class="{ spin: !statusKind }"
          />
          <span v-if="statusText">{{ statusText }}</span>
        </div>
      </div>
    </div>

    <div class="section directory-section">
      <h2>扩展目录</h2>
      <div class="card">
        <div class="row">
          <div class="grow">
            <div class="name">{{ dir }}</div>
            <div class="meta">解压好的扩展文件夹放进这里，重启后自动加载</div>
          </div>
          <button class="btn" @click="openDir">打开</button>
        </div>
      </div>
    </div>

    <p class="hint footer-hint">
      商店自带的「添加至 Chrome / 获取」按钮依赖 Chromium
      的安装通道，套壳浏览器里点不动，所以用上面的 ID / 拖包方式装。MV2 扩展基本可用，MV3 部分可用。
    </p>
  </div>
</template>

<style lang="scss" scoped>
@use '../../styles/page' as page;

@include page.shared;

.store-row {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.store-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-radius: 14px;
  cursor: pointer;
  background: var(--surface);
  border: 1px solid var(--line);
  box-shadow: 0 2px 8px color-mix(in srgb, var(--shadow) 8%, transparent);
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
  transition:
    background 0.16s ease,
    border-color 0.16s ease;
  user-select: none;
}
.store-btn:hover {
  border-color: var(--primary);
  background: var(--surface-alt);
}
.store-btn .dot {
  width: 20px;
  height: 20px;
  border-radius: 7px;
  background: var(--primary);
}
.store-btn.edge .dot {
  background: linear-gradient(135deg, #0aa1e0, #0f7bd4);
}
.idrow {
  display: flex;
  gap: 8px;
  margin-top: 10px;
  padding: 0 16px 16px;
}
.idrow input {
  flex: 1 1 auto;
  min-width: 0;
  height: 38px;
  padding: 0 12px;
  border-radius: 11px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-size: 13px;
  outline: none;
}
.idrow input:focus {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary-deep) 22%, transparent);
}
.drop {
  margin: 0 16px 10px;
  border: 2px dashed var(--line);
  border-radius: 14px;
  padding: 18px;
  text-align: center;
  color: var(--text-dim);
  font-size: 13px;
  transition:
    border-color 0.15s,
    background 0.15s,
    color 0.15s;
}
.drop.over {
  border-color: var(--primary);
  background: color-mix(in srgb, var(--primary-deep) 12%, transparent);
  color: var(--text);
}
.status {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 16px 14px;
  font-size: 13px;
  color: var(--text-dim);
  min-height: 18px;
  white-space: pre-wrap;

  .spin {
    animation: spin 900ms linear infinite;
  }
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .status .spin {
    animation: none;
  }
}
.status.err {
  color: var(--bad-text);
}
.status.ok {
  color: var(--ok-text);
}
.store-section {
  margin-top: 22px;
}
.directory-section {
  margin-top: 20px;
}
.footer-hint {
  margin-top: 14px;
}
</style>

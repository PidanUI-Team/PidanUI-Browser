<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { UiIcon } from '@/icons';
import { apiGet, apiPost } from '@/composables/useApi';
import { fmtDate, mb } from '@/composables/format';
import type { AboutInfo, UpdateCheckResult, UpdateProgress } from '@shared/types';
import { APP_NAME, APP_REPO_URL } from '@shared/constants';

const about = ref<AboutInfo | null>(null);
const latest = ref<UpdateCheckResult | null>(null);
const upName = ref('还没检查');
const upMeta = ref('从 GitHub Releases 取最新版本号');
const upBarVisible = ref(false);
const upFill = ref(0);
const checkText = ref('检查更新');
const checkAct = ref('');
const checking = ref(false);
let polling: ReturnType<typeof setInterval> | null = null;

const upIcon = computed(() => {
  if (checking.value) return 'lucide:loader-circle';
  if (upName.value.startsWith('检查失败') || upName.value.startsWith('下载失败')) {
    return 'lucide:circle-alert';
  }
  if (upName.value.startsWith('已经是最新版') || upName.value.startsWith('下载完成')) {
    return 'lucide:circle-check';
  }
  return 'lucide:info';
});

function stopPolling(): void {
  if (polling) clearInterval(polling);
  polling = null;
}

async function check(): Promise<void> {
  // 已经是「下载并安装」状态就直接走下载，不重复检查
  if (checkAct.value === 'install' && latest.value && latest.value.asset) {
    await startDownload();
    return;
  }
  checking.value = true;
  checkAct.value = '';
  upName.value = '正在检查…';
  upMeta.value = '';
  upBarVisible.value = false;
  try {
    const res = await apiPost<UpdateCheckResult>('update/check', {});
    if (res.ok) {
      latest.value = res;
      const same = res.latest === (res.current || about.value?.app);
      if (same) {
        upName.value = '已经是最新版 ' + res.latest;
        upMeta.value = res.publishedAt ? '发布于 ' + fmtDate(Date.parse(res.publishedAt)) : '';
        checkText.value = '检查更新';
      } else if (res.asset) {
        upName.value = '发现新版本 ' + res.latest;
        upMeta.value =
          (res.asset.name || '') +
          (res.asset.size ? ' · ' + mb(res.asset.size) : '') +
          ' · 走加速镜像';
        checkText.value = '下载并安装';
        checkAct.value = 'install';
      } else {
        upName.value = '发现新版本 ' + res.latest + '，但没找到安装包';
        upMeta.value = '可能是 Actions 只产出了 artifact，去仓库的 Release 页面看看';
      }
    } else if (res.reason === 'no-release') {
      upName.value = '还没有发布版本';
      upMeta.value = '去仓库的 Actions 里跑一次带 tag 的构建就会出 Release';
    } else {
      upName.value = '检查失败';
      upMeta.value =
        (res.reason === 'timeout' ? '请求超时' : res.reason) + '，可能是网络连不上 GitHub';
    }
  } catch (e) {
    upName.value = '检查失败';
    upMeta.value = (e as Error).message || '未知错误';
  } finally {
    checking.value = false;
  }
}

// 下载 → 轮询进度 → 装
async function startDownload(): Promise<void> {
  const asset = latest.value?.asset;
  if (!latest.value || !asset) return;
  checkAct.value = '';
  checking.value = true;
  upName.value = '正在下载 ' + latest.value.latest + '…';
  upMeta.value = '正在挑镜像';
  upBarVisible.value = true;
  upFill.value = 0;

  apiPost('update/download', { url: asset.url, version: latest.value.latest }).catch(() => {});

  let lastPct = -1;
  polling = setInterval(async () => {
    let p: UpdateProgress | null = null;
    try {
      p = await apiGet<UpdateProgress>('update/progress');
    } catch {
      return;
    }
    if (!p) return;
    if (p.status === 'downloading') {
      const total = p.total || asset.size || 0;
      const pct = total ? Math.min(100, Math.round((p.received / total) * 100)) : 0;
      if (pct !== lastPct) {
        lastPct = pct;
        upFill.value = pct;
      }
      upMeta.value =
        (p.mirror || '下载中') +
        ' · ' +
        mb(p.received) +
        (total ? ' / ' + mb(total) + ' · ' + pct + '%' : '');
    } else if (p.status === 'done') {
      stopPolling();
      upFill.value = 100;
      upName.value = '下载完成，正在安装…';
      upMeta.value = '程序会自己退出，安装完成后重新打开就行';
      await apiPost('update/install', { file: p.file }).catch(() => {});
    } else if (p.status === 'error') {
      stopPolling();
      checking.value = false;
      checkAct.value = 'install';
      checkText.value = '重试下载';
      upName.value = '下载失败';
      upMeta.value = p.error || '所有镜像都不通';
    }
  }, 600);
}

function openRepo(): void {
  apiPost('window/openExternal', {
    url: about.value?.repo || APP_REPO_URL,
  });
}

function openData(): void {
  if (about.value) apiPost('window/openFolder', { path: about.value.userData });
}

function goPrivacy(): void {
  location.href = 'pidan://privacy/';
}

onMounted(async () => {
  about.value = await apiGet<AboutInfo>('about');
});
onUnmounted(stopPolling);
</script>

<template>
  <div v-if="about" class="wrap">
    <div class="crumb"><a href="pidan://settings/">← 设置</a><span>关于</span></div>

    <div class="head">
      <div class="brand-head">
        <img class="brand-logo" src="/asset/logo/logo.webp" alt="" />
        <div>
          <h1>{{ APP_NAME }}</h1>
          <p class="hint">版本 {{ about.app }} · {{ about.platform }}</p>
        </div>
      </div>
      <button class="btn" :disabled="checking" @click="check">{{ checkText }}</button>
    </div>

    <div class="section">
      <h2>运行环境</h2>
      <div class="card">
        <div class="row">
          <span class="grow">应用版本</span><span class="tag">{{ about.app }}</span>
        </div>
        <div class="row">
          <span class="grow">Electron</span><span class="tag">{{ about.electron }}</span>
        </div>
        <div class="row">
          <span class="grow">Chromium</span><span class="tag">{{ about.chrome }}</span>
        </div>
        <div class="row">
          <span class="grow">Node</span><span class="tag">{{ about.node }}</span>
        </div>
        <div class="row">
          <span class="grow">平台</span><span class="tag">{{ about.platform }}</span>
        </div>
      </div>
    </div>

    <div class="section">
      <h2>更新</h2>
      <div class="card">
        <div class="row">
          <div class="grow">
            <div class="name up-name">
              <UiIcon :icon="upIcon" :width="14" :height="14" :class="{ spin: checking }" />
              {{ upName }}
            </div>
            <div class="meta">{{ upMeta }}</div>
            <div v-if="upBarVisible" class="bar up-bar">
              <i :style="{ width: upFill + '%' }"></i>
            </div>
          </div>
          <button class="btn" @click="openRepo">打开仓库</button>
        </div>
      </div>
      <div class="note note-spaced">
        不做代码签名（Windows 弹蓝色 SmartScreen 提示，点「更多信息 → 仍要运行」即可）。
        点「下载并安装」会自动挑最快的加速镜像下载安装包，下完静默覆盖安装，用户数据不丢。
      </div>
    </div>

    <div class="section">
      <h2>数据</h2>
      <div class="card">
        <div class="row">
          <div class="grow">
            <div class="name">用户数据目录</div>
            <div class="meta break-all">{{ about.userData }}</div>
          </div>
          <button class="btn" @click="openData">打开</button>
        </div>
        <div class="row">
          <div class="grow">
            <div class="name">浏览数据</div>
            <div class="meta">缓存、Cookie、历史、下载记录</div>
          </div>
          <button class="btn" @click="goPrivacy">去清理</button>
        </div>
      </div>
    </div>

    <div class="section">
      <h2>说明</h2>
      <div class="card">
        <div class="row">
          <div class="grow">
            <div class="name">内核</div>
            <div class="meta">
              用的是 Electron 自带的
              Chromium，没有改一行内核源码，功能、渲染、扩展支持都跟着官方走。
            </div>
          </div>
        </div>
        <div class="row">
          <div class="grow">
            <div class="name">风格</div>
            <div class="meta">
              外壳、图标、加载文案都是自绘的，融合了蛋仔派对的配色和圆角。图标包在 assets/ui 下，1-
              开头是彩色，0- 开头是无色。
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../../styles/page' as page;

@include page.shared;
.brand-head {
  display: flex;
  align-items: center;
  gap: 14px;

  .brand-logo {
    width: 52px;
    height: 52px;
    border-radius: 16px;
    box-shadow: 0 6px 16px color-mix(in srgb, var(--shadow) 18%, transparent);
  }
}
.note-spaced {
  margin-top: 12px;
}
.up-name {
  display: flex;
  align-items: center;
  gap: 6px;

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
  .up-name .spin {
    animation: none;
  }
}
.break-all {
  word-break: break-all;
}
</style>

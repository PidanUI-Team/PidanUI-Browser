<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { kebab } from '@/composables/format';
import type {
  StateSnapshot,
  SuggestItem,
  TabInfo,
  Theme,
  ThemeCopy,
  UiCommand,
} from '@shared/types';

const api = window.pidan;

const frameRef = ref<HTMLElement | null>(null);
const bandRef = ref<HTMLElement | null>(null);
const tabstripRef = ref<HTMLElement | null>(null);
const tabsRef = ref<HTMLElement | null>(null);
const addrWrapRef = ref<HTMLElement | null>(null);
const addrInputRef = ref<HTMLInputElement | null>(null);
const findInputRef = ref<HTMLInputElement | null>(null);
const menuBtnRef = ref<HTMLButtonElement | null>(null);
const suggestRef = ref<HTMLElement | null>(null);

const state = ref<StateSnapshot | null>(null);
const isVertical = ref(false);
const copy = ref<ThemeCopy>({
  loading: ['加载中…'],
  loadDone: '到啦',
  newtabTitle: '今天想去哪儿逛逛？',
  searchPlaceholder: '搜点什么，或者输个网址',
  errorTitle: '',
  errorDesc: '',
  errorRetry: '',
  errorHome: '',
  downloadDone: '',
  emptyHistory: '',
  emptyBookmarks: '',
  emptyDownloads: '',
});

const addrEditing = ref(false);
const addrValue = ref('');
const addrWidth = ref(168);
const addrWide = ref(false);
const addrNoTransition = ref(false);
const firstStateDone = ref(false);
const lastActiveId = ref<number | null>(null);
const loading = ref(false);
const statVisible = ref(false);
const statText = ref('');
const suggestItems = ref<SuggestItem[]>([]);
const suggestIndex = ref(-1);
const findOpen = ref(false);
const findText = ref('');
const findCount = ref('');
const draggingId = ref<number | null>(null);

let lastLoading: boolean | null = null;
let lastChromeH = 0;
let lastSideW = -1;
let copyTimer: ReturnType<typeof setInterval> | null = null;
let statHideTimer: ReturnType<typeof setTimeout> | null = null;
let suggestTimer: ReturnType<typeof setTimeout> | null = null;
let drag: { id: number; startX: number; startY: number; moved: boolean } | null = null;
let resizeObserver: ResizeObserver | null = null;

const tabs = computed(() => state.value?.tabs || []);
const activeTab = computed<TabInfo | undefined>(() =>
  tabs.value.find((t) => t.id === state.value?.activeId),
);
const bookmarks = computed(() => state.value?.bookmarks || []);
const extensions = computed(() => state.value?.extensions || []);
const suggestOpen = computed(() => suggestItems.value.length > 0);

const secIcon = computed(() => {
  const url = activeTab.value?.url || '';
  if (!url) return '/icon/plain/globe';
  if (url.startsWith('pidan://')) return '/icon/logo';
  if (url.startsWith('https://')) return '/icon/plain/lock';
  return '/icon/plain/globe';
});
const starIcon = computed(() => (state.value?.bookmarked ? '/icon/star-filled' : '/icon/star'));
const reloadIcon = computed(() => (loading.value ? '/icon/stop' : '/icon/reload'));

/* ---------------- 主题 ---------------- */

function applyTheme(theme: Theme | null | undefined): void {
  if (!theme) return;
  const r = document.documentElement.style;
  const c = theme.color || {};
  for (const k in c) r.setProperty('--' + kebab(k), c[k]);
  const rad = theme.radius || {};
  r.setProperty('--r-window', (rad.window || 16) + 'px');
  r.setProperty('--r-tab', (rad.tab || 12) + 'px');
  r.setProperty('--r-control', (rad.control || 14) + 'px');
  r.setProperty('--r-card', (rad.card || 18) + 'px');
  r.setProperty('--pill', (rad.pill || 999) + 'px');
  const mo = theme.motion || {};
  if (mo.spring) r.setProperty('--spring', mo.spring);
  if (mo.fast) r.setProperty('--fast', mo.fast);
  if (mo.hover) r.setProperty('--hover', String(mo.hover));
  if (theme.copy) copy.value = theme.copy;

  // 标签栏方向：纵向侧栏 / 横向顶部
  const lay = theme.layout || {};
  const vertical = lay.tabs === 'vertical';
  isVertical.value = vertical;
  document.body.classList.toggle('vertical', vertical);
  r.setProperty('--side-w', (vertical ? Math.max(140, lay.sidebarWidth || 220) : 0) + 'px');
  lastSideW = -1;
}

/* ---------------- 地址栏 ---------------- */

const measCtx = document.createElement('canvas').getContext('2d');

// 不编辑时只露域名，栏宽跟着域名收缩；点了才滑开成整条
function prettyUrl(url: string): string {
  if (!url) return '';
  if (url.startsWith('pidan://')) {
    const host = url.slice(8).split('/')[0];
    return host ? 'pidan://' + host : 'pidan://';
  }
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

// 安全图标 14 + 收藏键 22 - 6 + 内边距 24 + 两个 8 的间距 = 70
const ADDR_CHROME = 70;

function collapseWidth(text: string): number {
  const input = addrInputRef.value;
  if (!input || !measCtx) return 168;
  const cs = getComputedStyle(input);
  measCtx.font = `${cs.fontStyle || 'normal'} ${cs.fontWeight || '400'} ${cs.fontSize} ${cs.fontFamily}`;
  const w = Math.ceil(measCtx.measureText(text || '').width);
  return Math.max(52, w + ADDR_CHROME + 4);
}

function expandWidth(): number {
  const wrap = addrWrapRef.value;
  const bar = wrap?.parentElement;
  if (!wrap || !bar) return 320;
  const cs = getComputedStyle(bar);
  const gap = parseFloat(cs.columnGap || cs.gap || '6') || 6;
  let used = 0;
  let n = 0;
  for (const c of Array.from(bar.children)) {
    if (c === wrap) continue;
    if (c.classList.contains('progress')) continue;
    const ccs = getComputedStyle(c);
    if (ccs.display === 'none') continue;
    used += c.getBoundingClientRect().width;
    n += 1;
  }
  const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
  return Math.max(180, Math.round(bar.clientWidth - pad - used - gap * n));
}

async function syncAddr(tab: TabInfo | undefined, instant = false): Promise<void> {
  if (addrEditing.value) {
    if (tab && tab.url && !addrValue.value) addrValue.value = tab.url;
    return;
  }
  const text = prettyUrl(tab ? tab.url : '');
  addrValue.value = text;
  addrWide.value = false;
  if (instant) addrNoTransition.value = true;
  addrWidth.value = collapseWidth(text);
  if (instant) {
    await nextTick();
    void addrWrapRef.value?.offsetWidth;
    addrNoTransition.value = false;
  }
}

async function onAddrFocus(): Promise<void> {
  addrEditing.value = true;
  const tab = activeTab.value;
  if (tab && tab.url) addrValue.value = tab.url;
  addrWide.value = true;
  addrWidth.value = expandWidth();
  await nextTick();
  addrInputRef.value?.select();
}

function onAddrBlur(): void {
  addrEditing.value = false;
  hideSuggest();
  syncAddr(activeTab.value);
}

function onAddrInput(): void {
  if (suggestTimer) clearTimeout(suggestTimer);
  suggestTimer = setTimeout(runSuggest, 110);
}

function onAddrKeydown(e: KeyboardEvent): void {
  const listOpen = suggestOpen.value && suggestIndex.value >= 0;
  if (e.key === 'Enter') {
    e.preventDefault();
    if (listOpen) {
      const item = suggestItems.value[suggestIndex.value];
      const target = item.kind === 'search' ? item.title : item.sub;
      hideSuggest();
      addrInputRef.value?.blur();
      api.action('nav.go', { input: target });
      return;
    }
    const v = addrValue.value.trim();
    if (v) {
      hideSuggest();
      addrInputRef.value?.blur();
      api.action('nav.go', { input: v });
    }
    return;
  }
  if (e.key === 'Escape') {
    hideSuggest();
    addrInputRef.value?.blur();
    syncAddr(activeTab.value);
    return;
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!listOpen) {
      runSuggest();
      return;
    }
    e.preventDefault();
    const dir = e.key === 'ArrowDown' ? 1 : -1;
    const len = suggestItems.value.length;
    suggestIndex.value = (suggestIndex.value + dir + len) % len;
    nextTick(() => {
      const cur = suggestRef.value?.children[suggestIndex.value] as HTMLElement | undefined;
      cur?.scrollIntoView({ block: 'nearest' });
    });
  }
}

/* ---------------- 建议 ---------------- */

async function runSuggest(): Promise<void> {
  const q = addrValue.value.trim();
  if (!q) {
    hideSuggest();
    return;
  }
  const items = ((await api.action<SuggestItem[]>('suggest', { q })) || []) as SuggestItem[];
  suggestItems.value = items;
  suggestIndex.value = items.length ? 0 : -1;
  if (items.length) nextTick(syncChrome);
  else hideSuggest();
}

function hideSuggest(): void {
  if (!suggestItems.value.length && suggestIndex.value === -1) return;
  suggestItems.value = [];
  suggestIndex.value = -1;
  nextTick(syncChrome);
}

function chooseSuggest(item: SuggestItem): void {
  const target = item.kind === 'search' ? item.title : item.sub;
  hideSuggest();
  addrInputRef.value?.blur();
  api.action('nav.go', { input: target });
}

/* ---------------- 加载状态 ---------------- */

function stopCopyRotate(): void {
  if (copyTimer) {
    clearInterval(copyTimer);
    copyTimer = null;
  }
}

function startCopyRotate(): void {
  stopCopyRotate();
  const list = (
    copy.value.loading && copy.value.loading.length ? copy.value.loading : ['加载中…']
  ).slice();
  let i = Math.floor(Math.random() * list.length);
  statText.value = list[i];
  copyTimer = setInterval(() => {
    i = (i + 1) % list.length;
    statText.value = list[i];
  }, 1600);
}

function setLoading(next: boolean): void {
  if (lastLoading === next) return;
  const wasLoading = lastLoading;
  lastLoading = next;
  loading.value = next;
  if (next) {
    statVisible.value = true;
    startCopyRotate();
  } else {
    stopCopyRotate();
    if (statHideTimer) clearTimeout(statHideTimer);
    if (wasLoading) {
      statVisible.value = true;
      statText.value = copy.value.loadDone || '到啦';
      statHideTimer = setTimeout(() => {
        if (!lastLoading) {
          statVisible.value = false;
          statText.value = '';
        }
      }, 900);
    } else {
      statVisible.value = false;
    }
  }
}

/* ---------------- 高度同步 ---------------- */

function syncChrome(): void {
  const band = bandRef.value;
  if (!band) return;
  const bandH = Math.ceil(band.getBoundingClientRect().height);
  const sgH = suggestOpen.value
    ? Math.ceil(suggestRef.value?.getBoundingClientRect().height || 0)
    : 0;
  const h = bandH + sgH;
  const inset = state.value?.inset ?? 8;
  // 纵向侧栏占掉的宽度要告诉主进程，内容层要右移这么多
  const sideW = isVertical.value
    ? Math.round(tabstripRef.value?.getBoundingClientRect().width || 0)
    : 0;
  const root = document.documentElement.style;
  root.setProperty('--chrome-h', h + 'px');
  root.setProperty('--inset', inset + 'px');
  root.setProperty('--side-w', sideW + 'px');
  if (h !== lastChromeH || sideW !== lastSideW) {
    lastChromeH = h;
    lastSideW = sideW;
    api.chromeHeight(h, sideW);
  }
}

/* ---------------- 状态与命令 ---------------- */

function onState(s: StateSnapshot): void {
  state.value = s;
  applyTheme(s.theme);
  document.body.classList.toggle('maximized', !!s.maximized);
  document.body.classList.toggle('incognito', !!s.incognito);

  const active = s.tabs.find((t) => t.id === s.activeId);
  if (active) {
    if (lastActiveId.value !== active.id) {
      addrEditing.value = false;
      hideSuggest();
      closeFindIfOpen();
    }
    // 第一次拿状态时直接落位，不要从默认宽度滑一下
    syncAddr(active, !firstStateDone.value);
    firstStateDone.value = true;
    setLoading(!!active.loading);
  }

  lastActiveId.value = s.activeId;
  nextTick(syncChrome);
}

function onCommand(cmd: UiCommand): void {
  if (!cmd || !cmd.type) return;
  if (cmd.type === 'focus-address') {
    addrInputRef.value?.focus();
    addrInputRef.value?.select();
  } else if (cmd.type === 'open-find') {
    openFind();
  } else if (cmd.type === 'escape') {
    hideSuggest();
    if (findOpen.value) closeFind();
  } else if (cmd.type === 'find-result') {
    findCount.value = cmd.matches ? cmd.activeMatchOrdinal + '/' + cmd.matches : '0/0';
  }
}

/* ---------------- 工具栏 / 窗口 ---------------- */

function navClick(act: 'back' | 'forward' | 'reload' | 'home'): void {
  if (act === 'back') api.action('nav.back');
  else if (act === 'forward') api.action('nav.forward');
  else if (act === 'reload') {
    if (loading.value) api.action('nav.stop');
    else api.action('nav.reload');
  } else api.action('nav.home');
}

function winClick(which: 'min' | 'max' | 'close'): void {
  if (which === 'min') api.action('win.minimize');
  else if (which === 'max') api.action('win.toggleMax');
  else api.action('win.close');
}

async function openBookmarkDialog(): Promise<void> {
  await api.action('bookmark.dialog');
}

function openAppMenu(): void {
  const r = menuBtnRef.value?.getBoundingClientRect();
  if (!r) return;
  api.action('menu.app', { x: r.left, y: r.bottom + 4 });
}

function onExtClick(x: { id: string; popup: string | null; title?: string }, ev: MouseEvent): void {
  ev.stopPropagation();
  if (!x.popup) {
    api.action('ui.openInternal', { name: 'extensions' });
    return;
  }
  const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
  api.action('ext.popup', { id: x.id, anchor: { rx: r.left, ry: r.bottom + 6 } });
}

/* ---------------- 查找 ---------------- */

async function openFind(): Promise<void> {
  findOpen.value = true;
  await nextTick();
  findInputRef.value?.focus();
  findInputRef.value?.select();
  syncChrome();
}

function closeFind(): void {
  if (!findOpen.value) return;
  findOpen.value = false;
  findCount.value = '';
  api.action('page.findStop');
  nextTick(syncChrome);
}

function closeFindIfOpen(): void {
  if (findOpen.value) closeFind();
}

function onFindInput(): void {
  const v = findText.value;
  findCount.value = '';
  if (!v) {
    api.action('page.findStop');
    return;
  }
  api.action('page.find', { text: v, forward: true, findNext: false });
}

function onFindKeydown(e: KeyboardEvent): void {
  const v = findText.value;
  if (e.key === 'Enter') {
    e.preventDefault();
    if (v) api.action('page.find', { text: v, forward: !e.shiftKey, findNext: true });
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closeFind();
  }
}

function findStep(forward: boolean): void {
  const v = findText.value;
  if (v) api.action('page.find', { text: v, forward, findNext: true });
}

/* ---------------- 标签交互 ---------------- */

function tabClick(t: TabInfo, e: MouseEvent): void {
  if ((e.target as HTMLElement).closest('.tab-close')) {
    api.action('tab.close', { id: t.id });
    return;
  }
  api.action('tab.activate', { id: t.id });
}

function tabAuxClick(t: TabInfo, e: MouseEvent): void {
  if (e.button === 1) {
    e.preventDefault();
    api.action('tab.close', { id: t.id });
  }
}

function tabContextMenu(t: TabInfo, e: MouseEvent): void {
  e.preventDefault();
  api.action('menu.tab', { id: t.id, x: e.clientX, y: e.clientY });
}

function tabPointerDown(t: TabInfo, e: PointerEvent): void {
  if (e.button !== 0) return;
  if ((e.target as HTMLElement).closest('.tab-close')) return;
  drag = { id: t.id, startX: e.clientX, startY: e.clientY, moved: false };
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
}

function tabPointerMove(t: TabInfo, e: PointerEvent): void {
  if (!drag || drag.id !== t.id) return;
  // 纵向侧栏按 Y 轴判断顺序，横向标签栏按 X 轴
  const vertical = isVertical.value;
  const pos = vertical ? e.clientY : e.clientX;
  const start = vertical ? drag.startY : drag.startX;
  if (!drag.moved && Math.abs(pos - start) < 5) return;
  if (!drag.moved) {
    drag.moved = true;
    draggingId.value = t.id;
  }
  const node = e.currentTarget as HTMLElement;
  const siblings = Array.from(tabsRef.value?.querySelectorAll<HTMLElement>('.tab') || []);
  const current = siblings.indexOf(node);
  if (current < 0) return;
  let target = current;
  for (let i = 0; i < siblings.length; i++) {
    const r = siblings[i].getBoundingClientRect();
    const mid = vertical ? r.top + r.height / 2 : r.left + r.width / 2;
    if (pos < mid) {
      target = i;
      break;
    }
    target = i;
  }
  if (target !== current) {
    // 先本地换位让手感跟手，再通知主进程同步真实标签顺序
    const list = [...tabs.value];
    const [moved] = list.splice(current, 1);
    list.splice(target, 0, moved);
    if (state.value) state.value.tabs = list;
    api.action('tab.move', { id: drag.id, index: target });
  }
}

function tabPointerEnd(): void {
  draggingId.value = null;
  drag = null;
}

/* ---------------- 缩放热区 ---------------- */

function resizeStart(dir: string, e: PointerEvent): void {
  if (e.button !== 0) return;
  e.preventDefault();
  api.action('win.resizeStart', { dir });
}

function resizeEnd(): void {
  api.action('win.resizeEnd');
}

function onWindowResize(): void {
  syncChrome();
  // 编辑中窗口变了，地址栏宽度跟着重算
  if (addrEditing.value) addrWidth.value = expandWidth();
}

onMounted(() => {
  const offState = api.onState(onState);
  const offCommand = api.onCommand(onCommand);
  window.addEventListener('resize', onWindowResize);
  window.addEventListener('pointerup', resizeEnd);
  window.addEventListener('blur', resizeEnd);
  if (window.ResizeObserver && bandRef.value) {
    resizeObserver = new ResizeObserver(() => syncChrome());
    resizeObserver.observe(bandRef.value);
  }
  // 告诉主进程：监听都挂好了，可以推状态了
  if (api && typeof api.ready === 'function') api.ready();
  onUnmounted(() => {
    offState?.();
    offCommand?.();
    window.removeEventListener('resize', onWindowResize);
    window.removeEventListener('pointerup', resizeEnd);
    window.removeEventListener('blur', resizeEnd);
    resizeObserver?.disconnect();
    if (copyTimer) clearInterval(copyTimer);
    if (statHideTimer) clearTimeout(statHideTimer);
    if (suggestTimer) clearTimeout(suggestTimer);
  });
});
</script>

<template>
  <div ref="frameRef" class="frame" id="frame">
    <div ref="bandRef" class="band" id="band">
      <div class="titlebar">
        <div ref="tabstripRef" class="tabstrip" id="tabstrip">
          <div ref="tabsRef" class="tabs" id="tabs">
            <div
              v-for="t in tabs"
              :key="t.id"
              class="tab"
              :class="{
                active: t.id === state?.activeId,
                loading: !!t.loading,
                zzz: !!t.sleeping,
                dragging: draggingId === t.id,
              }"
              :title="(t.sleeping ? '（休眠中，点一下唤醒）' : '') + (t.title || '')"
              @click="tabClick(t, $event)"
              @auxclick="tabAuxClick(t, $event)"
              @contextmenu="tabContextMenu(t, $event)"
              @pointerdown="tabPointerDown(t, $event)"
              @pointermove="tabPointerMove(t, $event)"
              @pointerup="tabPointerEnd"
              @pointercancel="tabPointerEnd"
            >
              <img class="tab-fav" :src="t.favicon || '/icon/logo'" alt="" />
              <span class="tab-title">{{ t.title || '新标签页' }}</span>
              <button class="tab-close" title="关闭"><img src="/icon/close" alt="" /></button>
            </div>
          </div>
          <div v-if="state?.incognito" class="inco">无痕</div>
          <button class="tab-new" title="新建标签页 Ctrl+T" @click="api.action('tab.create', {})">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.4v9.2M3.4 8h9.2" /></svg>
          </button>
          <div class="drag-fill"></div>
        </div>
        <div class="winctl">
          <button class="wchip" data-win="min" title="最小化" @click="winClick('min')">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 8.4h8" /></svg>
          </button>
          <button
            class="wchip"
            data-win="max"
            :title="state?.maximized ? '还原' : '最大化'"
            @click="winClick('max')"
          >
            <svg v-if="state?.maximized" viewBox="0 0 16 16" aria-hidden="true">
              <rect x="3.3" y="5.7" width="6.6" height="6.6" rx="1.7" />
              <path
                d="M6.5 5.7V4.6a1.4 1.4 0 0 1 1.4-1.4h3.6a1.4 1.4 0 0 1 1.4 1.4v3.6a1.4 1.4 0 0 1-1.4 1.4H10.4"
              />
            </svg>
            <svg v-else viewBox="0 0 16 16" aria-hidden="true">
              <rect x="4.3" y="4.3" width="7.4" height="7.4" rx="1.8" />
            </svg>
          </button>
          <button class="wchip wclose" data-win="close" title="关闭" @click="winClick('close')">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4.6 4.6l6.8 6.8M11.4 4.6l-6.8 6.8" />
            </svg>
          </button>
        </div>
      </div>

      <div class="toolbar">
        <div class="navbtns">
          <button class="ibtn chip" data-nav="back" title="后退 Alt+←" @click="navClick('back')">
            <img src="/icon/back" alt="" />
          </button>
          <button
            class="ibtn chip"
            data-nav="forward"
            title="前进 Alt+→"
            :disabled="!activeTab?.canGoForward"
            @click="navClick('forward')"
          >
            <img src="/icon/forward" alt="" />
          </button>
          <button
            class="ibtn chip"
            data-nav="reload"
            title="刷新 Ctrl+R"
            @click="navClick('reload')"
          >
            <img :src="reloadIcon" alt="" />
          </button>
          <button class="ibtn chip" data-nav="home" title="主页 Alt+Home" @click="navClick('home')">
            <img src="/icon/home" alt="" />
          </button>
        </div>

        <div
          ref="addrWrapRef"
          class="addr"
          :class="{ wide: addrWide, 'no-transition': addrNoTransition }"
          :style="{ width: addrWidth + 'px' }"
          @click="addrInputRef?.focus()"
        >
          <img class="sec" :src="secIcon" alt="" />
          <input
            ref="addrInputRef"
            id="addr"
            v-model="addrValue"
            spellcheck="false"
            autocomplete="off"
            @focus="onAddrFocus"
            @blur="onAddrBlur"
            @input="onAddrInput"
            @keydown="onAddrKeydown"
          />
          <div v-if="statVisible" class="stat" id="stat">
            <span class="eggspin" id="statEgg"></span>
            <span id="statText">{{ statText }}</span>
          </div>
          <button
            class="star-in"
            :class="{ on: !!state?.bookmarked }"
            title="收藏 Ctrl+D"
            @click.stop="openBookmarkDialog"
          >
            <img :src="starIcon" alt="" />
          </button>
        </div>

        <div v-if="extensions.length" class="extbar" id="extbar">
          <button
            v-for="x in extensions"
            :key="x.id + (x.icon || '')"
            class="ebtn"
            :title="x.title || x.name"
            @click="onExtClick(x, $event)"
          >
            <img :src="x.icon || '/icon/plain/extension'" alt="" />
          </button>
        </div>
        <button ref="menuBtnRef" class="ibtn chip" id="menuBtn" title="菜单" @click="openAppMenu">
          <img src="/icon/menu" alt="" />
        </button>
        <div class="progress" :class="{ on: loading }" id="progress"></div>
      </div>

      <div v-if="findOpen" class="findbar" id="findbar">
        <input
          ref="findInputRef"
          v-model="findText"
          placeholder="在页面里找点东西…"
          spellcheck="false"
          @input="onFindInput"
          @keydown="onFindKeydown"
        />
        <span class="findcount" id="findCount">{{ findCount }}</span>
        <button class="ibtn small" title="上一个" @click="findStep(false)">
          <img src="/icon/plain/back" alt="" />
        </button>
        <button class="ibtn small" title="下一个" @click="findStep(true)">
          <img src="/icon/plain/forward" alt="" />
        </button>
        <button class="ibtn small" title="关闭 Esc" @click="closeFind">
          <img src="/icon/plain/close" alt="" />
        </button>
      </div>

      <div v-if="state?.showBookmarksBar" class="bookmarks" id="bookmarksBar">
        <template v-if="bookmarks.length">
          <div
            v-for="b in bookmarks"
            :key="b.id"
            class="bm"
            :title="b.url"
            @click="api.action('nav.go', { input: b.url })"
          >
            <img :src="b.favicon || '/icon/plain/bookmark'" alt="" />
            <span>{{ b.title || b.url }}</span>
          </div>
        </template>
        <div v-else class="bm-empty">按 Ctrl+D 收个书签</div>
      </div>

      <div v-if="suggestOpen" ref="suggestRef" class="suggest" id="suggest">
        <div
          v-for="(item, i) in suggestItems"
          :key="i"
          class="sg"
          :class="{ sel: i === suggestIndex }"
          @mousedown.prevent="chooseSuggest(item)"
          @mouseenter="suggestIndex = i"
        >
          <img
            :src="
              item.kind === 'search'
                ? '/icon/plain/search'
                : item.kind === 'history'
                  ? '/icon/plain/history'
                  : '/icon/plain/globe'
            "
            alt=""
          />
          <span class="t">{{ item.title || '' }}</span>
          <span class="s">{{ item.sub || '' }}</span>
        </div>
      </div>
    </div>

    <div class="pageframe" id="pageframe"></div>
  </div>

  <div class="rz" data-dir="n" @pointerdown="resizeStart('n', $event)"></div>
  <div class="rz" data-dir="s" @pointerdown="resizeStart('s', $event)"></div>
  <div class="rz" data-dir="w" @pointerdown="resizeStart('w', $event)"></div>
  <div class="rz" data-dir="e" @pointerdown="resizeStart('e', $event)"></div>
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
  position: fixed;
  inset: 0;
}

/* ---------- 外壳 ---------- */
.frame {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  background: linear-gradient(180deg, #fffdf5 0%, #fffaf0 100%);
  border-radius: var(--r-window);
  box-shadow:
    inset 0 0 0 1px rgba(240, 230, 210, 0.9),
    inset 0 1px 0 rgba(255, 255, 255, 0.9);
  overflow: hidden;
}

body.maximized .frame {
  border-radius: 0;
}

.band {
  flex: 0 0 auto;
  position: relative;
  z-index: 5;
}

/* ---------- 标签栏 ---------- */
.titlebar {
  height: 40px;
  display: flex;
  align-items: stretch;
  padding-left: 6px;
  -webkit-app-region: drag;
}

/* 整条顶栏 + 工具栏空白处都能拖窗口，按钮/输入框自己挖掉 */
.toolbar {
  -webkit-app-region: drag;
}

.navbtns,
.ibtn,
.addr,
.extbar,
.star-in,
.wchip,
.tabs,
.tab,
.tab-new,
.findbar,
.bookmarks {
  -webkit-app-region: no-drag;
}

/* 最大化之后不该再能拖 */
body.maximized .titlebar,
body.maximized .toolbar,
body.maximized .tabstrip {
  -webkit-app-region: no-drag;
}

.tabstrip {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 4px;
  overflow: hidden;
  -webkit-app-region: drag;
  padding-right: 4px;
}

.tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  overflow: hidden;
  -webkit-app-region: no-drag;
}

.tab {
  position: relative;
  height: 30px;
  min-width: 96px;
  max-width: 210px;
  flex: 0 1 190px;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 6px 0 9px;
  border-radius: 15px 15px 9px 9px;
  background: rgba(255, 255, 255, 0.45);
  border: 1px solid transparent;
  cursor: default;
  transition:
    background var(--fast) ease,
    transform var(--fast) var(--spring),
    box-shadow var(--fast) ease;
  position: relative;
}

.tab:hover {
  background: rgba(255, 255, 255, 0.85);
}

.tab.active {
  background: var(--surface);
  border-color: var(--line);
  box-shadow: 0 2px 6px rgba(74, 63, 53, 0.09);
}

.tab.active::after {
  content: '';
  position: absolute;
  right: 6px;
  bottom: 0;
  left: 6px;
  height: 2px;
  border-radius: 2px;
  background: linear-gradient(90deg, var(--primary) 0%, var(--pink) 100%);
  opacity: 0.9;
}

.tab.dragging {
  transform: scale(1.03);
  box-shadow: 0 8px 18px rgba(74, 63, 53, 0.18);
  z-index: 20;
}

.tab-fav {
  width: 15px;
  height: 15px;
  flex: 0 0 15px;
  border-radius: 4px;
  object-fit: contain;
}

.tab-title {
  flex: 1;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 12.5px;
}

.tab.loading .tab-fav {
  animation: breathe 1.1s ease-in-out infinite;
}

/* 休眠标签：淡下去 + 右上角一个 zzz，鼠标移上去就恢复对比（提示可点醒） */
.tab.zzz .tab-fav,
.tab.zzz .tab-title {
  opacity: 0.45;
  filter: grayscale(0.6);
}

.tab.zzz::after {
  content: 'z';
  position: absolute;
  right: 6px;
  top: 3px;
  font-size: 10px;
  font-weight: 700;
  color: var(--primary, #fecc33);
  opacity: 0.9;
  pointer-events: none;
}

.tab.zzz:hover .tab-fav,
.tab.zzz:hover .tab-title {
  opacity: 0.85;
}

@keyframes breathe {
  0%,
  100% {
    transform: scale(1);
    opacity: 0.65;
  }
  50% {
    transform: scale(0.86);
    opacity: 1;
  }
}

.tab-close {
  width: 18px;
  height: 18px;
  flex: 0 0 18px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  display: grid;
  place-items: center;
  opacity: 0;
  cursor: pointer;
  transition:
    background var(--fast) ease,
    opacity var(--fast) ease;
}

.tab:hover .tab-close,
.tab.active .tab-close {
  opacity: 0.55;
}

.tab-close:hover {
  background: var(--pink);
  opacity: 1;
}

.tab-close img {
  width: 11px;
  height: 11px;
}

/* 关标签用彩色红圆片，和图标包统一 */
.tab-close img {
  filter: drop-shadow(0 1px 2px rgba(74, 63, 53, 0.18));
}

.tab-new {
  width: 28px;
  height: 28px;
  flex: 0 0 28px;
  border: 0;
  border-radius: 50%;
  background: rgba(255, 225, 104, 0.55);
  display: grid;
  place-items: center;
  cursor: pointer;
  -webkit-app-region: no-drag;
  transition:
    transform var(--fast) var(--spring),
    background var(--fast) ease;
}

.tab-new:hover {
  background: var(--primary);
  transform: scale(var(--hover)) rotate(90deg);
}

.tab-new img,
.tab-new svg {
  width: 15px;
  height: 15px;
  opacity: 0.75;
}

.tab-new svg {
  fill: none;
  stroke: #6b5f52;
  stroke-width: 1.9;
  stroke-linecap: round;
  opacity: 1;
}

.tab-new:hover svg {
  stroke: var(--text);
}

/* 纵向侧栏里的新建按钮做成奶白圆片，别在浅底上糊成一片 */
body.vertical .tab-new {
  width: 30px;
  height: 30px;
  flex: 0 0 30px;
  margin: 0 auto 4px;
  background: rgba(255, 255, 255, 0.86);
  box-shadow: 0 4px 10px rgba(74, 63, 53, 0.08);
}

body.vertical .tab-new:hover {
  background: #fff;
  transform: scale(1.08) rotate(90deg);
}

.drag-fill {
  flex: 1;
  min-width: 12px;
  height: 100%;
}

/* 无痕标记 */
.inco {
  flex: 0 0 auto;
  height: 20px;
  padding: 0 9px;
  border-radius: 10px;
  background: linear-gradient(180deg, #6f6a63 0%, #4a3f35 100%);
  color: #fff8e1;
  font-size: 10.5px;
  letter-spacing: 0.6px;
  display: grid;
  place-items: center;
  box-shadow: 0 2px 6px rgba(74, 63, 53, 0.28);
  -webkit-app-region: no-drag;
}

body.incognito .frame {
  background: linear-gradient(180deg, #efe9df 0%, #e7e0d4 100%);
}

/* 扩展工具栏图标 */
.extbar {
  display: flex;
  align-items: center;
  gap: 2px;
}

.ebtn {
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  display: grid;
  place-items: center;
  cursor: pointer;
  transition:
    background 140ms ease,
    transform 140ms var(--spring);
}

.ebtn:hover {
  background: rgba(74, 63, 53, 0.08);
  transform: scale(1.08);
}

.ebtn img {
  width: 17px;
  height: 17px;
  object-fit: contain;
  opacity: 0.9;
}

/* ---------- 窗口控件 ---------- */
.winctl {
  display: flex;
  -webkit-app-region: no-drag;
}

.winctl button {
  width: 44px;
  height: 40px;
  border: 0;
  background: transparent;
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: background var(--fast) ease;
}

.winctl button:hover {
  background: rgba(255, 255, 255, 0.85);
}

.winctl button.wclose:hover {
  background: var(--danger);
}

.winctl img {
  width: 14px;
  height: 14px;
  opacity: 0.7;
}

.winctl button.wclose:hover img {
  filter: brightness(6);
  opacity: 1;
}

/* ---------- 工具栏 ---------- */
.toolbar {
  height: 46px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 8px 0 6px;
  position: relative;
}

.navbtns {
  display: flex;
  align-items: center;
  gap: 2px;
}

.ibtn {
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  display: grid;
  place-items: center;
  cursor: pointer;
  transition:
    background var(--fast) ease,
    transform var(--fast) var(--spring);
}

.ibtn:hover {
  background: rgba(74, 63, 53, 0.07);
  transform: scale(var(--hover));
}

.ibtn:active {
  transform: scale(0.92);
}

.ibtn[disabled] {
  opacity: 0.32;
  pointer-events: none;
}

.ibtn img {
  width: 19px;
  height: 19px;
  opacity: 0.82;
}

/* 圆形按钮式图标（3D 蛋仔风）单独给大一号，别再叠自己的底 */
.ibtn.chip {
  width: 34px;
  height: 34px;
  border-radius: 50%;
}

.ibtn.chip:hover {
  background: transparent;
  transform: scale(1.1);
}

.ibtn.chip img {
  width: 28px;
  height: 28px;
  opacity: 1;
  filter: drop-shadow(0 2px 4px rgba(74, 63, 53, 0.18));
}

/* 标签栏里的加号：小一号 chip */
.tab-new.chip.sm,
.ibtn.chip.sm {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: transparent;
}

.tab-new.chip.sm img,
.ibtn.chip.sm img {
  width: 22px;
  height: 22px;
  opacity: 1;
}

.tab-new.chip.sm:hover {
  background: transparent;
  transform: scale(1.12);
}

/* 窗口控件：矢量线稿（图标包里的 0- 系是白玻璃底，奶油底上看不见，故这里统一画线） */
.winctl button.wchip {
  width: 34px;
  height: 34px;
  border-radius: 12px;
  background: transparent;
  color: #7a6d60;
  transition:
    background var(--fast) ease,
    color var(--fast) ease,
    transform var(--fast) var(--spring);
}

.winctl button.wchip:hover {
  background: rgba(74, 63, 53, 0.07);
  color: var(--text);
  transform: none;
}

.winctl button.wchip:active {
  transform: scale(0.94);
}

.winctl button.wchip svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform var(--fast) var(--spring);
}

.winctl button.wchip:active svg {
  transform: scale(0.9);
}

.winctl button.wchip.wclose:hover {
  background: #ff7a7a;
  color: #fff;
}

.winctl button.wchip.wclose svg {
  width: 14px;
  height: 14px;
  stroke-width: 1.7;
}

.ibtn.small {
  width: 24px;
  height: 24px;
  border-radius: 8px;
}

.ibtn.small img {
  width: 12px;
  height: 12px;
}

/* 收起时只占域名那么宽，点开才滑到整条（宽度由 JS 给具体 px，才能做过渡） */
.addr {
  flex: 0 0 auto;
  width: 168px;
  max-width: 100%;
  height: 32px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  border-radius: var(--pill);
  background: var(--surface);
  border: 1px solid var(--line);
  overflow: hidden;
  position: relative;
  transition:
    width 230ms cubic-bezier(0.22, 1.1, 0.36, 1),
    box-shadow 160ms ease,
    border-color 160ms ease,
    transform 160ms var(--spring);
}

.addr.wide {
  border-color: var(--primary-deep);
}

#addr {
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  font-size: 13px;
  color: var(--text);
  font-family: inherit;
  text-align: left;
  user-select: text;
  -webkit-user-select: text;
}

.addr:focus-within {
  border-color: var(--primary-deep);
  box-shadow: 0 3px 12px rgba(245, 197, 24, 0.22);
  transform: translateY(-1px);
}

.addr .sec {
  width: 14px;
  height: 14px;
  flex: 0 0 14px;
  opacity: 0.55;
}

/* 收藏键放进地址框里，右侧贴着输入框边缘 */
.star-in {
  flex: 0 0 22px;
  width: 22px;
  height: 22px;
  margin: 0 -6px 0 0;
  display: grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  cursor: pointer;
  transition:
    background 140ms ease,
    transform 140ms var(--spring);
}

.star-in img {
  width: 15px;
  height: 15px;
  opacity: 0.62;
  transition: opacity 140ms ease;
}

.star-in:hover {
  background: rgba(245, 180, 24, 0.16);
  transform: translateY(-1px);
}

.star-in:hover img,
.star-in.on img {
  opacity: 1;
}

#addr {
  border: 0;
  outline: none;
  background: transparent;
  font-size: 13px;
  color: var(--text);
  font-family: inherit;
  text-align: left;
  padding: 0;
  user-select: text;
  -webkit-user-select: text;
}

#addr::placeholder {
  color: var(--text-dim);
}

.stat {
  position: absolute;
  right: 36px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 6px 0 8px;
  background: linear-gradient(90deg, rgba(255, 255, 255, 0) 0, var(--surface) 30%);
  border-left: 1px solid var(--line);
  font-size: 11.5px;
  color: var(--text-dim);
  max-width: 200px;
  overflow: hidden;
  white-space: nowrap;
  pointer-events: none;
}

/* 收起的小地址栏只留转圈的蛋仔，别把域名挤没了 */
.addr:not(.wide) .stat #statText,
.addr:not(.wide) .stat {
  border-left: 0;
  padding-left: 0;
  background: none;
}

.addr:not(.wide) .stat #statText {
  display: none;
}

.eggspin {
  width: 13px;
  height: 13px;
  border-radius: 50% 50% 46% 46%;
  background: linear-gradient(180deg, var(--primary) 0%, var(--primary-deep) 100%);
  animation: eggbounce 0.75s var(--spring) infinite;
  flex: 0 0 13px;
}

@keyframes eggbounce {
  0%,
  100% {
    transform: translateY(0) scaleY(1);
  }
  35% {
    transform: translateY(-4px) scaleY(1.08);
  }
  70% {
    transform: translateY(0) scaleY(0.9);
  }
}

.progress {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  opacity: 0;
  background: linear-gradient(90deg, var(--primary), var(--pink), var(--blue), var(--primary));
  background-size: 300% 100%;
}

.progress.on {
  opacity: 1;
  animation: slide 1.1s linear infinite;
}

@keyframes slide {
  0% {
    background-position: 0% 50%;
  }
  100% {
    background-position: 300% 50%;
  }
}

/* ---------- 查找栏 ---------- */
.findbar {
  height: 34px;
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 10px 6px;
  padding: 0 8px;
  border-radius: var(--r-control);
  background: var(--surface-alt);
  border: 1px solid var(--line);
}

.findbar input {
  flex: 1;
  border: 0;
  outline: none;
  background: transparent;
  font-size: 12.5px;
  color: var(--text);
  font-family: inherit;
  user-select: text;
}

.findcount {
  font-size: 11.5px;
  color: var(--text-dim);
  min-width: 46px;
  text-align: right;
}

/* ---------- 书签栏 ---------- */
.bookmarks {
  height: 30px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 8px;
  overflow-x: auto;
  overflow-y: hidden;
}

.bookmarks::-webkit-scrollbar {
  height: 0;
}

.bm {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 9px;
  border-radius: var(--pill);
  background: rgba(255, 255, 255, 0.55);
  border: 1px solid transparent;
  font-size: 12px;
  color: var(--text);
  white-space: nowrap;
  cursor: pointer;
  max-width: 180px;
  transition:
    background var(--fast) ease,
    transform var(--fast) var(--spring),
    border-color var(--fast) ease;
}

.bm:hover {
  background: var(--surface);
  border-color: var(--primary);
  transform: translateY(-1px);
}

.bm img {
  width: 13px;
  height: 13px;
  border-radius: 3px;
}

.bm span {
  overflow: hidden;
  text-overflow: ellipsis;
}

.bm-empty {
  font-size: 11.5px;
  color: var(--text-dim);
  padding-left: 4px;
}

/* ---------- 建议列表 ---------- */
.suggest {
  position: absolute;
  top: 100%;
  left: 46px;
  right: 96px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  box-shadow: 0 12px 28px rgba(74, 63, 53, 0.14);
  overflow: hidden;
  z-index: 30;
  animation: drop 160ms var(--spring);
}

@keyframes drop {
  from {
    opacity: 0;
    transform: translateY(-6px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

.sg {
  height: 34px;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 0 12px;
  cursor: pointer;
}

.sg img {
  width: 14px;
  height: 14px;
  opacity: 0.5;
}

.sg .t {
  flex: 1;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.sg .s {
  font-size: 11px;
  color: var(--text-dim);
  max-width: 42%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.sg.sel,
.sg:hover {
  background: var(--surface-alt);
}

/* ---------- 内容区边框 ---------- */
.pageframe {
  position: absolute;
  top: var(--chrome-h);
  left: var(--inset);
  right: var(--inset);
  bottom: var(--inset);
  border-radius: 12px;
  box-shadow: inset 0 0 0 1px rgba(240, 230, 210, 0.85);
  pointer-events: none;
  // 内容由原生 WebContentsView 绘制；这里只留边框，任何层级抖动都不能再用底色遮住网页。
  background: transparent;
}

/* ---------- 缩放热区 ---------- */
.rz {
  position: fixed;
  z-index: 100;
  -webkit-app-region: no-drag;
}

.rz[data-dir='n'] {
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  cursor: ns-resize;
}

.rz[data-dir='s'] {
  bottom: 0;
  left: 0;
  right: 0;
  height: var(--inset);
  cursor: ns-resize;
}

.rz[data-dir='w'] {
  left: 0;
  top: var(--chrome-h);
  bottom: 0;
  width: var(--inset);
  cursor: ew-resize;
}

.rz[data-dir='e'] {
  right: 0;
  top: var(--chrome-h);
  bottom: 0;
  width: var(--inset);
  cursor: ew-resize;
}

body.maximized .rz {
  display: none;
}

/* ================= 纵向标签栏 ================= */
body.vertical .band {
  padding-left: var(--side-w);
}

body.vertical .titlebar {
  justify-content: flex-end;
}

/* 侧栏：占满整个左侧，一直到底 */
body.vertical .tabstrip {
  position: fixed;
  left: 0;
  top: 0;
  bottom: 0;
  width: var(--side-w);
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
  padding: 44px 8px 10px;
  background: linear-gradient(180deg, rgba(255, 248, 225, 0.92) 0%, rgba(255, 253, 245, 0.96) 100%);
  border-right: 1px solid var(--line);
  /* 侧栏贴着窗口左边，自己的左上/左下角也要跟着窗口弧一下，否则这边就是直角 */
  border-radius: var(--r-window) 0 0 var(--r-window);
  overflow: hidden;
}

body.maximized.vertical .tabstrip {
  padding-top: 6px;
  border-radius: 0;
}

body.vertical .tabs {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 2px;
  overflow-x: hidden;
  overflow-y: auto;
  padding: 2px;
  -webkit-mask-image: linear-gradient(
    180deg,
    transparent 0,
    #000 6px,
    #000 calc(100% - 6px),
    transparent 100%
  );
  mask-image: linear-gradient(
    180deg,
    transparent 0,
    #000 6px,
    #000 calc(100% - 6px),
    transparent 100%
  );
}

body.vertical .tab {
  width: 100%;
  height: 34px;
  min-width: 0;
  max-width: none;
  flex: 0 0 auto;
  border-radius: 12px;
  padding: 0 6px 0 10px;
}

body.vertical .tab.active {
  background: var(--surface);
  box-shadow: 0 2px 8px rgba(74, 63, 53, 0.1);
}

/* 选中态从下划线改成左侧竖条 */
body.vertical .tab.active::after {
  left: 0;
  right: auto;
  top: 7px;
  bottom: 7px;
  width: 3px;
  height: auto;
  border-radius: 3px;
  background: linear-gradient(180deg, var(--primary) 0%, var(--pink) 100%);
}

body.vertical .tab-title {
  font-size: 12.5px;
}

body.vertical .tab-new {
  order: -3;
  align-self: flex-start;
  width: 30px;
  height: 30px;
  margin: 0 0 2px 2px;
}

body.vertical .inco {
  order: -2;
  align-self: flex-start;
  margin: 0 0 4px 4px;
}

body.vertical .drag-fill {
  display: none;
}

/* 侧栏底部留一块拖拽区 */
body.vertical .tabstrip::after {
  content: '';
  flex: 0 0 6px;
}

body.vertical .pageframe {
  left: calc(var(--inset) + var(--side-w));
}

body.vertical .suggest {
  left: calc(46px + var(--side-w));
}

body.vertical .rz[data-dir='w'] {
  display: none;
}

.addr.no-transition {
  transition: none !important;
}
</style>

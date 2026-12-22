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

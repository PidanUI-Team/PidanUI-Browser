<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch, watchEffect } from 'vue';
import ColorPicker from '@/components/ColorPicker.vue';
import UiSelect from '@/components/UiSelect.vue';
import UiSlider from '@/components/UiSlider.vue';
import UiSwitch from '@/components/UiSwitch.vue';
import { apiGet, apiPost } from '@/composables/useApi';
import { shade } from '@/composables/format';
import { paintTheme, syncThemeCache, systemPrefersDark } from '@/composables/useThemeVars';
import { normalizeAppearanceMode } from '@shared/appearance';
import type { Theme, ThemePatch } from '@shared/types';

const TAB_OPTIONS = [
  { label: '纵向（侧栏）', value: 'vertical' },
  { label: '横向（顶部）', value: 'horizontal' },
];
const ICON_OPTIONS = [
  { label: '彩色', value: 'color' },
  { label: '无色', value: 'mono' },
];
const APPEARANCE_OPTIONS = [
  { label: '跟随系统', value: 'system' },
  { label: '浅色模式', value: 'light' },
  { label: '深色模式', value: 'dark' },
];

const PRESETS = [
  '#FFE168',
  '#FFB6C1',
  '#8FD3F4',
  '#A8E6CF',
  '#C4A2F5',
  '#F7A072',
  '#FFD6A5',
  '#B5EAD7',
];
const draft = ref<Theme | null>(null);
// 跟随系统时，系统深浅色变化要实时反映到预览里
const systemDark = ref(systemPrefersDark());
const darkQuery =
  typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

function onSystemScheme(e: MediaQueryListEvent): void {
  systemDark.value = e.matches;
}

function cloneTheme(theme: Theme): Theme {
  const d = JSON.parse(JSON.stringify(theme)) as Theme;
  d.color = d.color || ({} as Theme['color']);
  d.dark = d.dark || {};
  d.appearance = d.appearance || { mode: 'system' };
  d.radius = d.radius || ({} as Theme['radius']);
  d.window = d.window || ({} as Theme['window']);
  d.icon = d.icon || { prefer: 'color' };
  d.motion = d.motion || ({} as Theme['motion']);
  d.layout = d.layout || ({} as Theme['layout']);
  d.home = d.home || { mascot: 'egg-a', list: ['egg-a', 'egg-b', 'egg-c', 'egg-d'] };
  return d;
}

function setPrimary(c: string): void {
  if (!draft.value) return;
  draft.value.color.primary = c;
  draft.value.color.primaryDeep = shade(c, -0.18);
}

function setColor(key: 'pink' | 'blue', c: string): void {
  if (!draft.value) return;
  draft.value.color[key] = c;
}

const motionOn = computed({
  get: () => !(draft.value && draft.value.motion && draft.value.motion.enabled === false),
  set: (v: boolean) => {
    if (draft.value) draft.value.motion.enabled = v;
  },
});

function buildPatch(d: Theme): ThemePatch {
  return {
    appearance: { mode: normalizeAppearanceMode(d.appearance && d.appearance.mode) },
    color: {
      primary: d.color.primary,
      primaryDeep: d.color.primaryDeep,
      pink: d.color.pink,
      blue: d.color.blue,
    },
    window: { inset: d.window.inset },
    icon: { prefer: d.icon.prefer === 'color' ? 'color' : 'mono' },
    layout: {
      tabs: d.layout.tabs === 'vertical' ? 'vertical' : 'horizontal',
      sidebarWidth: d.layout.sidebarWidth || 216,
    },
    home: { mascot: d.home.mascot || 'egg-a' },
    motion: { enabled: d.motion.enabled !== false },
  };
}

// 预览直接复用正式绘制逻辑，切外观下拉时整页跟着变色
watchEffect(() => {
  const d = draft.value;
  if (!d) return;
  const mode = normalizeAppearanceMode(d.appearance && d.appearance.mode);
  const scheme =
    mode === 'dark' ? 'dark' : mode === 'light' ? 'light' : systemDark.value ? 'dark' : 'light';
  paintTheme(d, scheme);
});

let ready = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
const SAVE_DELAY = 120;

async function persist(): Promise<void> {
  const d = draft.value;
  if (!d) return;
  try {
    await apiPost<Theme>('theme/set', buildPatch(d));
  } catch {
    /* 下一轮改动再写 */
  }
}

// 收起时如果还有一次防抖没落盘，马上补写，别把最后一下改动丢了
function flushSave(): void {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  void persist();
}

function onPageHide(): void {
  if (!saveTimer || !draft.value) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    fetch('/api/theme/set', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(buildPatch(draft.value)),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* 页面马上要走，尽力而为 */
  }
}

// 所有控件直接改本地草稿：预览由 watchEffect 即时重画，落盘只做很短的防抖，
// 这样拖动滑块 / 取色时不会每个像素都写一次文件，松手后立刻生效到外壳与其他页面
watch(
  draft,
  (d) => {
    if (!ready || !d) return;
    syncThemeCache(d);
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void persist();
    }, SAVE_DELAY);
  },
  { deep: true },
);

async function reset(): Promise<void> {
  // 先撤掉待写的防抖，否则重置后旧草稿可能又写回去
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  await apiPost('theme/reset', {});
  location.reload();
}

onMounted(async () => {
  darkQuery?.addEventListener('change', onSystemScheme);
  window.addEventListener('pagehide', onPageHide);
  const theme = await apiGet<Theme>('theme');
  draft.value = cloneTheme(theme);
  syncThemeCache(draft.value);
  // 首次把草稿塞进去也会触发深度监听；等这一拍过去再开启自动保存，免得把默认值当改动写盘
  await nextTick();
  ready = true;
});

onUnmounted(() => {
  darkQuery?.removeEventListener('change', onSystemScheme);
  window.removeEventListener('pagehide', onPageHide);
  flushSave();
});
</script>

<template>
  <div v-if="draft" class="wrap">
    <div class="crumb"><a href="pidan://settings/">← 设置</a><span>主题与外观</span></div>

    <div class="head">
      <div>
        <h1>主题与外观</h1>
        <p class="hint">改动会立即生效并自动保存，外壳和内部页面一起变</p>
      </div>
      <div class="head-actions">
        <button class="btn" @click="reset">恢复默认</button>
      </div>
    </div>

    <div class="section">
      <h2>外观</h2>
      <div class="card">
        <div class="row">
          <div class="grow">
            <div class="name">深浅模式</div>
            <div class="meta">跟随系统会随系统的深浅色设置自动切换，默认跟随系统</div>
          </div>
          <UiSelect v-model="draft.appearance.mode" :options="APPEARANCE_OPTIONS" />
        </div>
      </div>
    </div>

    <div class="section">
      <h2>主色</h2>
      <div class="card">
        <div class="row">
          <div class="grow">
            <div class="name">奶油黄</div>
            <div class="meta">蛋仔的主色，标签下划线、加载条、按钮都用它</div>
          </div>
          <div class="swatches">
            <button
              v-for="c in PRESETS"
              :key="c"
              type="button"
              class="swatch"
              :class="{ on: c.toLowerCase() === (draft.color.primary || '').toLowerCase() }"
              :style="{ background: c }"
              :title="c"
              @click="setPrimary(c)"
            ></button>
          </div>
        </div>
        <div class="row">
          <div class="grow">
            <div class="name">精确取色</div>
            <div class="meta">想要别的颜色就自己调</div>
          </div>
          <ColorPicker :model-value="draft.color.primary" @update:model-value="setPrimary" />
          <ColorPicker
            :model-value="draft.color.pink"
            @update:model-value="(c) => setColor('pink', c)"
          />
          <ColorPicker
            :model-value="draft.color.blue"
            @update:model-value="(c) => setColor('blue', c)"
          />
        </div>
      </div>
    </div>

    <div class="section">
      <h2>形状</h2>
      <div class="card">
        <div class="row">
          <div class="grow">
            <div class="name">标签栏方向</div>
            <div class="meta">纵向是左侧一整条侧栏，能塞下很多标签</div>
          </div>
          <UiSelect v-model="draft.layout.tabs" :options="TAB_OPTIONS" />
        </div>
        <div v-show="draft.layout.tabs === 'vertical'" class="row">
          <div class="grow">
            <div class="name">侧栏宽度</div>
            <div class="meta">{{ draft.layout.sidebarWidth || 216 }}px</div>
          </div>
          <UiSlider
            :model-value="draft.layout.sidebarWidth || 216"
            :min="150"
            :max="320"
            :step="2"
            @update:model-value="(v) => (draft.layout.sidebarWidth = v)"
          />
        </div>
        <div class="row">
          <div class="grow">
            <div class="name">内容区留边</div>
            <div class="meta">{{ draft.window.inset }}px</div>
          </div>
          <UiSlider
            :model-value="draft.window.inset"
            :min="0"
            :max="16"
            :step="1"
            @update:model-value="(v) => (draft.window.inset = v)"
          />
        </div>
      </div>
    </div>

    <div class="section">
      <h2>图标与动效</h2>
      <div class="card">
        <div class="row">
          <div class="grow">
            <div class="name">图标风格</div>
            <div class="meta">彩色加原图标配色的圆底，无色去掉底色并改用深色描线</div>
          </div>
          <UiSelect v-model="draft.icon.prefer" :options="ICON_OPTIONS" />
        </div>
        <div class="row">
          <div class="grow">
            <div class="name">蛋仔动效</div>
            <div class="meta">标签加载呼吸、蛋仔弹跳、按钮回弹</div>
          </div>
          <UiSwitch v-model="motionOn" />
        </div>
        <div class="row mascot-row">
          <div class="name">主页蛋仔</div>
          <div class="meta mascot-hint">选一只放在新标签页，开页会跳进来，走的时候会跳走</div>
          <div class="mascot-pick">
            <button
              v-for="id in draft.home.list || ['egg-a', 'egg-b', 'egg-c', 'egg-d']"
              :key="id"
              type="button"
              class="mascot-chip"
              :class="{ on: (draft.home.mascot || 'egg-a') === id }"
              @click="draft.home.mascot = id"
            >
              <img :src="`/asset/mascot/${id}.webp`" alt="" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="section">
      <h2>预览</h2>
      <div class="card preview-card">
        <div class="preview-row">
          <div class="preview-swatch"></div>
          <div class="grow">
            <div class="name">这就是主色的样子</div>
            <div class="bar preview-bar"><i></i></div>
          </div>
          <span class="tag ok">正常</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../../styles/page' as page;

@include page.shared;
.swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.swatch {
  width: 34px;
  height: 34px;
  padding: 0;
  border: 2px solid var(--glass-strong);
  border-radius: 12px;
  box-shadow: 0 2px 8px color-mix(in srgb, var(--shadow) 16%, transparent);
  cursor: pointer;
  transition: border-color 140ms ease;

  &:hover {
    border-color: color-mix(in srgb, var(--text) 45%, transparent);
  }
  &.on {
    outline: 2px solid var(--text);
    outline-offset: 2px;
  }
}
.mascot-row {
  display: block;
}
.mascot-hint {
  margin-bottom: 10px;
}
.mascot-pick {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.mascot-chip {
  width: 66px;
  height: 66px;
  padding: 5px;
  border: 2px solid transparent;
  border-radius: 18px;
  background: var(--surface);
  box-shadow: 0 4px 12px color-mix(in srgb, var(--shadow) 8%, transparent);
  cursor: pointer;
  transition:
    border-color 180ms ease,
    background 180ms ease;

  img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  &:hover {
    border-color: var(--primary);
  }
  &.on {
    border-color: var(--primary);
    background: var(--surface-alt);
  }
}
.preview-card {
  padding: 18px;
}
.preview-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.preview-swatch {
  width: 40px;
  height: 40px;
  border-radius: 14px;
  background: var(--primary);
  box-shadow: 0 6px 14px color-mix(in srgb, var(--shadow) 16%, transparent);
}
.preview-bar {
  width: 100%;

  i {
    width: 62%;
  }
}
</style>

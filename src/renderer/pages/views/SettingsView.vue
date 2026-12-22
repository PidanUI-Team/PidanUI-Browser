<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { apiGet, apiPost } from '@/composables/useApi';
import type { AboutInfo, Settings, SyncStatus } from '@shared/types';

const NAV = [
  { go: 'theme', icon: 'palette', title: '主题与外观', desc: '主色、圆角、图标风格、动效' },
  { go: 'engines', icon: 'search', title: '搜索引擎', desc: '改模板、加引擎、设默认' },
  { go: 'passwords', icon: 'lock', title: '密码与自动填充', desc: '本地加密密码库' },
  { go: 'privacy', icon: 'shield', title: '隐私与安全', desc: '清数据、站点权限规则' },
  { go: 'shortcuts', icon: 'keyboard', title: '快捷键', desc: '全部键位一览' },
  {
    go: 'about',
    icon: 'info',
    title: '关于 PidanUI Browser',
    desc: '版本信息、检查更新',
    ver: true,
  },
];

const settings = ref<Settings | null>(null);
const about = ref<AboutInfo | null>(null);
const sync = ref<SyncStatus | null>(null);
const sleepMinutes = ref('5');
const accInput = ref('');
const saved = ref(false);

function toggle(key: 'showBookmarksBar' | 'enableExtensions' | 'restoreTabs' | 'sleepTabs'): void {
  if (!settings.value) return;
  settings.value[key] = !settings.value[key];
}

async function loadAccount(): Promise<void> {
  sync.value = await apiGet<SyncStatus>('sync/status');
}

function go(name: string): void {
  location.href = 'pidan://' + name + '/';
}

async function save(): Promise<void> {
  if (!settings.value) return;
  await apiPost('settings/set', {
    homepage: (settings.value.homepage || '').trim() || 'pidan://newtab',
    showBookmarksBar: !!settings.value.showBookmarksBar,
    enableExtensions: !!settings.value.enableExtensions,
    restoreTabs: !!settings.value.restoreTabs,
    sleepTabs: !!settings.value.sleepTabs,
    sleepMinutes: Number(sleepMinutes.value),
  });
  saved.value = true;
  setTimeout(() => (saved.value = false), 1200);
}

async function login(): Promise<void> {
  const name = accInput.value.trim();
  if (!name) return;
  const res = await apiPost<{ ok: boolean }>('sync/login', { name });
  if (res && res.ok) await loadAccount();
}

async function logout(): Promise<void> {
  await apiPost('sync/logout', {});
  await loadAccount();
}

onMounted(async () => {
  settings.value = await apiGet<Settings>('settings');
  about.value = await apiGet<AboutInfo>('about');
  sleepMinutes.value = String(
    settings.value.sleepMinutes === 0 ? 0 : settings.value.sleepMinutes || 5,
  );
  await loadAccount();
});
</script>

<template>
  <div v-if="settings" class="wrap">
    <div class="head">
      <div>
        <h1>设置</h1>
        <p class="hint">常用开关放在这一页，其余的点进去改</p>
      </div>
    </div>

    <div class="section">
      <h2>功能入口</h2>
      <div class="nav-grid">
        <div v-for="card in NAV" :key="card.go" class="ncard" @click="go(card.go)">
          <div class="nico"><img :src="`/icon/${card.icon}`" alt="" /></div>
          <div class="ntxt">
            <b>{{ card.title }}</b>
            <span v-if="card.ver">版本 {{ about?.app }} · Electron {{ about?.electron }}</span>
            <span v-else>{{ card.desc }}</span>
          </div>
        </div>
      </div>
    </div>

    <div class="section">
      <h2>基础</h2>
      <div class="card">
        <div class="row">
          <div class="grow">
            <div class="name">主页</div>
            <div class="meta">点主页按钮、开新窗口时打开</div>
          </div>
          <input v-model="settings.homepage" class="field homepage-field" />
        </div>
        <div class="row">
          <div class="grow">
            <div class="name">显示书签栏</div>
            <div class="meta">Ctrl+Shift+B 也可以切换</div>
          </div>
          <button
            class="switch"
            :class="{ on: settings.showBookmarksBar }"
            @click="toggle('showBookmarksBar')"
          ></button>
        </div>
        <div class="row">
          <div class="grow">
            <div class="name">启用扩展</div>
            <div class="meta">下次启动时加载 userData/extensions 里的扩展</div>
          </div>
          <button
            class="switch"
            :class="{ on: settings.enableExtensions }"
            @click="toggle('enableExtensions')"
          ></button>
        </div>
        <div class="row">
          <div class="grow">
            <div class="name">恢复上次的标签页</div>
            <div class="meta">关掉窗口前开着什么，下次就还开着</div>
          </div>
          <button
            class="switch"
            :class="{ on: settings.restoreTabs }"
            @click="toggle('restoreTabs')"
          ></button>
        </div>
      </div>
    </div>

    <div class="section">
      <h2>省电</h2>
      <div class="card">
        <div class="row">
          <div class="grow">
            <div class="name">标签自动休眠</div>
            <div class="meta">非活动标签待够时间就卸掉渲染进程，切回来自动重新加载</div>
          </div>
          <button
            class="switch"
            :class="{ on: settings.sleepTabs }"
            @click="toggle('sleepTabs')"
          ></button>
        </div>
        <div class="row">
          <div class="grow">
            <div class="name">休眠等待时间</div>
            <div class="meta">播着声音的标签不会休眠</div>
          </div>
          <select v-model="sleepMinutes" class="field sleep-field">
            <option value="1">1 分钟</option>
            <option value="5">5 分钟</option>
            <option value="15">15 分钟</option>
            <option value="30">30 分钟</option>
            <option value="0">从不休眠</option>
          </select>
        </div>
      </div>
    </div>

    <div class="section">
      <h2>账户与同步</h2>
      <div class="card">
        <div class="row">
          <div class="grow">
            <div class="name">{{ sync?.user ? sync.user.name : '未登录' }}</div>
            <div class="meta">
              {{
                sync?.note ||
                (sync?.cloud ? '云同步' : '本机账户：数据只存在这台电脑，云同步未开启')
              }}
            </div>
          </div>
          <input
            v-if="!sync?.user"
            v-model="accInput"
            class="field account-field"
            placeholder="起个昵称"
          />
          <button v-if="!sync?.user" class="btn" @click="login">登录</button>
          <button v-else class="btn ghost" @click="logout">退出</button>
        </div>
      </div>
      <div class="note note-spaced">
        现在是 <b>LocalSync</b>：昵称、书签同步逻辑都在本机跑，接口形状和云端一模一样。以后要换成
        Cloudflare Workers，只需在 <code>src/main/sync/</code> 里换上 CloudSync 实现，不用动界面。
      </div>
    </div>

    <div class="section">
      <h2>保存</h2>
      <div class="actions actions-flush">
        <button class="btn primary" @click="save">{{ saved ? '已保存' : '保存设置' }}</button>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../../styles/page' as page;

@include page.shared;
.homepage-field {
  width: 240px;
}
.sleep-field {
  width: 130px;
}
.account-field {
  width: 150px;
}
.note-spaced {
  margin-top: 12px;
}
.actions-flush {
  padding: 0;
}
</style>

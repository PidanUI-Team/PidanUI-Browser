<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import UiSelect from '@/components/UiSelect.vue';
import { apiGet, apiPost } from '@/composables/useApi';
import { alertDialog, promptDialog } from '@/composables/useDialog';
import { letterOf } from '@/composables/format';
import type { Settings, Theme } from '@shared/types';

const CN = reactive<Record<string, string>>({
  baidu: '百度',
  bing: 'Bing',
  google: 'Google',
  sogou: '搜狗',
});
const engines = reactive<Record<string, string>>({});
const removed: string[] = [];
const current = ref('baidu');
const nId = ref('');
const nName = ref('');
const nTpl = ref('');
const saved = ref(false);

const ids = computed(() => Object.keys(engines));
const nameOf = (id: string) => CN[id] || id;
const engineOptions = computed(() => ids.value.map((id) => ({ label: nameOf(id), value: id })));

async function setDefault(id: string): Promise<void> {
  current.value = id;
}

async function edit(id: string): Promise<void> {
  const next = await promptDialog(nameOf(id) + ' 的搜索地址', engines[id], '修改搜索地址');
  if (!next) return;
  engines[id] = String(next).trim();
}

async function del(id: string): Promise<void> {
  if (Object.keys(engines).length <= 1) {
    await alertDialog('至少留一个引擎');
    return;
  }
  delete engines[id];
  removed.push(id);
  if (current.value === id) current.value = Object.keys(engines)[0];
}

function add(): void {
  const id = nId.value
    .trim()
    .replace(/[^a-z0-9_-]/gi, '')
    .toLowerCase();
  const tpl = nTpl.value.trim();
  if (!id || !tpl) {
    alertDialog('标识和地址都要填');
    return;
  }
  if (engines[id]) {
    alertDialog('这个标识已经存在了');
    return;
  }
  engines[id] = tpl;
  CN[id] = nName.value.trim() || id;
  nId.value = '';
  nName.value = '';
  nTpl.value = '';
}

async function save(): Promise<void> {
  // 删掉的引擎写空串，settings 合并时会被覆盖，这里直接给空模板兜底
  for (const id of removed) engines[id] = '';
  const clean: Record<string, string> = {};
  for (const k in engines) if (engines[k]) clean[k] = engines[k];
  await apiPost('engines/set', { engines: clean });
  await apiPost('settings/set', { searchEngine: current.value });
  saved.value = true;
  setTimeout(() => (saved.value = false), 1200);
}

onMounted(async () => {
  const [theme, st] = await Promise.all([apiGet<Theme>('theme'), apiGet<Settings>('settings')]);
  Object.assign(engines, (theme.search && theme.search.engines) || {});
  current.value = st.searchEngine || (theme.search && theme.search.engine) || 'baidu';
  if (!engines[current.value]) current.value = Object.keys(engines)[0] || 'baidu';
});
</script>

<template>
  <div class="wrap">
    <div class="crumb"><a href="pidan://settings/">← 设置</a><span>搜索引擎</span></div>

    <div class="head">
      <div>
        <h1>搜索引擎</h1>
        <p class="hint">地址栏里输入的不是网址时，用默认引擎去搜</p>
      </div>
      <button class="btn primary" @click="save">{{ saved ? '已保存' : '保存' }}</button>
    </div>

    <div class="section">
      <h2>默认引擎</h2>
      <div class="card">
        <div class="row">
          <div class="grow">
            <div class="name">地址栏搜索使用</div>
            <div class="meta">也可以点下面列表里的「设为默认」</div>
          </div>
          <UiSelect v-model="current" :options="engineOptions" />
        </div>
      </div>
    </div>

    <div class="section">
      <h2>
        引擎列表 <span class="tag">{{ ids.length }} 个</span>
      </h2>
      <div class="card">
        <div v-if="!ids.length" class="empty">一个引擎都没有，地址栏只能开网址</div>
        <div v-for="id in ids" :key="id" class="item">
          <div class="ico">{{ letterOf(id) }}</div>
          <div class="grow">
            <div class="name">
              {{ nameOf(id) }} <span v-if="id === current" class="tag ok">默认</span>
            </div>
            <div class="meta">{{ engines[id] }}</div>
          </div>
          <button class="btn sm" @click="setDefault(id)">设为默认</button>
          <button class="btn sm" @click="edit(id)">改地址</button>
          <button class="btn sm" @click="del(id)">删除</button>
        </div>
      </div>
      <div class="note note-spaced">
        模板里的 <b>%s</b> 会被替换成搜索词。比如 <code>https://www.bing.com/search?q=%s</code>。
        支持 <code>{query}</code> 写法但推荐用 %s。
      </div>
    </div>

    <div class="section">
      <h2>添加引擎</h2>
      <div class="card">
        <div class="formgrid">
          <label>标识</label
          ><input v-model="nId" class="field" placeholder="英文小写，例如 duckduckgo" />
          <label>名称</label
          ><input v-model="nName" class="field" placeholder="显示名，例如 DuckDuckGo" />
          <label>搜索地址</label
          ><input v-model="nTpl" class="field" placeholder="https://duckduckgo.com/?q=%s" />
        </div>
        <div class="actions">
          <button class="btn primary" @click="add">添加</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../../styles/page' as page;

@include page.shared;
.note-spaced {
  margin-top: 12px;
}
</style>

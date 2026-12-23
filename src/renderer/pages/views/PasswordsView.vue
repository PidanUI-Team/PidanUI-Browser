<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { UiIcon } from '@/icons';
import { apiGet, apiPost } from '@/composables/useApi';
import { alertDialog, confirmDialog, promptDialog } from '@/composables/useDialog';
import { letterOf } from '@/composables/format';
import type { VaultEntry, VaultStatus } from '@shared/types';

const mode = ref<'create' | 'unlock' | 'list'>('create');
const unlockMeta = ref('');
const items = ref<VaultEntry[]>([]);
const editingId = ref<string | null>(null);
const formVisible = ref(false);
const newMaster = ref('');
const newMaster2 = ref('');
const master = ref('');
const copiedId = ref<string | null>(null);
const revealed = reactive<Record<string, string | undefined>>({});
const form = reactive({ site: '', url: '', user: '', pass: '', note: '' });

async function boot(): Promise<void> {
  const st = await apiGet<VaultStatus>('vault/status');
  if (!st.exists) {
    mode.value = 'create';
    return;
  }
  if (!st.unlocked) {
    unlockMeta.value = st.encrypted ? '已用系统凭据保护（' + st.count + ' 条）' : '未启用系统加密';
    mode.value = 'unlock';
    return;
  }
  mode.value = 'list';
  await renderList();
}

async function renderList(): Promise<void> {
  const res = await apiGet<{ items: VaultEntry[] }>('vault/list');
  items.value = res.items || [];
}

async function createVault(): Promise<void> {
  if (newMaster.value !== newMaster2.value) {
    await alertDialog('两次输入不一致');
    return;
  }
  const res = await apiPost<{ ok: boolean; error?: string }>('vault/create', {
    master: newMaster.value,
  });
  if (!res.ok) {
    await alertDialog(res.error || '创建失败');
    return;
  }
  await apiPost('vault/unlock', { master: newMaster.value });
  newMaster.value = '';
  newMaster2.value = '';
  await boot();
}

async function unlockVault(): Promise<void> {
  const res = await apiPost<{ ok: boolean; error?: string }>('vault/unlock', {
    master: master.value,
  });
  if (!res.ok) {
    await alertDialog(res.error || '解锁失败');
    return;
  }
  master.value = '';
  await boot();
}

async function lockVault(): Promise<void> {
  await apiPost('vault/lock', {});
  formVisible.value = false;
  await boot();
}

async function copyPass(it: VaultEntry): Promise<void> {
  await apiPost('vault/reveal', { id: it.id, copy: true });
  copiedId.value = it.id;
  setTimeout(() => {
    if (copiedId.value === it.id) copiedId.value = null;
  }, 1000);
}

async function peek(it: VaultEntry): Promise<void> {
  if (revealed[it.id] !== undefined) {
    revealed[it.id] = undefined;
    return;
  }
  const res = await apiPost<{ pass?: string }>('vault/reveal', { id: it.id });
  revealed[it.id] = res.pass || '(空)';
}

function openForm(it?: VaultEntry): void {
  editingId.value = it ? it.id : null;
  form.site = it ? it.site || '' : '';
  form.url = it ? it.url || '' : '';
  form.user = it ? it.user || '' : '';
  form.pass = '';
  form.note = it ? it.note || '' : '';
  formVisible.value = true;
}

async function saveForm(): Promise<void> {
  const res = await apiPost<{ ok: boolean; error?: string }>('vault/save', {
    id: editingId.value,
    site: form.site,
    url: form.url,
    user: form.user,
    pass: form.pass,
    note: form.note,
  });
  if (!res.ok) {
    await alertDialog(res.error || '保存失败');
    return;
  }
  formVisible.value = false;
  await renderList();
}

async function del(it: VaultEntry): Promise<void> {
  await apiPost('vault/remove', { id: it.id });
  await renderList();
}

async function changeMaster(): Promise<void> {
  const old = await promptDialog('当前主密码', '', '修改主密码');
  if (old === null) return;
  const next = await promptDialog('新主密码（至少 6 位）', '', '修改主密码');
  if (!next) return;
  const res = await apiPost<{ ok: boolean; error?: string }>('vault/master', { old, next });
  if (!res.ok) {
    await alertDialog(res.error || '修改失败');
    return;
  }
  await alertDialog('主密码已经改好了');
}

async function destroyVault(): Promise<void> {
  const ok = await confirmDialog('确定销毁密码库？所有条目都会消失，不可恢复。', '销毁密码库');
  if (!ok) return;
  const st = await apiGet<VaultStatus>('vault/status');
  if (st.unlocked) await apiPost('vault/lock', {});
  await apiPost('privacy/clear', { kinds: ['vault'] });
  await boot();
}

onMounted(boot);
</script>

<template>
  <div class="wrap">
    <div class="crumb"><a href="pidan://settings/">← 设置</a><span>密码库</span></div>

    <div class="head">
      <div>
        <h1>密码库</h1>
        <p class="hint">本地加密，主密码不上传，忘了就真的打不开</p>
      </div>
      <div v-if="mode === 'list'" class="head-actions">
        <button class="btn" @click="lockVault">锁定</button>
        <button class="btn primary" @click="openForm()">新增条目</button>
      </div>
    </div>

    <div class="note">
      主密码经 PBKDF2-SHA256（15 万次）派生出密钥，每条记录用 AES-256-GCM 加密后写进
      <code>vault.bin</code>，文件外面再套一层系统凭据加密（Windows 上是
      DPAPI），是这台电脑上的这个用户才能解开。
      <b>忘记主密码 = 数据无法恢复</b>，这是零知识方案的代价。
    </div>

    <!-- 未创建 -->
    <div v-if="mode === 'create'" class="section">
      <h2>第一次使用</h2>
      <div class="card">
        <div class="lockpad">
          <div class="big"><img class="egg-icon" src="/icon/egg" alt="" /></div>
          <div class="grow">
            <div class="name">给密码库设一个主密码</div>
            <div class="meta">至少 6 位，建议长一点</div>
          </div>
          <input
            v-model="newMaster"
            class="field master-field"
            type="password"
            placeholder="主密码"
          />
          <input
            v-model="newMaster2"
            class="field master-field"
            type="password"
            placeholder="再输一次"
            @keydown.enter="createVault"
          />
          <button class="btn primary" @click="createVault">创建</button>
        </div>
      </div>
    </div>

    <!-- 未解锁 -->
    <div v-if="mode === 'unlock'" class="section">
      <h2>已上锁</h2>
      <div class="card">
        <div class="lockpad">
          <div class="big">
            <UiIcon plate class="lock-icon" icon="lucide:lock" :width="34" :height="34" />
          </div>
          <div class="grow">
            <div class="name">输入主密码解锁</div>
            <div class="meta">{{ unlockMeta }}</div>
          </div>
          <input
            v-model="master"
            class="field unlock-field"
            type="password"
            placeholder="主密码"
            @keydown.enter="unlockVault"
          />
          <button class="btn primary" @click="unlockVault">解锁</button>
        </div>
      </div>
    </div>

    <!-- 已解锁 -->
    <div v-if="mode === 'list'" class="section">
      <h2>
        条目 <span class="tag">{{ items.length }} 条</span>
      </h2>
      <div class="card pwlist">
        <div v-if="!items.length" class="empty">还没有条目，点右上角「新增条目」</div>
        <div v-for="it in items" :key="it.id" class="item">
          <div class="ico">{{ letterOf(it.site) }}</div>
          <div class="grow">
            <div class="name">{{ it.site }}</div>
            <div class="meta">{{ it.user || '没有账号' }}{{ it.url ? ' · ' + it.url : '' }}</div>
          </div>
          <span class="pwmask">{{ revealed[it.id] ?? '••••••' }}</span>
          <button class="btn sm" @click="copyPass(it)">
            {{ copiedId === it.id ? '已复制' : '复制' }}
          </button>
          <button class="btn sm" @click="peek(it)">查看</button>
          <button class="btn sm" @click="openForm(it)">编辑</button>
          <button class="btn sm" @click="del(it)">删除</button>
        </div>
      </div>
    </div>

    <!-- 编辑表单 -->
    <div v-if="formVisible && mode === 'list'" class="section">
      <h2>{{ editingId ? '编辑条目' : '新增条目' }}</h2>
      <div class="card">
        <div class="formgrid">
          <label>站点</label><input v-model="form.site" class="field" placeholder="例如 淘宝" />
          <label>网址</label
          ><input v-model="form.url" class="field" placeholder="https://www.taobao.com" />
          <label>账号</label
          ><input v-model="form.user" class="field" placeholder="手机号 / 邮箱 / 用户名" />
          <label>密码</label
          ><input
            v-model="form.pass"
            class="field"
            type="password"
            :placeholder="editingId ? '留空表示不改' : '密码'"
          />
          <label>备注</label><input v-model="form.note" class="field" placeholder="可选" />
        </div>
        <div class="actions">
          <button class="btn ghost" @click="formVisible = false">取消</button>
          <button class="btn primary" @click="saveForm">保存</button>
        </div>
      </div>
    </div>

    <div class="section">
      <h2>维护</h2>
      <div class="card">
        <div class="row">
          <div class="grow">
            <div class="name">修改主密码</div>
            <div class="meta">会用新主密码重新加密整个库</div>
          </div>
          <button v-if="mode === 'list'" class="btn" @click="changeMaster">修改</button>
        </div>
        <div class="row">
          <div class="grow">
            <div class="name">销毁密码库</div>
            <div class="meta">删掉 vault.bin，不可恢复</div>
          </div>
          <button class="btn" @click="destroyVault">销毁</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../../styles/page' as page;

@include page.shared;
.lockpad {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 22px 18px;

  .big {
    font-size: 34px;
    line-height: 1;

    .egg-icon {
      width: 38px;
      height: 38px;
    }
    .lock-icon {
      width: 34px;
      height: 34px;
    }
  }
}
.master-field {
  width: 200px;
}
.unlock-field {
  width: 220px;
}
.pwlist .item {
  cursor: default;
}
.pwmask {
  color: var(--text-dim);
  font-family: 'Consolas', monospace;
  letter-spacing: 2px;
}
</style>

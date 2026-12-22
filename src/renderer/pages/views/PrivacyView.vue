<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { apiGet, apiPost } from '@/composables/useApi';
import { confirmDialog } from '@/composables/useDialog';
import { fmtDay, fmtSize, fmtTime, letterOf } from '@/composables/format';
import type { PermissionLogItem, PrivacyStats } from '@shared/types';

const PERM_CN: Record<string, string> = {
  media: '摄像头 / 麦克风',
  geolocation: '定位',
  notifications: '通知',
  midi: 'MIDI',
  midiSysex: 'MIDI 系统专用',
  pointerLock: '指针锁定',
  fullscreen: '全屏',
  openExternal: '打开外部应用',
  clipboardRead: '读取剪贴板',
  'clipboard-sanitized-write': '写入剪贴板',
  'display-capture': '屏幕共享',
  serial: '串口',
  hid: 'HID 设备',
  usb: 'USB 设备',
  'idle-detection': '空闲检测',
  'accessibility-events': '无障碍事件',
  'window-management': '窗口管理',
  unknown: '未知权限',
};

const stats = ref<PrivacyStats>({
  cache: 0,
  history: 0,
  downloads: 0,
  vault: { exists: false, unlocked: false, count: 0, encrypted: false },
});
const rules = ref<Record<string, Record<string, boolean>>>({});
const log = ref<PermissionLogItem[]>([]);
const checks = reactive<Record<string, boolean>>({
  cache: true,
  cookies: false,
  storage: false,
  history: false,
  downloads: false,
});
const clearLabel = ref('立即清除');

interface RuleRow {
  origin: string;
  permission: string;
  allowed: boolean;
}

const ruleRows = computed<RuleRow[]>(() => {
  const out: RuleRow[] = [];
  for (const origin of Object.keys(rules.value)) {
    const perms = rules.value[origin];
    for (const permission of Object.keys(perms))
      out.push({ origin, permission, allowed: perms[permission] });
  }
  return out;
});

async function load(): Promise<void> {
  stats.value = await apiGet<PrivacyStats>('privacy/stats');
  const p = await apiGet<{
    allowed: string[];
    log: PermissionLogItem[];
    rules: Record<string, Record<string, boolean>>;
  }>('privacy/permissions');
  rules.value = p.rules || {};
  log.value = p.log || [];
}

async function flip(row: RuleRow): Promise<void> {
  await apiPost('privacy/rule', {
    origin: row.origin,
    permission: row.permission,
    allowed: !row.allowed,
  });
  await load();
}

async function removeRule(row: RuleRow): Promise<void> {
  await apiPost('privacy/rule', { origin: row.origin, permission: row.permission, allowed: null });
  await load();
}

async function clearData(): Promise<void> {
  const kinds = Object.keys(checks).filter((k) => checks[k]);
  if (!kinds.length) return;
  if (kinds.includes('cookies')) {
    const ok = await confirmDialog('清 Cookie 会让所有网站退出登录，继续？', '清除浏览数据');
    if (!ok) return;
  }
  const res = await apiPost<{ done: string[] }>('privacy/clear', { kinds });
  clearLabel.value = '已清除 ' + (res.done || []).length + ' 项';
  setTimeout(() => (clearLabel.value = '立即清除'), 1400);
  await load();
}

onMounted(load);
</script>

<template>
  <div class="wrap">
    <div class="crumb"><a href="pidan://settings/">← 设置</a><span>隐私与安全</span></div>

    <div class="head">
      <div>
        <h1>隐私与安全</h1>
        <p class="hint">谁想用摄像头、麦克风、位置，都要过这一关</p>
      </div>
      <button class="btn" @click="load">刷新</button>
    </div>

    <div class="section">
      <h2>概览</h2>
      <div class="grid3">
        <div class="stat">
          <b>{{ fmtSize(stats.cache) }}</b><span>缓存占用</span>
        </div>
        <div class="stat">
          <b>{{ stats.history }}</b><span>历史记录</span>
        </div>
        <div class="stat">
          <b>{{ stats.downloads }}</b><span>下载记录</span>
        </div>
      </div>
    </div>

    <div class="section">
      <h2>清除浏览数据</h2>
      <div class="card">
        <label class="checkrow">
          <input v-model="checks.cache" type="checkbox" />
          <span class="grow">缓存的图片和文件</span
          ><span class="tag">{{ fmtSize(stats.cache) }}</span>
        </label>
        <label class="checkrow">
          <input v-model="checks.cookies" type="checkbox" />
          <span class="grow">Cookie 与登录状态</span
          ><span class="tag no">会让所有网站退出登录</span>
        </label>
        <label class="checkrow">
          <input v-model="checks.storage" type="checkbox" />
          <span class="grow">网站本地数据</span><span class="tag">localStorage / IndexedDB</span>
        </label>
        <label class="checkrow">
          <input v-model="checks.history" type="checkbox" />
          <span class="grow">浏览历史</span><span class="tag">书签不受影响</span>
        </label>
        <label class="checkrow">
          <input v-model="checks.downloads" type="checkbox" />
          <span class="grow">下载记录</span><span class="tag">已下载的文件不删</span>
        </label>
      </div>
      <div class="actions clear-actions">
        <button class="btn primary" @click="clearData">{{ clearLabel }}</button>
      </div>
    </div>

    <div class="section">
      <h2>站点权限规则</h2>
      <div class="note">
        默认放行的只有：全屏、指针锁定、剪贴板写入、无障碍事件。摄像头、麦克风、定位、通知、MIDI、串口等一律拒绝。
        下面可以给具体站点单独放行或封禁，优先于默认值。
      </div>
      <div class="card">
        <div v-if="!ruleRows.length" class="empty">还没有自定义规则，全部走默认</div>
        <div v-for="row in ruleRows" :key="row.origin + row.permission" class="item">
          <div class="ico">{{ letterOf(row.origin.replace(/^https?:\/\//, '')) }}</div>
          <div class="grow">
            <div class="name">{{ row.origin }}</div>
            <div class="meta">{{ PERM_CN[row.permission] || row.permission }}</div>
          </div>
          <span class="tag" :class="row.allowed ? 'ok' : 'no'">{{
            row.allowed ? '放行' : '拒绝'
          }}</span>
          <button class="btn sm" @click="flip(row)">改为{{ row.allowed ? '拒绝' : '放行' }}</button>
          <button class="btn sm" @click="removeRule(row)">删除</button>
        </div>
      </div>
    </div>

    <div class="section">
      <h2>最近的权限请求</h2>
      <div class="card">
        <div v-if="!log.length" class="empty">还没有网站申请过权限</div>
        <div v-for="(it, i) in log" :key="i" class="item">
          <div class="ico">{{ letterOf(it.origin.replace(/^https?:\/\//, '')) }}</div>
          <div class="grow">
            <div class="name">{{ PERM_CN[it.permission] || it.permission }}</div>
            <div class="meta">{{ it.origin }} · {{ fmtDay(it.at) }} {{ fmtTime(it.at) }}</div>
          </div>
          <span class="tag" :class="it.allowed ? 'ok' : 'no'">{{
            it.allowed ? '已允许' : '已拒绝'
          }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../../styles/page' as page;

@include page.shared;
.grid3 {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.stat {
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: var(--surface);

  b {
    display: block;
    font-size: 19px;
    font-weight: 600;
    letter-spacing: 0.4px;
  }

  span {
    display: block;
    margin-top: 3px;
    color: var(--text-dim);
    font-size: 11.5px;
  }
}
.clear-actions {
  padding-top: 12px;
}
</style>

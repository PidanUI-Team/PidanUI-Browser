<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import type { CSSProperties } from 'vue';

const props = withDefaults(defineProps<{ mascotId?: string }>(), { mascotId: 'egg-d' });

const MASCOT_LINES = [
  '嗨！今天也来逛逛？',
  '我在这儿，页面就在～',
  '点点我，我会跳的！',
  '要不要去蛋仔岛看看？',
  '别急，慢慢来～',
  '我在充电，等我一下',
  '找到想去的网站了吗？',
];

const boxRef = ref<HTMLElement | null>(null);
const idleSrc = computed(() => `/asset/mascot/${props.mascotId}.webp`);
const imgSrc = ref(idleSrc.value);
const actClass = ref('');
const bye = ref(false);
const say = ref('');
const sayOn = ref(false);
const sayBelow = ref(false);
const frames = ref<string[]>([]);
const playing = ref(false);
let busy = false;

watch(idleSrc, (src) => {
  if (!playing.value) imgSrc.value = src;
});

// 有序列帧就自动播帧；没有就走 CSS 动作 + 星星 + 说话气泡
function probeFrames(id: string, index = 0): void {
  if (index >= 40) return;
  const url = `/asset/mascot/anim/${id}/${index}.webp`;
  const img = new Image();
  img.onload = () => {
    frames.value = [...frames.value, url];
    probeFrames(id, index + 1);
  };
  img.onerror = () => {
    /* 连续帧结束 */
  };
  img.src = url;
}

onMounted(() => probeFrames(props.mascotId));

function sparkStyle(i: number): CSSProperties {
  const ang = (-140 + i * 26) * (Math.PI / 180);
  const r = 46 + (i % 3) * 14;
  return {
    left: '50%',
    top: '46%',
    '--tx': Math.cos(ang) * r + 'px',
    '--ty': Math.sin(ang) * r + 'px',
    animationDelay: i * 24 + 'ms',
  } as CSSProperties;
}

function playFrames(list: string[], fps = 14, done?: () => void): void {
  let i = 0;
  const step = 1000 / fps;
  playing.value = true;
  const tick = () => {
    imgSrc.value = list[i];
    i += 1;
    if (i < list.length) setTimeout(tick, step);
    else {
      playing.value = false;
      done?.();
    }
  };
  tick();
}

async function onClick(): Promise<void> {
  if (busy || bye.value) return;
  busy = true;
  // 两种动作随机：原地弹跳 / 转一圈
  const next = Math.random() < 0.5 ? 'act' : 'act2';
  actClass.value = '';
  await nextTick();
  requestAnimationFrame(() => {
    actClass.value = next;
  });
  say.value = MASCOT_LINES[Math.floor(Math.random() * MASCOT_LINES.length)];
  const boxTop = boxRef.value?.getBoundingClientRect().top ?? 200;
  sayBelow.value = boxTop < 52;
  sayOn.value = false;
  await nextTick();
  requestAnimationFrame(() => {
    sayOn.value = true;
  });

  if (frames.value.length > 2) {
    const idle = idleSrc.value;
    playFrames(frames.value, 14, () => {
      imgSrc.value = idle;
    });
  }

  setTimeout(() => {
    actClass.value = '';
    busy = false;
  }, 900);
}

function leave(): void {
  bye.value = true;
}

defineExpose({ leave });
</script>

<template>
  <div ref="boxRef" class="mascot" :class="[actClass, { bye }]" title="点我一下" @click="onClick">
    <div class="mascot-float">
      <img :src="imgSrc" alt="" />
    </div>
    <div class="mascot-say" :class="{ on: sayOn, below: sayBelow }">{{ say }}</div>
    <div class="sparkles">
      <i v-for="i in 7" :key="i" :style="sparkStyle(i - 1)"></i>
    </div>
  </div>
</template>

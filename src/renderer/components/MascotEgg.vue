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

<style lang="scss" scoped>
.mascot {
  position: relative;
  display: grid;
  width: 136px;
  height: 136px;
  margin: 0 auto 12px;
  place-items: center;
  cursor: pointer;
  transform-origin: 50% 92%;
  transition: transform 220ms cubic-bezier(0.22, 1.4, 0.36, 1);
  user-select: none;

  &:hover {
    transform: translateY(-9px) scale(1.04);

    img {
      filter: drop-shadow(0 18px 26px rgba(196, 150, 0, 0.3));
    }
  }

  &.act {
    animation: mascot-act 720ms cubic-bezier(0.3, 0.9, 0.3, 1) both;
  }

  &.act2 {
    animation: mascot-spin 860ms cubic-bezier(0.34, 1.2, 0.4, 1) both;
  }

  &.bye {
    animation: none;

    img {
      animation: mascot-out 400ms cubic-bezier(0.55, 0, 0.9, 0.4) both;
    }
  }
}

.mascot-float {
  display: grid;
  width: 100%;
  height: 100%;
  place-items: center;
  transform-origin: 50% 92%;
  animation: mascot-idle 3.8s ease-in-out 1s infinite;
}

.mascot:hover .mascot-float {
  animation-play-state: paused;
}

.mascot img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: drop-shadow(0 12px 20px rgba(196, 150, 0, 0.24));
  animation: mascot-in 880ms cubic-bezier(0.22, 1.5, 0.36, 1) both;
}

.mascot-say {
  position: absolute;
  bottom: calc(100% - 6px);
  left: 50%;
  padding: 7px 13px;
  border: 1px solid rgba(230, 200, 120, 0.7);
  border-radius: 16px;
  background: #fffdf5;
  box-shadow: 0 8px 20px rgba(196, 150, 0, 0.2);
  color: var(--text);
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transform: translate(-50%, 8px) scale(0.86);

  &::after {
    position: absolute;
    bottom: -5px;
    left: 50%;
    width: 9px;
    height: 9px;
    margin-left: -4px;
    border-right: 1px solid rgba(230, 200, 120, 0.7);
    border-bottom: 1px solid rgba(230, 200, 120, 0.7);
    background: #fffdf5;
    content: '';
    transform: rotate(45deg);
  }

  &.on {
    animation: say-pop 1.8s cubic-bezier(0.22, 1.4, 0.36, 1) both;
  }

  &.below {
    top: calc(100% - 8px);
    bottom: auto;

    &::after {
      top: -5px;
      bottom: auto;
      border: 0;
      border-top: 1px solid rgba(230, 200, 120, 0.7);
      border-left: 1px solid rgba(230, 200, 120, 0.7);
    }
  }
}

.sparkles {
  position: absolute;
  inset: 0;
  pointer-events: none;

  i {
    position: absolute;
    width: 7px;
    height: 7px;
    margin: -3px 0 0 -3px;
    border-radius: 50%;
    background: radial-gradient(circle at 30% 30%, #fff6cc, #ffc94a);
    opacity: 0;
  }
}

.mascot.act .sparkles i {
  animation: spark-out 720ms ease-out both;
}

@keyframes mascot-in {
  0% {
    opacity: 0;
    transform: translateY(-52px) scale(0.7) rotate(-12deg);
  }
  44% {
    opacity: 1;
    transform: translateY(2px) scale(1.1, 0.88) rotate(4deg);
  }
  62% {
    transform: translateY(-12px) scale(0.95, 1.07) rotate(-3deg);
  }
  78% {
    transform: translateY(1px) scale(1.04, 0.96) rotate(1.5deg);
  }
  100% {
    transform: none;
  }
}

@keyframes mascot-idle {
  0%,
  100% {
    transform: translateY(0) rotate(-1.2deg);
  }
  50% {
    transform: translateY(-7px) rotate(1.2deg);
  }
}

@keyframes mascot-act {
  0% {
    transform: translateY(0) scale(1) rotate(0);
  }
  14% {
    transform: translateY(3px) scale(1.09, 0.9) rotate(-2deg);
  }
  40% {
    transform: translateY(-30px) scale(0.94, 1.08) rotate(-7deg);
  }
  58% {
    transform: translateY(-8px) scale(1.05, 0.95) rotate(6deg);
  }
  74% {
    transform: translateY(-2px) scale(0.99, 1.02) rotate(-3deg);
  }
  88% {
    transform: translateY(-1px) scale(1.01, 0.99) rotate(1deg);
  }
  100% {
    transform: none;
  }
}

@keyframes mascot-spin {
  0% {
    transform: none;
  }
  12% {
    transform: translateY(4px) scale(1.1, 0.88);
  }
  38% {
    transform: translateY(-26px) scale(0.96, 1.05) rotate(140deg);
  }
  62% {
    transform: translateY(-14px) rotate(320deg);
  }
  82% {
    transform: translateY(-2px) scale(1.04, 0.96) rotate(366deg);
  }
  100% {
    transform: none;
  }
}

@keyframes say-pop {
  0% {
    opacity: 0;
    transform: translate(-50%, 10px) scale(0.8);
  }
  14% {
    opacity: 1;
    transform: translate(-50%, -4px) scale(1.04);
  }
  24% {
    transform: translate(-50%, 0) scale(1);
  }
  82% {
    opacity: 1;
    transform: translate(-50%, 0) scale(1);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -6px) scale(0.96);
  }
}

@keyframes spark-out {
  0% {
    opacity: 0;
    transform: translate(0, 0) scale(0.4);
  }
  25% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: translate(var(--tx), var(--ty)) scale(1.15);
  }
}

@keyframes mascot-out {
  0% {
    opacity: 1;
    transform: none;
  }
  100% {
    opacity: 0;
    transform: translateY(-34px) scale(0.35) rotate(26deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .mascot,
  .mascot-float,
  .mascot img,
  .mascot-say,
  .mascot.act .sparkles i {
    animation: none !important;
  }
}
</style>

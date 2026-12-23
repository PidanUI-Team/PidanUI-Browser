<script setup lang="ts">
import { computed } from 'vue';
import { Icon } from '@iconify/vue';
import { shade } from '@/composables/format';
import { iconStyle, plateColor } from './plates';

const props = defineProps<{
  icon: string;
  plate?: boolean;
  plateSize?: number;
  width?: number | string;
  height?: number | string;
}>();

// 只有需要充当「功能入口图标」的位置传 plate；无色风格下整体退回普通 Lucide 线稿
const isPlate = computed(() => !!props.plate && iconStyle.value === 'color');

const plateStyle = computed<Record<string, string> | undefined>(() => {
  if (!isPlate.value) return undefined;
  const base = plateColor(props.icon);
  const size = props.plateSize || Number(props.width) || 16;
  const pad = Math.max(2, Math.round(size * 0.2));
  return {
    width: size + 'px',
    height: size + 'px',
    padding: pad + 'px',
    boxSizing: 'border-box',
    borderRadius: '50%',
    // border-radius 仍会把背景裁成圆形，但 svg 默认 overflow: hidden 会把描线一起按圆形裁掉；
    // 放开 overflow 让图标完整显示，背景的圆形裁剪交由 border-radius 自己处理
    overflow: 'visible',
    color: '#fff',
    background: `radial-gradient(circle at 32% 26%, rgba(255, 255, 255, 0.55) 0%, rgba(255, 255, 255, 0) 44%), linear-gradient(155deg, ${shade(base, 0.2)} 0%, ${base} 58%, ${shade(base, -0.18)} 100%)`,
    boxShadow:
      'inset 0 1px 1.5px rgba(255, 255, 255, 0.5), inset 0 -1px 1.5px rgba(0, 0, 0, 0.08), 0 1px 2px rgba(74, 63, 53, 0.18)',
  };
});
</script>

<template>
  <Icon
    :icon="icon"
    :width="width"
    :height="height"
    :class="{ 'icon-plate': isPlate }"
    :style="plateStyle"
  />
</template>

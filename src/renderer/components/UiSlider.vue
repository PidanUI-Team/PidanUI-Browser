<script setup lang="ts">
import { SliderRange, SliderRoot, SliderThumb, SliderTrack } from 'reka-ui';

const props = withDefaults(
  defineProps<{
    modelValue: number;
    min?: number;
    max?: number;
    step?: number;
  }>(),
  { min: 0, max: 100, step: 1 },
);
const emit = defineEmits<{ 'update:modelValue': [value: number] }>();

function onChange(values: number[] | null): void {
  const next = values && values.length ? values[0] : undefined;
  emit('update:modelValue', next === undefined ? props.modelValue : next);
}
</script>

<template>
  <SliderRoot
    class="rk-slider-root"
    :model-value="[props.modelValue]"
    :min="props.min"
    :max="props.max"
    :step="props.step"
    @update:model-value="onChange"
  >
    <SliderTrack class="rk-slider-track">
      <SliderRange class="rk-slider-range" />
    </SliderTrack>
    <SliderThumb class="rk-slider-thumb" />
  </SliderRoot>
</template>

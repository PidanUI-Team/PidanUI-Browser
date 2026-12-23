<script setup lang="ts">
import { SwitchRoot, SwitchThumb } from 'reka-ui';

defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();
</script>

<template>
  <SwitchRoot
    class="rk-switch"
    :model-value="modelValue"
    @update:model-value="emit('update:modelValue', $event === true)"
  >
    <SwitchThumb class="rk-switch-thumb" />
  </SwitchRoot>
</template>

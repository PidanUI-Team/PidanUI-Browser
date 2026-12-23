<script setup lang="ts">
import { CheckboxIndicator, CheckboxRoot } from 'reka-ui';
import { UiIcon } from '@/icons';

defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();
</script>

<template>
  <CheckboxRoot
    class="rk-checkbox"
    :model-value="modelValue"
    @update:model-value="emit('update:modelValue', $event === true)"
  >
    <CheckboxIndicator class="rk-checkbox-indicator">
      <UiIcon icon="lucide:check" :width="12" :height="12" />
    </CheckboxIndicator>
  </CheckboxRoot>
</template>

<script setup lang="ts">
import {
  SelectContent,
  SelectIcon,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectPortal,
  SelectRoot,
  SelectTrigger,
  SelectValue,
  SelectViewport,
} from 'reka-ui';
import { UiIcon } from '@/icons';

export interface SelectOption {
  label: string;
  value: string;
}

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  modelValue: string;
  options: SelectOption[];
  placeholder?: string;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

function onChange(value: unknown): void {
  emit('update:modelValue', String(value));
}
</script>

<template>
  <SelectRoot :model-value="props.modelValue" @update:model-value="onChange">
    <SelectTrigger v-bind="$attrs" class="field rk-select-trigger">
      <SelectValue :placeholder="props.placeholder" />
      <SelectIcon class="rk-select-icon">
        <UiIcon icon="lucide:chevron-down" :width="14" :height="14" />
      </SelectIcon>
    </SelectTrigger>
    <SelectPortal>
      <SelectContent class="rk-layer rk-select-content" position="popper" :side-offset="4">
        <SelectViewport class="rk-select-viewport">
          <SelectItem
            v-for="opt in props.options"
            :key="opt.value"
            :value="opt.value"
            class="rk-select-item"
          >
            <SelectItemText>{{ opt.label }}</SelectItemText>
            <SelectItemIndicator>
              <UiIcon icon="lucide:check" :width="14" :height="14" />
            </SelectItemIndicator>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>

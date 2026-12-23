<script setup lang="ts">
import { ref } from 'vue';
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui';

const props = defineProps<{ modelValue: string }>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const SWATCHES = [
  '#FFE168',
  '#F5C518',
  '#FFB6C1',
  '#FF9AA2',
  '#8FD3F4',
  '#7FC8F8',
  '#A8E6CF',
  '#7FD1AE',
  '#C4A2F5',
  '#F7A072',
  '#FFFDF5',
  '#4A3F35',
];

const open = ref(false);
const hex = ref(props.modelValue.toUpperCase());

function syncHex(): void {
  hex.value = props.modelValue.toUpperCase();
}

function pick(c: string): void {
  hex.value = c.toUpperCase();
  emit('update:modelValue', c.toLowerCase());
  open.value = false;
}

function applyHex(): void {
  const v = hex.value.trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) pick(v);
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger class="ucolor" @click="syncHex">
      <span class="ucolor-swatch" :style="{ background: modelValue }"></span>
      <span class="ucolor-hex">{{ modelValue.toUpperCase() }}</span>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent class="rk-layer rk-popover-content" align="end" :side-offset="6">
        <div class="ugrid">
          <button
            v-for="c in SWATCHES"
            :key="c"
            type="button"
            class="uswatch"
            :style="{ background: c }"
            @click="pick(c)"
          ></button>
        </div>
        <div class="uhexrow">
          <input v-model="hex" class="field" maxlength="7" @keydown.enter.prevent="applyHex" />
          <button type="button" class="btn sm primary" @click="applyHex">用这个</button>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style lang="scss" scoped>
.ucolor {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 10px 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--pill);
  background: var(--surface);
  cursor: pointer;
  transition: border-color 140ms ease;

  &:hover {
    border-color: var(--primary);
  }
}

.ucolor-swatch {
  width: 18px;
  height: 18px;
  border-radius: 7px;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--shadow) 12%, transparent);
}

.ucolor-hex {
  color: var(--text-dim);
  font-family: 'Consolas', monospace;
  font-size: 11.5px;
  letter-spacing: 0.4px;
}

.ugrid {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 6px;
  padding: 2px 2px 8px;
}

.uswatch {
  width: 100%;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 9px;
  aspect-ratio: 1;
  cursor: pointer;
  transition: border-color 120ms ease;

  &:hover {
    border-color: var(--primary-deep);
  }
}

.uhexrow {
  display: flex;
  gap: 6px;
  padding: 2px;

  .field {
    flex: 1;
    min-width: 0;
    font-family: 'Consolas', monospace;
  }
}
</style>

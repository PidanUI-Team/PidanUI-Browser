<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';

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
const wrapRef = ref<HTMLElement | null>(null);

function pick(c: string): void {
  hex.value = c.toUpperCase();
  emit('update:modelValue', c.toLowerCase());
  open.value = false;
}

function applyHex(): void {
  const v = hex.value.trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) pick(v);
}

function onDoc(e: MouseEvent): void {
  if (open.value && wrapRef.value && !wrapRef.value.contains(e.target as Node)) open.value = false;
}

function toggle(): void {
  hex.value = props.modelValue.toUpperCase();
  open.value = !open.value;
}

onMounted(() => document.addEventListener('mousedown', onDoc, true));
onBeforeUnmount(() => document.removeEventListener('mousedown', onDoc, true));
</script>

<template>
  <span ref="wrapRef" class="color-picker">
    <button type="button" class="ucolor" @click="toggle">
      <span class="ucolor-swatch" :style="{ background: modelValue }"></span>
      <span class="ucolor-hex">{{ modelValue.toUpperCase() }}</span>
    </button>
    <div v-if="open" class="umenu upop">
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
    </div>
  </span>
</template>

<style lang="scss" scoped>
@use '../styles/page' as page;

@include page.shared;
@include page.color-picker;

.color-picker {
  position: relative;
  display: inline-block;
}
</style>

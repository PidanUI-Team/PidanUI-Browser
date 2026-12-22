<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { closeDialog, dialogState } from '@/composables/useDialog';

const inputRef = ref<HTMLInputElement | null>(null);
const okRef = ref<HTMLButtonElement | null>(null);

function cancel(): void {
  if (!dialogState.cancel) {
    closeDialog(dialogState.input ? dialogState.value : true);
    return;
  }
  closeDialog(dialogState.input ? null : false);
}

function ok(): void {
  closeDialog(dialogState.input ? dialogState.value : true);
}

function onMaskClick(): void {
  if (dialogState.cancel) cancel();
}

watch(
  () => dialogState.open,
  async (open) => {
    if (!open) return;
    await nextTick();
    if (inputRef.value) {
      inputRef.value.focus();
      inputRef.value.select();
    } else {
      okRef.value?.focus();
    }
  },
);
</script>

<template>
  <div
    v-if="dialogState.open"
    class="uimask"
    @click.self="onMaskClick"
    @keydown.esc.stop.prevent="cancel"
  >
    <div
      class="uibox"
      role="dialog"
      aria-modal="true"
      tabindex="-1"
      @keydown.enter.prevent="ok"
      @keydown.esc.prevent="cancel"
    >
      <div class="uititle">{{ dialogState.title }}</div>
      <div class="uitext">{{ dialogState.text }}</div>
      <input
        v-if="dialogState.input"
        ref="inputRef"
        v-model="dialogState.value"
        class="field uinput"
        :type="dialogState.password ? 'password' : 'text'"
        :placeholder="dialogState.placeholder"
      />
      <div class="uifoot">
        <button v-if="dialogState.cancel" class="btn ghost" type="button" @click="cancel">
          {{ dialogState.cancelText }}
        </button>
        <button ref="okRef" class="btn primary" type="button" @click="ok">
          {{ dialogState.okText }}
        </button>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../styles/page' as page;

@include page.shared;
@include page.dialog;
</style>

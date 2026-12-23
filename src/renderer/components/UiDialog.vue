<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui';
import { closeDialog, dialogState } from '@/composables/useDialog';

const inputRef = ref<HTMLInputElement | null>(null);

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
    inputRef.value?.focus();
    inputRef.value?.select();
  },
);
</script>

<template>
  <DialogRoot :open="dialogState.open">
    <DialogPortal>
      <DialogOverlay class="rk-dialog-overlay" />
      <DialogContent
        class="rk-dialog-content"
        @escape-key-down.prevent="cancel"
        @pointer-down-outside.prevent="onMaskClick"
        @keydown.enter.prevent="ok"
      >
        <DialogTitle class="rk-dialog-title">{{ dialogState.title }}</DialogTitle>
        <DialogDescription v-if="dialogState.text" class="rk-dialog-desc">
          {{ dialogState.text }}
        </DialogDescription>
        <input
          v-if="dialogState.input"
          ref="inputRef"
          v-model="dialogState.value"
          class="field uinput"
          :type="dialogState.password ? 'password' : 'text'"
          :placeholder="dialogState.placeholder"
        />
        <div class="rk-dialog-footer">
          <button v-if="dialogState.cancel" class="btn ghost" type="button" @click="cancel">
            {{ dialogState.cancelText }}
          </button>
          <button class="btn primary" type="button" @click="ok">{{ dialogState.okText }}</button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style lang="scss" scoped>
.uinput {
  width: 100%;
  margin-top: 12px;
}
</style>

import { reactive } from 'vue';

// 内部页面里不用系统原生 alert/confirm/prompt，统一走自绘弹窗

export interface DialogOptions {
  title?: string;
  text?: string;
  input?: boolean;
  password?: boolean;
  value?: string;
  placeholder?: string;
  okText?: string;
  cancelText?: string;
  cancel?: boolean;
}

interface DialogState extends DialogOptions {
  open: boolean;
  resolve: ((value: any) => void) | null;
}

export const dialogState = reactive<DialogState>({
  open: false,
  title: '提示',
  text: '',
  input: false,
  password: false,
  value: '',
  placeholder: '',
  okText: '确定',
  cancelText: '取消',
  cancel: true,
  resolve: null,
});

export function dialog(opts: DialogOptions = {}): Promise<any> {
  return new Promise((resolve) => {
    dialogState.open = true;
    dialogState.title = opts.title || '提示';
    dialogState.text = opts.text || '';
    dialogState.input = !!opts.input;
    dialogState.password = !!opts.password;
    dialogState.value = opts.value || '';
    dialogState.placeholder = opts.placeholder || '';
    dialogState.okText = opts.okText || '确定';
    dialogState.cancelText = opts.cancelText || '取消';
    dialogState.cancel = opts.cancel !== false;
    dialogState.resolve = resolve;
  });
}

export function closeDialog(value: any): void {
  const resolve = dialogState.resolve;
  dialogState.open = false;
  dialogState.resolve = null;
  if (resolve) resolve(value);
}

export const alertDialog = (text: string, title = '提示') => dialog({ text, title, cancel: false });
export const confirmDialog = (text: string, title = '确认一下') =>
  dialog({ text, title, okText: '确定', cancelText: '取消' });
export const promptDialog = (text: string, value = '', title = '输入') =>
  dialog({ text, title, input: true, value, okText: '确定' });

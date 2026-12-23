import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import type { PanelPayload } from '@shared/types';

contextBridge.exposeInMainWorld('pidanPanel', {
  onItems: (fn: (payload: PanelPayload) => void) =>
    ipcRenderer.on('panel:items', (_event: IpcRendererEvent, payload: PanelPayload) => fn(payload)),
  pick: (index: number) => ipcRenderer.send('panel:pick', { index }),
  close: () => ipcRenderer.send('panel:close'),
  // 渲染并量完高度后回调主进程，主进程据此把窗口一次性摆到最终尺寸再显示
  rendered: (height: number, seq?: number) => ipcRenderer.send('panel:rendered', { height, seq }),
});

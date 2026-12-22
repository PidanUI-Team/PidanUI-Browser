import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import type { PanelPayload } from '@shared/types';

contextBridge.exposeInMainWorld('pidanPanel', {
  onItems: (fn: (payload: PanelPayload) => void) =>
    ipcRenderer.on('panel:items', (_event: IpcRendererEvent, payload: PanelPayload) => fn(payload)),
  pick: (index: number) => ipcRenderer.send('panel:pick', { index }),
  close: () => ipcRenderer.send('panel:close'),
  resize: (height: number) => ipcRenderer.send('panel:resize', { height }),
});

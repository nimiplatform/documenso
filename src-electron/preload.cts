import { contextBridge, ipcRenderer } from 'electron';
import { installNimiElectronRuntimeBridge } from '@nimiplatform/kit/shell/electron/preload-cjs';

installNimiElectronRuntimeBridge({ contextBridge, ipcRenderer });

contextBridge.exposeInMainWorld('documensoNimiHost', {
  getConnection: () => ipcRenderer.invoke('documenso:get-connection'),
  getReconnectHint: () => ipcRenderer.invoke('documenso:get-reconnect-hint'),
  getSafetyState: () => ipcRenderer.invoke('documenso:get-safety-state'),
  setExternalDispatchUnlocked: (unlocked: boolean) =>
    ipcRenderer.invoke('documenso:set-external-dispatch-unlocked', { unlocked }),
  testConnection: (input: { serverUrl: string; apiToken: string }) =>
    ipcRenderer.invoke('documenso:test-connection', input),
  saveConnection: (input: { serverUrl: string; apiToken: string; label?: string }) =>
    ipcRenderer.invoke('documenso:save-connection', input),
  downloadSignedPdf: (input: { documentId: number; downloadOriginal?: boolean }) =>
    ipcRenderer.invoke('documenso:download-signed-pdf', input),
  disconnect: () => ipcRenderer.invoke('documenso:disconnect'),
});

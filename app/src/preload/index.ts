import { contextBridge, ipcRenderer } from 'electron';
import { channels, type AssistantApi } from '../shared/api';

const api: AssistantApi = {
  appVersion: () => ipcRenderer.invoke(channels.appVersion) as Promise<string>,
};

contextBridge.exposeInMainWorld('assistant', api);

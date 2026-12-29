import { contextBridge, ipcRenderer } from 'electron';
import { channels, type AssistantApi } from '../shared/api';

const invoke = <T>(channel: string): Promise<T> => ipcRenderer.invoke(channel) as Promise<T>;

const api: AssistantApi = {
  appVersion: () => invoke(channels.appVersion),
  gmailStatus: () => invoke(channels.gmailStatus),
  gmailConnect: () => invoke(channels.gmailConnect),
  gmailDisconnect: () => invoke(channels.gmailDisconnect),
  syncStatus: () => invoke(channels.syncStatus),
  syncNow: () => invoke(channels.syncNow),
};

contextBridge.exposeInMainWorld('assistant', api);

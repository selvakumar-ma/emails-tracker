import { contextBridge, ipcRenderer } from 'electron';
import { channels, type AssistantApi } from '../shared/api';

const invoke = <T>(channel: string, ...args: string[]): Promise<T> =>
  ipcRenderer.invoke(channel, ...args) as Promise<T>;

const api: AssistantApi = {
  appVersion: () => invoke(channels.appVersion),
  gmailStatus: () => invoke(channels.gmailStatus),
  gmailConnect: () => invoke(channels.gmailConnect),
  gmailDisconnect: () => invoke(channels.gmailDisconnect),
  syncStatus: () => invoke(channels.syncStatus),
  syncNow: () => invoke(channels.syncNow),
  classifyStatus: () => invoke(channels.classifyStatus),
  classifyModel: (name) => invoke(channels.classifyModel, name),
  classifyRanked: () => invoke(channels.classifyRanked),
  labelNext: () => invoke(channels.labelNext),
  labelSave: (messageId, level) => invoke(channels.labelSave, messageId, level),
  labelResults: () => invoke(channels.labelResults),
};

contextBridge.exposeInMainWorld('assistant', api);

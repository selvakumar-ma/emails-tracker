import { contextBridge, ipcRenderer } from 'electron';
import { channels, type AssistantApi } from '../../../shared/api';

const invoke = <T>(channel: string, ...args: unknown[]): Promise<T> =>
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
  itemsList: () => invoke(channels.itemsList),
  itemDetail: (id) => invoke(channels.itemDetail, id),
  itemAct: (id, action) => invoke(channels.itemAct, id, action),
  onShowItem: (listener) => {
    const receive = (_event: unknown, id: string): void => {
      listener(id);
    };
    ipcRenderer.on(channels.itemShow, receive);
    return () => ipcRenderer.removeListener(channels.itemShow, receive);
  },
  rulesList: () => invoke(channels.rulesList),
  ruleSet: (sender, effect) => invoke(channels.ruleSet, sender, effect),
  ruleRemove: (id) => invoke(channels.ruleRemove, id),
  rulesReset: () => invoke(channels.rulesReset),
  settingsGet: () => invoke(channels.settingsGet),
  settingsSave: (values) => invoke(channels.settingsSave, values),
  dataDelete: () => invoke(channels.dataDelete),
  backupSave: () => invoke(channels.backupSave),
  backupRestore: () => invoke(channels.backupRestore),
  labelNext: () => invoke(channels.labelNext),
  labelSave: (messageId, level) => invoke(channels.labelSave, messageId, level),
  labelResults: () => invoke(channels.labelResults),
};

contextBridge.exposeInMainWorld('assistant', api);

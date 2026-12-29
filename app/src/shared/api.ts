export const channels = { appVersion: 'app:version' } as const;

export interface AssistantApi {
  appVersion: () => Promise<string>;
}

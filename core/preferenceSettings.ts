import { settingsSchema } from './storage/settings';

/** The settings the interface may read and change. No key or token is among them. */
export const preferenceSettings = settingsSchema.pick({
  alertCritical: true,
  alertHigh: true,
  quietStart: true,
  quietEnd: true,
  criticalBreaksQuiet: true,
  timeZone: true,
  digestTime: true,
  snippetLength: true,
  historyDays: true,
  retentionDays: true,
  startAtLogin: true,
});

export function knownTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone });
    return true;
  } catch {
    return false;
  }
}

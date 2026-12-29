import type { Level } from '../../shared/api';
import type { Settings } from '../storage/settings';

/** Local wall-clock time as HH:MM. */
export function clock(time: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
    time,
  );
}

export const localDay = (time: number, timeZone: string): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(time);

export function inQuietHours(time: number, settings: Settings): boolean {
  const { quietStart: start, quietEnd: end, timeZone } = settings;
  if (start === end) return false;
  const now = clock(time, timeZone);
  return start < end ? now >= start && now < end : now >= start || now < end;
}

/** The first moment after `from` when the clock shows the end of quiet hours. */
export function nextMorning(from: number, settings: Settings): number {
  const minute = 60_000;
  let time = Math.floor(from / minute) * minute + minute;
  for (let i = 0; i < 1500 && clock(time, settings.timeZone) !== settings.quietEnd; i++) time += minute;
  return time;
}

export type AlertDecision = 'alert' | 'hold' | 'none';

/** Only Critical and High ever alert. During quiet hours an alert waits. */
export function decideAlert(level: Level, settings: Settings, now: number): AlertDecision {
  const wanted =
    (level === 'critical' && settings.alertCritical) || (level === 'high' && settings.alertHigh);
  if (!wanted) return 'none';
  if (inQuietHours(now, settings) && !(level === 'critical' && settings.criticalBreaksQuiet)) return 'hold';
  return 'alert';
}

/** Plain date and name helpers. They take "now" so that tests are stable. */

const startOfDay = (time: number): number => new Date(time).setHours(0, 0, 0, 0);
const daysBetween = (from: number, to: number): number => Math.round((startOfDay(to) - startOfDay(from)) / 86_400_000);
const clock = (time: number): string => new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const shortDate = (time: number): string => new Date(time).toLocaleDateString([], { day: 'numeric', month: 'short' });

/** The heading a message is listed under. */
export function dayLabel(time: number, now = Date.now()): string {
  const days = daysBetween(time, now);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return new Date(time).toLocaleDateString([], { weekday: 'long' });
  return shortDate(time);
}

/** The time for today's mail, the date for anything older. */
export function shortTime(time: number, now = Date.now()): string {
  return daysBetween(time, now) <= 0 ? clock(time) : shortDate(time);
}

export type DueGroup = 'overdue' | 'soon' | 'later' | 'none';

const dueTime = (date: string): number => new Date(`${date}T00:00`).getTime();

/** "soon" is the coming seven days, including today. */
export function dueGroup(date: string | null, now = Date.now()): DueGroup {
  if (!date) return 'none';
  const days = daysBetween(now, dueTime(date));
  if (Number.isNaN(days)) return 'none';
  if (days < 0) return 'overdue';
  return days < 7 ? 'soon' : 'later';
}

export function dueText(date: string, now = Date.now()): string {
  const days = daysBetween(now, dueTime(date));
  if (Number.isNaN(days)) return `Due ${date}`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days === -1) return 'Due yesterday';
  if (days < 0) return `Overdue since ${shortDate(dueTime(date))}`;
  return `Due ${shortDate(dueTime(date))}`;
}

export function initials(name: string): string {
  const words = name.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : [words[0]];
  return letters.map((word) => Array.from(word ?? '')[0] ?? '').join('').toUpperCase() || '?';
}

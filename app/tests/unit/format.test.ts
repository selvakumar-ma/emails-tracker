import { describe, expect, it } from 'vitest';
import { dayLabel, dueGroup, dueText, initials } from '../../src/renderer/format';

const now = new Date(2026, 11, 30, 15, 0).getTime();

describe('screen formatting', () => {
  it('names recent days', () => {
    expect(dayLabel(new Date(2026, 11, 30, 0, 1).getTime(), now)).toBe('Today');
    expect(dayLabel(new Date(2026, 11, 29, 23, 59).getTime(), now)).toBe('Yesterday');
  });

  it('groups deadlines across a year end', () => {
    expect(dueGroup('2026-12-29', now)).toBe('overdue');
    expect(dueGroup('2026-12-30', now)).toBe('soon');
    expect(dueGroup('2027-01-05', now)).toBe('soon');
    expect(dueGroup('2027-01-06', now)).toBe('later');
    expect(dueGroup(null, now)).toBe('none');
    expect(dueGroup('not a date', now)).toBe('none');
    expect(dueText('2026-12-31', now)).toBe('Due tomorrow');
  });

  it('makes initials from a name or an address', () => {
    expect(initials('Priya Raman')).toBe('PR');
    expect(initials('billing@example.com')).toBe('B');
    expect(initials('  ')).toBe('?');
  });
});

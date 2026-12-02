import { addDays, dateToIso, diffDays, isIsoDate, isoToDbDate, todayIn } from './calendar-date';

describe('calendar-date', () => {
  it('validates real calendar dates only', () => {
    expect(isIsoDate('2025-02-28')).toBe(true);
    expect(isIsoDate('2024-02-29')).toBe(true);
    expect(isIsoDate('2025-02-29')).toBe(false);
    expect(isIsoDate('2025-13-01')).toBe(false);
    expect(isIsoDate('2025-1-01')).toBe(false);
  });

  it('adds days across month, year and DST boundaries without drift', () => {
    expect(addDays('2025-01-31', 1)).toBe('2025-02-01');
    expect(addDays('2024-12-31', 1)).toBe('2025-01-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    // US/EU DST transitions must not shift the date
    expect(addDays('2025-03-08', 2)).toBe('2025-03-10');
    expect(addDays('2025-10-25', 2)).toBe('2025-10-27');
  });

  it('computes day differences', () => {
    expect(diffDays('2025-03-01', '2025-02-01')).toBe(28);
    expect(diffDays('2025-01-01', '2025-01-01')).toBe(0);
  });

  it('round-trips DB dates as UTC midnight', () => {
    expect(dateToIso(isoToDbDate('2025-06-15'))).toBe('2025-06-15');
  });

  it('resolves "today" in the business timezone, not the server timezone', () => {
    // 20:00 UTC on 1 Jan is already 2 Jan in India (UTC+5:30)
    const instant = new Date('2025-01-01T20:00:00Z');
    expect(todayIn('Asia/Kolkata', instant)).toBe('2025-01-02');
    expect(todayIn('UTC', instant)).toBe('2025-01-01');
  });
});

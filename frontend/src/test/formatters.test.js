import { describe, expect, it } from 'vitest';
import { formatCount, formatDurationMs, formatINR, formatShortDate } from '../utils/formatters';

describe('formatters', () => {
  it('formats INR amounts using Indian numbering system', () => {
    expect(formatINR(125000)).toBe('₹1,25,000.00');
    expect(formatINR('5000.5')).toBe('₹5,000.50');
    expect(formatINR(null)).toBe('₹0.00');
  });

  it('formats integer counts, durations, and ISO dates safely', () => {
    expect(formatCount(45000)).toBe('45,000');
    expect(formatDurationMs(12)).toBe('12 ms');
    expect(formatDurationMs(null)).toBe('—');
    expect(formatShortDate('2026-12-01')).toContain('Dec');
  });
});

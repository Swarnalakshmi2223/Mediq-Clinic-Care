import { describe, it, expect } from 'vitest';
import { getClinicTodayDate, normalizeExpoPath } from '../lib/dateUtils';

describe('MediQ Date & Route Utilities', () => {
  it('normalizes Expo Router group segments for active sidebar matching', () => {
    expect(normalizeExpoPath('/(app)/patient')).toBe('/patient');
    expect(normalizeExpoPath('/(app)/patient/doctors')).toBe('/patient/doctors');
    expect(normalizeExpoPath('/(app)/profile')).toBe('/profile');
  });

  it('formats YYYY-MM-DD in Asia/Kolkata clinic timezone', () => {
    const dt = new Date('2026-12-12T20:00:00Z'); // 2026-12-13 01:30 IST
    expect(getClinicTodayDate(dt)).toBe('2026-12-13');
  });
});

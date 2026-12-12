import { describe, it, expect, vi } from 'vitest';

vi.mock('react-native', () => ({
  Platform: { OS: 'web' },
}));

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}));

import { ApiError } from '../lib/api';

describe('MediQ API Client', () => {
  it('constructs structured ApiError instances', () => {
    const err = new ApiError(403, 'FORBIDDEN', 'Role mismatch');
    expect(err.status).toBe(403);
    expect(err.code).toBe('FORBIDDEN');
    expect(err.message).toBe('Role mismatch');
    expect(err).toBeInstanceOf(Error);
  });
});

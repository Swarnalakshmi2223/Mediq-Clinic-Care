import { afterEach, describe, expect, it, vi } from 'vitest';
import { env } from '../config/env';
import { generateLabExplanation } from '../services/aiLabSummary.service';

describe('AI lab explanation fallback', () => {
  const originalProvider = env.AI_PROVIDER;
  const originalKey = env.OPENAI_API_KEY;

  afterEach(() => {
    env.AI_PROVIDER = originalProvider;
    env.OPENAI_API_KEY = originalKey;
    vi.unstubAllGlobals();
  });

  it('returns a transparent marker summary when the provider is rate-limited', async () => {
    env.AI_PROVIDER = 'openai';
    env.OPENAI_API_KEY = 'test-openai-key-with-enough-length';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ error: 'rate limited' }), { status: 429 }))
    );

    const result = await generateLabExplanation({
      testName: 'HbA1c',
      markers: [
        {
          name: 'HbA1c',
          value: '6.8',
          unit: '%',
          referenceRange: '< 5.7%',
          flag: 'HIGH',
        },
      ],
    });

    expect(result.status).toBe('FAILED');
    expect(result.errorCode).toBe('AI_RATE_LIMITED');
    expect(result.plainLanguageSummary).toContain('HbA1c: 6.8 %');
    expect(result.plainLanguageSummary).toContain('flags this result as high');
    expect(result.disclaimer).toContain('not a medical diagnosis');
  });
});

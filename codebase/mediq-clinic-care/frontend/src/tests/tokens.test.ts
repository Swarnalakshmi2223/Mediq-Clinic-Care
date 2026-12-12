import { describe, it, expect } from 'vitest';
import { colors, TOUCH_TARGET_MIN, typography } from '../design-system/tokens';

describe('MediQ Design System Tokens', () => {
  it('matches Stitch design palette and accessibility minimums', () => {
    expect(colors.primary).toBe('#1E5FD6');
    expect(colors.primaryHover).toBe('#174AAE');
    expect(colors.tertiary).toBe('#0FA3A3');
    expect(colors.background).toBe('#F4F8FD');
    expect(colors.surfaceLowest).toBe('#FFFFFF');
    expect(colors.textPrimary).toBe('#1F2937');
    expect(TOUCH_TARGET_MIN).toBeGreaterThanOrEqual(48);
    expect(typography.bodyMd.fontSize).toBeGreaterThanOrEqual(16);
    expect(typography.labelMd.fontSize).toBeGreaterThanOrEqual(14);
  });
});

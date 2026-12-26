import { describe, expect, it } from 'vitest';
import { deriveOverride } from './override.js';

describe('deriveOverride', () => {
  it('is false when the engineer accepts the AI suggestion', () => {
    expect(deriveOverride('DENT', 'DENT')).toBe(false);
    expect(deriveOverride('NO_DEFECT', 'NO_DEFECT')).toBe(false);
  });

  it('is true when the engineer picks something else', () => {
    expect(deriveOverride('DENT', 'PAINT_ISSUE')).toBe(true);
    expect(deriveOverride('SCRATCH', 'NO_DEFECT')).toBe(true);
    expect(deriveOverride('NO_DEFECT', 'MISSING_COMPONENT')).toBe(true);
  });

  it('is null when there was no AI suggestion', () => {
    expect(deriveOverride(null, 'DENT')).toBeNull();
    expect(deriveOverride(null, 'NO_DEFECT')).toBeNull();
  });
});

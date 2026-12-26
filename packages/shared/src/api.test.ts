import { describe, expect, it } from 'vitest';
import { CreateInspectionBodySchema, ListInspectionsQuerySchema } from './api.js';
import { DefectTypeSchema, REJECTING_DEFECT_TYPES } from './domain.js';

const validBody = {
  predictionId: '7d0f4f0e-3c55-4c3b-9a43-2f6a1c1e9b10',
  batchId: '0b3f1c8e-6a2d-4f7e-8c91-5d4a3b2c1e0f',
  finalDefectType: 'PAINT_ISSUE',
};

describe('DefectTypeSchema', () => {
  it('accepts the four defect types and NO_DEFECT', () => {
    for (const t of ['SCRATCH', 'DENT', 'PAINT_ISSUE', 'MISSING_COMPONENT', 'NO_DEFECT']) {
      expect(DefectTypeSchema.safeParse(t).success).toBe(true);
    }
  });

  it.each(['Dent', 'scratch', 'CRACK', '', null])('rejects %j', (value) => {
    expect(DefectTypeSchema.safeParse(value).success).toBe(false);
  });

  it('treats everything except NO_DEFECT as rejecting', () => {
    expect(REJECTING_DEFECT_TYPES).toEqual(['SCRATCH', 'DENT', 'PAINT_ISSUE', 'MISSING_COMPONENT']);
  });
});

describe('CreateInspectionBodySchema', () => {
  it('accepts a valid body', () => {
    expect(CreateInspectionBodySchema.parse(validBody)).toEqual(validBody);
  });

  it('rejects a client-sent wasOverridden', () => {
    const result = CreateInspectionBodySchema.safeParse({ ...validBody, wasOverridden: false });
    expect(result.success).toBe(false);
  });

  it('trims comments and drops empty ones', () => {
    expect(CreateInspectionBodySchema.parse({ ...validBody, comments: '  ok  ' }).comments).toBe(
      'ok',
    );
    expect(
      CreateInspectionBodySchema.parse({ ...validBody, comments: '   ' }).comments,
    ).toBeUndefined();
  });

  it('rejects comments over 1000 chars', () => {
    const result = CreateInspectionBodySchema.safeParse({
      ...validBody,
      comments: 'x'.repeat(1001),
    });
    expect(result.success).toBe(false);
  });
});

describe('ListInspectionsQuerySchema', () => {
  it('applies defaults and coerces query strings', () => {
    expect(ListInspectionsQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(ListInspectionsQuerySchema.parse({ page: '3', pageSize: '50' })).toMatchObject({
      page: 3,
      pageSize: 50,
    });
  });

  it('accepts the AI result filter', () => {
    expect(ListInspectionsQuerySchema.parse({ result: 'overridden' }).result).toBe('overridden');
  });

  it.each([
    { pageSize: '101' },
    { page: '0' },
    { defectType: 'CRACK' },
    { batchId: 'abc' },
    { result: 'rejected' },
  ])('rejects %j', (query) => {
    expect(ListInspectionsQuerySchema.safeParse(query).success).toBe(false);
  });
});

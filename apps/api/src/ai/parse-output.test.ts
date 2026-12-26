import { describe, expect, it } from 'vitest';
import { normalizeDefectType, parseModelOutput } from './parse-output.js';

describe('parseModelOutput', () => {
  it('accepts a well-formed answer', () => {
    expect(parseModelOutput('{"defect_type":"DENT","confidence":0.83}')).toEqual({
      ok: true,
      defectType: 'DENT',
      confidence: 0.83,
    });
  });

  it('accepts the brief\'s label style ("Paint Issue", "No Defect")', () => {
    expect(parseModelOutput('{"defect_type":"Paint Issue","confidence":0.7}')).toMatchObject({
      ok: true,
      defectType: 'PAINT_ISSUE',
    });
    expect(parseModelOutput('{"defect_type":"No Defect","confidence":0.9}')).toMatchObject({
      ok: true,
      defectType: 'NO_DEFECT',
    });
  });

  it('accepts a ```json fenced block', () => {
    const text = '```json\n{"defect_type":"SCRATCH","confidence":0.5}\n```';
    expect(parseModelOutput(text)).toMatchObject({ ok: true, defectType: 'SCRATCH' });
  });

  it('treats a missing confidence as null, not as a failure', () => {
    expect(parseModelOutput('{"defect_type":"DENT"}')).toEqual({
      ok: true,
      defectType: 'DENT',
      confidence: null,
    });
  });

  it.each([
    [
      'an unsupported category',
      '{"defect_type":"CRACK","confidence":0.9}',
      /Unsupported defect type "CRACK"/,
    ],
    ['a synonym of NO_DEFECT', '{"defect_type":"none","confidence":0.9}', /Unsupported/],
    ['free text', 'It looks like a dent to me.', /not valid JSON/],
    ['JSON wrapped in prose', 'Sure! {"defect_type":"DENT","confidence":0.8}', /not valid JSON/],
    ['an empty response', '', /not valid JSON/],
    ['truncated JSON', '{"defect_type":"DE', /not valid JSON/],
    ['confidence above 1', '{"defect_type":"DENT","confidence":1.7}', /confidence/],
    ['negative confidence', '{"defect_type":"DENT","confidence":-0.1}', /confidence/],
    ['confidence as a string', '{"defect_type":"DENT","confidence":"high"}', /confidence/],
    ['a missing defect_type', '{"confidence":0.8}', /defect_type/],
    ['a non-object', '["DENT"]', /shape/],
    ['a JSON string', '"DENT"', /shape/],
  ])('rejects %s', (_case, text, reason) => {
    const result = parseModelOutput(text);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(reason);
  });
});

describe('normalizeDefectType', () => {
  it.each([
    ['DENT', 'DENT'],
    ['dent', 'DENT'],
    [' Missing Component ', 'MISSING_COMPONENT'],
    ['paint-issue', 'PAINT_ISSUE'],
    ['no_defect', 'NO_DEFECT'],
  ])('maps %j to %s', (input, expected) => {
    expect(normalizeDefectType(input)).toBe(expected);
  });

  it.each(['crack', 'scratches', 'paint', 'ok', ''])('rejects %j', (input) => {
    expect(normalizeDefectType(input)).toBeNull();
  });
});

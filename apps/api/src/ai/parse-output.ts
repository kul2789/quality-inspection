import { DEFECT_TYPES, type DefectType } from '@qi/shared';
import { z } from 'zod';

export type ParsedOutput =
  { ok: true; defectType: DefectType; confidence: number | null } | { ok: false; reason: string };

const OutputSchema = z.object({
  defect_type: z.string(),
  // Optional: the brief only asks for a confidence "if the model provides one".
  confidence: z.number().min(0).max(1).nullish(),
});

/**
 * Turns the model's raw text into a value from our fixed taxonomy, or explains why it can't.
 * The model's output is untrusted input: anything that isn't clearly one of our five
 * categories is rejected rather than guessed at.
 */
export function parseModelOutput(text: string): ParsedOutput {
  const json = extractJson(text);
  if (json === undefined) return { ok: false, reason: 'Response is not valid JSON' };

  const shape = OutputSchema.safeParse(json);
  if (!shape.success) {
    const issue = shape.error.issues[0];
    return {
      ok: false,
      reason:
        `Unexpected response shape: ${issue?.path.join('.') || '(root)'} ${issue?.message ?? ''}`.trim(),
    };
  }

  const defectType = normalizeDefectType(shape.data.defect_type);
  if (!defectType) {
    return { ok: false, reason: `Unsupported defect type "${shape.data.defect_type}"` };
  }

  return { ok: true, defectType, confidence: shape.data.confidence ?? null };
}

/**
 * Accepts formatting variants of our own labels ("Paint Issue", "paint-issue", "DENT"),
 * but never synonyms ("crack", "none"): those are a different answer, not a typo.
 */
export function normalizeDefectType(value: string): DefectType | null {
  const key = value
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
  return (DEFECT_TYPES as readonly string[]).includes(key) ? (key as DefectType) : null;
}

/** Parses JSON, tolerating a ```json fenced block. Prose around the JSON is not accepted. */
function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  try {
    return JSON.parse(fenced?.[1] ?? trimmed);
  } catch {
    return undefined;
  }
}

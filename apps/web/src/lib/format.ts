import { DEFECT_TYPE_LABELS, type DefectType } from '@qi/shared';

/** 0.4 → "40%". null → "—" (no data, which is not the same as 0%). */
export function formatPercent(value: number | null): string {
  if (value === null) return '—';
  return `${Math.round(value * 1000) / 10}%`;
}

export function formatConfidence(value: number | null): string | null {
  return value === null ? null : `${Math.round(value * 100)}%`;
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export const defectLabel = (type: DefectType) => DEFECT_TYPE_LABELS[type];

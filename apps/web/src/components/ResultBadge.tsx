import type { InspectionDto } from '@qi/shared';

/** Accepted / Overridden / Manual, always as text (never color alone). */
export function ResultBadge({ wasOverridden }: Pick<InspectionDto, 'wasOverridden'>) {
  if (wasOverridden === null) {
    return (
      <span className="badge badge-neutral" title="The AI failed; classified manually">
        Manual
      </span>
    );
  }
  return wasOverridden ? (
    <span className="badge badge-warning">✎ Overridden</span>
  ) : (
    <span className="badge badge-good">✓ Accepted</span>
  );
}

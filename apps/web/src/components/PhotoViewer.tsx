import type { InspectionDto } from '@qi/shared';
import { useEffect, useRef } from 'react';
import { defectLabel, formatDateTime } from '../lib/format';
import { AuthImage } from './AuthImage';
import { ResultBadge } from './ResultBadge';

/** Full-size view of an inspection photo. Closes on Escape, the close button or the backdrop. */
export function PhotoViewer({
  inspection,
  onClose,
}: {
  inspection: InspectionDto;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="viewer-backdrop" onClick={onClose}>
      <div
        className="viewer card"
        role="dialog"
        aria-modal="true"
        aria-label="Inspection photo"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="viewer-header">
          <strong>{defectLabel(inspection.finalDefectType)}</strong>
          <ResultBadge wasOverridden={inspection.wasOverridden} />
          <button type="button" ref={closeRef} className="viewer-close" onClick={onClose}>
            Close
          </button>
        </div>
        <AuthImage
          src={inspection.imageUrl}
          alt="Inspected unit, full size"
          className="viewer-image"
        />
        <p className="muted small">
          AI:{' '}
          {inspection.aiSuggestedDefectType ? defectLabel(inspection.aiSuggestedDefectType) : '—'}
          {' · '}
          {inspection.batch.code} · {inspection.inspector.name} ·{' '}
          {formatDateTime(inspection.inspectedAt)}
        </p>
        {inspection.comments && <p className="viewer-comments">{inspection.comments}</p>}
      </div>
    </div>
  );
}

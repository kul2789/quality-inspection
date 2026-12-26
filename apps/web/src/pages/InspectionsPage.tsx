import {
  DEFECT_TYPES,
  type DefectType,
  type InspectionDto,
  type InspectionResult,
} from '@qi/shared';
import { useState } from 'react';
import { useInspections } from '../api/hooks';
import { AuthImage } from '../components/AuthImage';
import { BatchSelect } from '../components/BatchSelect';
import { ErrorMessage } from '../components/ErrorMessage';
import { PhotoViewer } from '../components/PhotoViewer';
import { ResultBadge } from '../components/ResultBadge';
import { defectLabel, formatConfidence, formatDateTime } from '../lib/format';

const PAGE_SIZE = 20;

export function InspectionsPage() {
  const [defectType, setDefectType] = useState<DefectType | ''>('');
  const [batchId, setBatchId] = useState('');
  const [result, setResult] = useState<InspectionResult | ''>('');
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<InspectionDto | null>(null);

  const { data, isLoading, isError, error, isFetching } = useInspections({
    defectType: defectType || undefined,
    batchId: batchId || undefined,
    result: result || undefined,
    page,
    pageSize: PAGE_SIZE,
  });

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const first = data && data.total > 0 ? (page - 1) * PAGE_SIZE + 1 : 0;
  const last = data ? Math.min(page * PAGE_SIZE, data.total) : 0;

  return (
    <section>
      <h1>Inspections</h1>

      <div className="filters">
        <div className="field">
          <label htmlFor="filter-defect">Final defect type</label>
          <select
            id="filter-defect"
            value={defectType}
            onChange={(e) => {
              setDefectType(e.target.value as DefectType | '');
              setPage(1);
            }}
          >
            <option value="">All types</option>
            {DEFECT_TYPES.map((t) => (
              <option key={t} value={t}>
                {defectLabel(t)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-result">AI result</label>
          <select
            id="filter-result"
            value={result}
            onChange={(e) => {
              setResult(e.target.value as InspectionResult | '');
              setPage(1);
            }}
          >
            <option value="">All</option>
            <option value="accepted">Accepted</option>
            <option value="overridden">Overridden</option>
            <option value="manual">Manual (AI failed)</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-batch">Batch</label>
          <BatchSelect
            id="filter-batch"
            allowAll
            value={batchId}
            onChange={(id) => {
              setBatchId(id);
              setPage(1);
            }}
          />
        </div>
      </div>

      {isError && <ErrorMessage error={error} />}
      {isLoading && <p className="muted">Loading…</p>}

      {data && data.total === 0 && (
        <div className="empty">
          {defectType || batchId || result
            ? 'No inspections match these filters.'
            : 'No inspections yet.'}
        </div>
      )}

      {data && data.total > 0 && (
        <>
          <div className="table-wrap" aria-busy={isFetching}>
            <table>
              <thead>
                <tr>
                  <th>Photo</th>
                  <th>Final defect</th>
                  <th>AI suggestion</th>
                  <th>AI result</th>
                  <th>Batch</th>
                  <th>Inspector</th>
                  <th>Inspected</th>
                  <th>Comments</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <button
                        type="button"
                        className="thumb-button"
                        onClick={() => setViewing(item)}
                        aria-label={`View photo: ${defectLabel(item.finalDefectType)}, ${formatDateTime(item.inspectedAt)}`}
                      >
                        <AuthImage src={item.imageUrl} alt="Inspected unit" className="thumb" />
                      </button>
                    </td>
                    <td>
                      <strong>{defectLabel(item.finalDefectType)}</strong>
                    </td>
                    <td>
                      {item.aiSuggestedDefectType ? (
                        <>
                          {defectLabel(item.aiSuggestedDefectType)}
                          {item.aiConfidence !== null && (
                            <span className="muted small">
                              {' '}
                              ({formatConfidence(item.aiConfidence)})
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      <ResultBadge wasOverridden={item.wasOverridden} />
                    </td>
                    <td>{item.batch.code}</td>
                    <td>{item.inspector.name}</td>
                    <td className="nowrap">{formatDateTime(item.inspectedAt)}</td>
                    <td className="comments" title={item.comments ?? undefined}>
                      {item.comments ?? <span className="muted">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pagination">
            <span className="muted">
              Showing {first}–{last} of {data.total}
            </span>
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </button>
            <span>
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </>
      )}

      {viewing && <PhotoViewer inspection={viewing} onClose={() => setViewing(null)} />}
    </section>
  );
}

import { DEFECT_TYPES, type AiVsFinalCell, type DefectType } from '@qi/shared';
import { defectLabel, formatPercent } from '../lib/format';

/**
 * Where does the AI get corrected? Rows = what the AI suggested, columns = the engineer's
 * final call. The diagonal is "accepted"; everything else is a correction. Single-hue
 * sequential shading (more = darker), with the count always printed, so color is never
 * the only signal.
 */
export function AiVsFinalMatrix({ cells }: { cells: AiVsFinalCell[] }) {
  const countOf = (ai: DefectType, final: DefectType) =>
    cells.find((c) => c.aiSuggested === ai && c.final === final)?.count ?? 0;
  const max = Math.max(...cells.map((c) => c.count), 1);

  // Only rows the AI actually suggested.
  const rows = DEFECT_TYPES.filter((ai) => cells.some((c) => c.aiSuggested === ai));
  const corrections = cells
    .filter((c) => c.aiSuggested !== c.final)
    .sort((a, b) => b.count - a.count);

  return (
    <div className="card viz-root matrix-card">
      <h2>AI suggestion vs engineer's final call</h2>
      {rows.length === 0 ? (
        <p className="muted">No AI suggestions yet.</p>
      ) : (
        <>
          <p className="muted small">
            {corrections[0]
              ? `Most common correction: AI said ${defectLabel(corrections[0].aiSuggested)}, engineer chose ${defectLabel(corrections[0].final)} (${corrections[0].count}×).`
              : 'The engineers accepted every AI suggestion so far.'}
          </p>
          <div className="matrix-wrap">
            <table className="matrix">
              <thead>
                <tr>
                  <th scope="col">AI said ↓ / Final →</th>
                  {DEFECT_TYPES.map((t) => (
                    <th key={t} scope="col">
                      {defectLabel(t)}
                    </th>
                  ))}
                  <th scope="col">Agreed</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((ai) => {
                  const rowTotal = DEFECT_TYPES.reduce((sum, f) => sum + countOf(ai, f), 0);
                  return (
                    <tr key={ai}>
                      <th scope="row">{defectLabel(ai)}</th>
                      {DEFECT_TYPES.map((final) => {
                        const n = countOf(ai, final);
                        const diagonal = ai === final;
                        return (
                          <td
                            key={final}
                            className={diagonal ? 'cell cell-diagonal' : 'cell'}
                            style={
                              n
                                ? {
                                    background: `color-mix(in srgb, var(--series-1) ${Math.round(12 + (n / max) * 43)}%, transparent)`,
                                  }
                                : undefined
                            }
                            title={`AI: ${defectLabel(ai)} → Final: ${defectLabel(final)}: ${n}`}
                          >
                            {n || <span className="muted">·</span>}
                          </td>
                        );
                      })}
                      <td className="agreement">
                        {formatPercent(rowTotal ? countOf(ai, ai) / rowTotal : null)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted small">
            Outlined cells are accepted suggestions. "Agreed" = how often engineers kept that
            suggestion. Inspections where the AI failed aren't included.
          </p>
        </>
      )}
    </div>
  );
}

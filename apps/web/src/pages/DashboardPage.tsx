import { REJECTING_DEFECT_TYPES, type DashboardDto } from '@qi/shared';
import { useState } from 'react';
import { useDashboard } from '../api/hooks';
import { AiVsFinalMatrix } from '../components/AiVsFinalMatrix';
import { BatchSelect } from '../components/BatchSelect';
import { ErrorMessage } from '../components/ErrorMessage';
import { defectLabel, formatPercent } from '../lib/format';

export function DashboardPage() {
  const [batchId, setBatchId] = useState('');
  const { data, isLoading, isError, error } = useDashboard(batchId || undefined);

  return (
    <section>
      <h1>Dashboard</h1>

      <div className="filters">
        <div className="field">
          <label htmlFor="dashboard-batch">Batch</label>
          <BatchSelect id="dashboard-batch" allowAll value={batchId} onChange={setBatchId} />
        </div>
      </div>

      {isError && <ErrorMessage error={error} />}
      {isLoading && <p className="muted">Loading…</p>}
      {data && <Kpis data={data} />}
    </section>
  );
}

function Kpis({ data }: { data: DashboardDto }) {
  const noSuggestion = data.total - data.aiEvaluatedCount;

  return (
    <>
      <div className="kpis">
        <Tile label="Total inspected" value={String(data.total)} />
        <Tile label="Passed" value={String(data.passed)} note="No Defect" />
        <Tile label="Rejected" value={String(data.rejected)} note="Any defect" />
        <Tile
          label="Defect rate"
          value={formatPercent(data.defectRate)}
          note={data.total ? `${data.rejected} of ${data.total} rejected` : 'No inspections yet'}
        />
        <Tile
          label="AI acceptance rate"
          value={formatPercent(data.aiAcceptanceRate)}
          note={
            data.aiEvaluatedCount
              ? `${data.aiAcceptedCount} of ${data.aiEvaluatedCount} AI suggestions accepted` +
                (noSuggestion ? ` · ${noSuggestion} without a suggestion excluded` : '')
              : 'No AI suggestions yet'
          }
        />
      </div>

      <div className="dashboard-grid">
        <DefectBreakdown counts={data.byDefectType} />
        <AiVsFinalMatrix cells={data.aiVsFinal} />
      </div>
    </>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="tile">
      <span className="tile-label">{label}</span>
      <span className="tile-value">{value}</span>
      {note && <span className="tile-note">{note}</span>}
    </div>
  );
}

/** Rejected units per defect type: one series, so one hue, direct labels, no legend. */
function DefectBreakdown({ counts }: { counts: DashboardDto['byDefectType'] }) {
  const max = Math.max(...Object.values(counts), 1);
  return (
    <div className="card viz-root">
      <h2>Rejected units by defect type</h2>
      <ul className="bars" aria-label="Rejected units by defect type">
        {REJECTING_DEFECT_TYPES.map((type) => {
          const value = counts[type];
          return (
            <li key={type} className="bar-row" title={`${defectLabel(type)}: ${value}`}>
              <span className="bar-label">{defectLabel(type)}</span>
              <span className="bar-track">
                {value > 0 && <span className="bar" style={{ width: `${(value / max) * 100}%` }} />}
              </span>
              <span className="bar-value">{value}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

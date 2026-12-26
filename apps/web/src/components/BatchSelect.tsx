import { useBatches } from '../api/hooks';

interface Props {
  value: string;
  onChange: (batchId: string) => void;
  /** Adds an "All batches" option with value "". */
  allowAll?: boolean;
  id?: string;
}

export function BatchSelect({ value, onChange, allowAll = false, id }: Props) {
  const { data: batches = [], isLoading } = useBatches();
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={isLoading}>
      {allowAll && <option value="">All batches</option>}
      {!allowAll && !value && <option value="">Select a batch…</option>}
      {batches.map((b) => (
        <option key={b.id} value={b.id}>
          {b.code} · {b.productName} · {b.productionLine}
        </option>
      ))}
    </select>
  );
}

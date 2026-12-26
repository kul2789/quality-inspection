import {
  ALLOWED_IMAGE_MIME_TYPES,
  DEFECT_TYPES,
  MAX_COMMENT_LENGTH,
  MAX_IMAGE_BYTES,
  type DefectType,
  type InspectionDto,
  type PredictionDto,
} from '@qi/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../api/client';
import { useBatches, useCreateInspection, useCreatePrediction } from '../api/hooks';
import { useCurrentUser } from '../auth/current-user';
import { BatchSelect } from '../components/BatchSelect';
import { ErrorMessage, errorText } from '../components/ErrorMessage';
import { ResultBadge } from '../components/ResultBadge';
import { defectLabel, formatConfidence } from '../lib/format';

export function InspectPage() {
  const { user } = useCurrentUser();
  // Wait for the user: the form is keyed by user, so rendering early would reset it.
  if (!user) return <p className="muted">Loading…</p>;
  if (user.role !== 'QUALITY_ENGINEER') {
    return (
      <section>
        <h1>Log an inspection</h1>
        <div className="alert alert-info">
          Only Quality Engineers can log inspections. You can still view the{' '}
          <Link to="/inspections">inspection list</Link> and the{' '}
          <Link to="/dashboard">dashboard</Link>.
        </div>
      </section>
    );
  }
  return <InspectFlow key={user.id} />;
}

/** Upload → AI suggestion → accept/override → save. Remounted per user. */
function InspectFlow() {
  const [saved, setSaved] = useState<InspectionDto | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { data: batches = [] } = useBatches();
  const [batchId, setBatchId] = useState('');

  // Default to the first batch once batches load; keep the choice between units.
  const effectiveBatchId = batchId || batches[0]?.id || '';

  const startNext = () => {
    setSaved(null);
    setAttempt((n) => n + 1);
  };

  return (
    <section>
      <h1>Log an inspection</h1>

      <div className="field">
        <label htmlFor="batch">Batch</label>
        <BatchSelect id="batch" value={effectiveBatchId} onChange={setBatchId} />
      </div>

      {saved ? (
        <SavedSummary inspection={saved} onNext={startNext} />
      ) : (
        <UnitForm key={attempt} batchId={effectiveBatchId} onSaved={setSaved} onReset={startNext} />
      )}
    </section>
  );
}

function UnitForm({
  batchId,
  onSaved,
  onReset,
}: {
  batchId: string;
  onSaved: (inspection: InspectionDto) => void;
  /** Discards this photo (its unused prediction stays recorded) and starts over. */
  onReset: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const predict = useCreatePrediction();

  const onFile = (selected: File | undefined) => {
    setFileError(null);
    if (!selected) return;
    // Quick client-side checks for a nicer message; the server checks the real bytes again.
    if (!(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(selected.type)) {
      setFileError('Please choose a JPEG, PNG or WebP image.');
      return;
    }
    if (selected.size > MAX_IMAGE_BYTES) {
      setFileError('The image must be 5 MB or smaller.');
      return;
    }
    setFile(selected);
    predict.mutate(selected);
  };

  return (
    <div className="inspect-grid">
      <div className="card">
        <h2>1. Photo of the unit</h2>
        {file ? (
          <>
            <FilePreview file={file} />
            <button type="button" className="link-button" onClick={onReset}>
              Use a different photo
            </button>
          </>
        ) : (
          <label className="dropzone">
            <input
              type="file"
              accept={ALLOWED_IMAGE_MIME_TYPES.join(',')}
              onChange={(e) => onFile(e.target.files?.[0])}
              aria-label="Upload a photo of the unit"
            />
            <span>Choose a photo (JPEG, PNG or WebP, up to 5 MB)</span>
          </label>
        )}
        {fileError && (
          <div className="alert alert-error" role="alert">
            {fileError}
          </div>
        )}
      </div>

      <div className="card">
        <h2>2. Review and confirm</h2>
        {!file && <p className="muted">Upload a photo to get the AI's suggestion.</p>}
        {predict.isPending && (
          <p className="loading" role="status">
            <span className="spinner" aria-hidden="true" /> Analyzing the photo…
          </p>
        )}
        {predict.isError && (
          <>
            <ErrorMessage error={predict.error} />
            <button type="button" onClick={() => file && predict.mutate(file)}>
              Try again
            </button>
          </>
        )}
        {predict.data && (
          <DecisionForm prediction={predict.data} batchId={batchId} onSaved={onSaved} />
        )}
      </div>
    </div>
  );
}

function DecisionForm({
  prediction,
  batchId,
  onSaved,
}: {
  prediction: PredictionDto;
  batchId: string;
  onSaved: (inspection: InspectionDto) => void;
}) {
  const aiSuggestion = prediction.status === 'success' ? prediction.defectType : null;
  const [finalType, setFinalType] = useState<DefectType | null>(aiSuggestion);
  const [comments, setComments] = useState('');
  const save = useCreateInspection();

  const isOverride = aiSuggestion !== null && finalType !== null && finalType !== aiSuggestion;
  const fieldErrors = save.error instanceof ApiError ? (save.error.body.details ?? []) : [];
  const errorFor = (field: string) => fieldErrors.find((d) => d.field === field)?.message;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!finalType || !batchId) return;
    save.mutate(
      {
        predictionId: prediction.id,
        batchId,
        finalDefectType: finalType,
        ...(comments.trim() ? { comments } : {}),
      },
      { onSuccess: onSaved },
    );
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      {aiSuggestion ? (
        <div className="ai-suggestion" data-testid="ai-suggestion">
          <span className="eyebrow">AI suggestion</span>
          <strong className="ai-defect">{defectLabel(aiSuggestion)}</strong>
          {prediction.confidence !== null && (
            <span className="muted" title="The model's own estimate, not a calibrated probability">
              {formatConfidence(prediction.confidence)} confidence
            </span>
          )}
          <span className="muted small">
            {prediction.provider} · {prediction.model} · {(prediction.latencyMs / 1000).toFixed(1)}s
          </span>
        </div>
      ) : (
        <div className="alert alert-warning" role="alert">
          <strong>No AI suggestion.</strong> {prediction.errorMessage}
        </div>
      )}

      <fieldset className="defect-options">
        <legend>Final defect type</legend>
        {DEFECT_TYPES.map((type) => (
          <label key={type} className={`option ${finalType === type ? 'option-selected' : ''}`}>
            <input
              type="radio"
              name="finalDefectType"
              value={type}
              checked={finalType === type}
              onChange={() => setFinalType(type)}
            />
            {defectLabel(type)}
            {type === aiSuggestion && <span className="tag">AI</span>}
          </label>
        ))}
        {errorFor('finalDefectType') && (
          <p className="field-error">{errorFor('finalDefectType')}</p>
        )}
      </fieldset>

      {aiSuggestion && finalType && (
        <p className={isOverride ? 'decision decision-override' : 'decision decision-accept'}>
          {isOverride
            ? `✎ Overriding the AI: ${defectLabel(aiSuggestion)} → ${defectLabel(finalType)}`
            : '✓ Accepting the AI suggestion'}
        </p>
      )}

      <div className="field">
        <label htmlFor="comments">Comments (optional)</label>
        <textarea
          id="comments"
          value={comments}
          maxLength={MAX_COMMENT_LENGTH}
          rows={3}
          onChange={(e) => setComments(e.target.value)}
          placeholder={isOverride ? 'Why is the AI wrong here?' : ''}
        />
        <span className="muted small">
          {comments.length}/{MAX_COMMENT_LENGTH}
        </span>
        {errorFor('comments') && <p className="field-error">{errorFor('comments')}</p>}
        {errorFor('batchId') && <p className="field-error">Batch: {errorFor('batchId')}</p>}
      </div>

      {save.isError && fieldErrors.length === 0 && (
        <div className="alert alert-error" role="alert">
          {errorText(save.error)}
        </div>
      )}

      <button type="submit" className="primary" disabled={!finalType || !batchId || save.isPending}>
        {save.isPending ? 'Saving…' : 'Save inspection'}
      </button>
    </form>
  );
}

function SavedSummary({ inspection, onNext }: { inspection: InspectionDto; onNext: () => void }) {
  return (
    <div className="card saved" role="status">
      <h2>Inspection saved</h2>
      <dl className="summary">
        <dt>Batch</dt>
        <dd>
          {inspection.batch.code} · {inspection.batch.productName}
        </dd>
        <dt>AI suggestion</dt>
        <dd>
          {inspection.aiSuggestedDefectType ? defectLabel(inspection.aiSuggestedDefectType) : '—'}
        </dd>
        <dt>Final</dt>
        <dd>{defectLabel(inspection.finalDefectType)}</dd>
        <dt>Result</dt>
        <dd>
          <ResultBadge wasOverridden={inspection.wasOverridden} />
        </dd>
      </dl>
      <button type="button" className="primary" onClick={onNext}>
        Inspect next unit
      </button>
    </div>
  );
}

/**
 * Local preview of the chosen file. The object URL is created and revoked in one effect, so
 * every run of the effect gets a live URL (same approach as AuthImage).
 */
function FilePreview({ file }: { file: File }) {
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (!imgRef.current) return;
    const url = URL.createObjectURL(file);
    imgRef.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <img ref={imgRef} alt="Unit being inspected" className="preview" />;
}

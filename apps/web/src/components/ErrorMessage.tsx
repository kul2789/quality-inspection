import { ApiError } from '../api/client';

export function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'Could not reach the server. Please try again.';
}

export function ErrorMessage({ error }: { error: unknown }) {
  return (
    <div className="alert alert-error" role="alert">
      {errorText(error)}
    </div>
  );
}

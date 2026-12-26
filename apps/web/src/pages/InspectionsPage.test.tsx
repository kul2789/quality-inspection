import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeApi } from '../test/fake-api';
import { renderApp } from '../test/render';

const item = (id: string, overrides: object = {}) => ({
  id,
  predictionId: `p-${id}`,
  batch: { id: 'b-1', code: 'BATCH-001', productName: 'Steel Bracket', productionLine: 'Line 3' },
  aiSuggestedDefectType: 'DENT',
  aiConfidence: 0.83,
  finalDefectType: 'DENT',
  wasOverridden: false,
  comments: null,
  inspector: { id: 'u-eng', name: 'Priya Singh' },
  imageUrl: `/api/predictions/p-${id}/image`,
  inspectedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

describe('InspectionsPage', () => {
  it('shows accepted, overridden and manual rows', async () => {
    fakeApi({
      'GET /api/inspections': {
        items: [
          item('1'),
          item('2', { finalDefectType: 'PAINT_ISSUE', wasOverridden: true }),
          item('3', { aiSuggestedDefectType: null, aiConfidence: null, wasOverridden: null }),
        ],
        page: 1,
        pageSize: 20,
        total: 3,
      },
    });
    renderApp('/inspections', 'u-sup');

    expect(await screen.findByText('✓ Accepted')).toBeInTheDocument();
    expect(screen.getByText('✎ Overridden')).toBeInTheDocument();
    expect(screen.getByText('Manual')).toBeInTheDocument();
    expect(screen.getByText('Showing 1–3 of 3')).toBeInTheDocument();
  });

  it('sends the defect type filter and resets to page 1', async () => {
    const api = fakeApi({ 'GET /api/inspections': { items: [], page: 1, pageSize: 20, total: 0 } });
    renderApp('/inspections');
    expect(await screen.findByText('No inspections yet.')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Final defect type'), 'SCRATCH');

    await waitFor(() => {
      const last = api.calls.filter((c) => c.path === '/api/inspections').at(-1)!;
      expect(last).toBeDefined();
    });
    const urls = (globalThis.fetch as unknown as { mock: { calls: [string][] } }).mock.calls.map(
      (c) => c[0],
    );
    expect(urls.some((u) => u.includes('defectType=SCRATCH') && u.includes('page=1'))).toBe(true);
    expect(await screen.findByText('No inspections match these filters.')).toBeInTheDocument();
  });
});

describe('InspectionsPage AI result filter', () => {
  it('sends result=overridden', async () => {
    fakeApi({ 'GET /api/inspections': { items: [], page: 1, pageSize: 20, total: 0 } });
    renderApp('/inspections');
    await screen.findByText('No inspections yet.');

    await userEvent.selectOptions(screen.getByLabelText('AI result'), 'overridden');

    await waitFor(() => {
      const urls = (globalThis.fetch as unknown as { mock: { calls: [string][] } }).mock.calls.map(
        (c) => c[0],
      );
      expect(urls.some((u) => u.includes('result=overridden'))).toBe(true);
    });
  });
});

describe('InspectionsPage photo viewer', () => {
  it('opens a large photo with details, and closes on Escape', async () => {
    fakeApi({
      'GET /api/inspections': {
        items: [
          item('1', {
            finalDefectType: 'PAINT_ISSUE',
            wasOverridden: true,
            comments: 'Chipped paint',
          }),
        ],
        page: 1,
        pageSize: 20,
        total: 1,
      },
      'GET /api/predictions/p-1/image': () =>
        new Response('x', { headers: { 'Content-Type': 'image/jpeg' } }),
    });
    renderApp('/inspections');

    await userEvent.click(await screen.findByRole('button', { name: /View photo: Paint Issue/ }));

    const dialog = screen.getByRole('dialog', { name: 'Inspection photo' });
    expect(dialog).toHaveTextContent('AI: Dent');
    expect(dialog).toHaveTextContent('Chipped paint');
    expect(await screen.findByAltText('Inspected unit, full size')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

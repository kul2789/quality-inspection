import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { fakeApi } from '../test/fake-api';
import { renderApp } from '../test/render';

const dashboard = (overrides: object = {}) => ({
  batchId: null,
  total: 10,
  passed: 6,
  rejected: 4,
  defectRate: 0.4,
  aiAcceptanceRate: 0.8,
  aiAcceptedCount: 8,
  aiEvaluatedCount: 10,
  byDefectType: { SCRATCH: 1, DENT: 2, PAINT_ISSUE: 1, MISSING_COMPONENT: 0 },
  aiVsFinal: [
    { aiSuggested: 'SCRATCH', final: 'SCRATCH', count: 1 },
    { aiSuggested: 'DENT', final: 'DENT', count: 2 },
    { aiSuggested: 'DENT', final: 'PAINT_ISSUE', count: 1 },
    { aiSuggested: 'DENT', final: 'NO_DEFECT', count: 1 },
    { aiSuggested: 'NO_DEFECT', final: 'NO_DEFECT', count: 5 },
  ],
  ...overrides,
});

describe('DashboardPage', () => {
  it("renders the brief's worked example", async () => {
    fakeApi({ 'GET /api/dashboard': dashboard() });
    renderApp('/dashboard', 'u-sup');

    expect(await screen.findByText('40%')).toBeInTheDocument();
    expect(screen.getByText('80%')).toBeInTheDocument();
    expect(screen.getByText('8 of 10 AI suggestions accepted')).toBeInTheDocument();
    expect(screen.getByTitle('Dent: 2')).toBeInTheDocument();
    expect(screen.getByTitle('Missing Component: 0')).toBeInTheDocument();
  });

  it('shows "—" rather than 0% when there is no data', async () => {
    fakeApi({
      'GET /api/dashboard': dashboard({
        total: 0,
        passed: 0,
        rejected: 0,
        defectRate: null,
        aiAcceptanceRate: null,
        aiAcceptedCount: 0,
        aiEvaluatedCount: 0,
        byDefectType: { SCRATCH: 0, DENT: 0, PAINT_ISSUE: 0, MISSING_COMPONENT: 0 },
        aiVsFinal: [],
      }),
    });
    renderApp('/dashboard');
    expect(await screen.findAllByText('—')).toHaveLength(2);
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
  });

  it('shows where the AI gets corrected', async () => {
    fakeApi({ 'GET /api/dashboard': dashboard() });
    renderApp('/dashboard');

    expect(
      await screen.findByText(
        /Most common correction: AI said Dent, engineer chose (Paint Issue|No Defect)/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByTitle('AI: Dent → Final: Paint Issue: 1')).toHaveTextContent('1');
    // Dent row: 2 of 4 kept
    const dentRow = screen.getByRole('rowheader', { name: 'Dent' }).closest('tr')!;
    expect(dentRow).toHaveTextContent('50%');
    // Missing Component was never suggested, so it has no row
    expect(screen.queryByRole('rowheader', { name: 'Missing Component' })).not.toBeInTheDocument();
  });

  it('explains inspections left out of the acceptance rate', async () => {
    fakeApi({
      'GET /api/dashboard': dashboard({
        aiEvaluatedCount: 8,
        aiAcceptedCount: 6,
        aiAcceptanceRate: 0.75,
      }),
    });
    renderApp('/dashboard');
    expect(
      await screen.findByText('6 of 8 AI suggestions accepted · 2 without a suggestion excluded'),
    ).toBeInTheDocument();
  });
});

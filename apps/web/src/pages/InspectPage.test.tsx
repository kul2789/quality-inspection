import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeApi, json, prediction } from '../test/fake-api';
import { renderApp } from '../test/render';

const photo = () => new File(['fake'], 'unit.png', { type: 'image/png' });

const savedInspection = (body: Record<string, unknown>) => ({
  id: 'i-1',
  predictionId: 'p-1',
  batch: {
    id: 'b-1',
    code: 'BATCH-001',
    productName: 'Steel Bracket — Model X200',
    productionLine: 'Line 3',
  },
  aiSuggestedDefectType: 'DENT',
  aiConfidence: 0.83,
  finalDefectType: body.finalDefectType,
  wasOverridden: body.finalDefectType !== 'DENT',
  comments: body.comments ?? null,
  inspector: { id: 'u-eng', name: 'Priya Singh' },
  imageUrl: '/api/predictions/p-1/image',
  inspectedAt: '2026-01-01T00:00:00.000Z',
});

async function uploadPhoto() {
  const input = await screen.findByLabelText('Upload a photo of the unit');
  await userEvent.upload(input, photo());
}

describe('InspectPage', () => {
  it('preselects the AI suggestion and saves it as accepted', async () => {
    const api = fakeApi({
      'POST /api/predictions': prediction(),
      'POST /api/inspections': (init) => savedInspection(JSON.parse(String(init?.body))),
    });
    renderApp('/inspect');
    await uploadPhoto();

    expect(await screen.findByTestId('ai-suggestion')).toHaveTextContent('Dent');
    expect(screen.getByText('83% confidence')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Dent/ })).toBeChecked();
    expect(screen.getByText('✓ Accepting the AI suggestion')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Save inspection' }));

    expect(await screen.findByText('Inspection saved')).toBeInTheDocument();
    const sent = JSON.parse(
      String(api.calls.find((c) => c.path === '/api/inspections')!.init!.body),
    );
    // The client never sends wasOverridden; the server derives it.
    expect(sent).toEqual({ predictionId: 'p-1', batchId: 'b-1', finalDefectType: 'DENT' });
  });

  it('shows the override and sends the engineer’s choice with a comment', async () => {
    const api = fakeApi({
      'POST /api/predictions': prediction(),
      'POST /api/inspections': (init) => savedInspection(JSON.parse(String(init?.body))),
    });
    renderApp('/inspect');
    await uploadPhoto();

    await userEvent.click(await screen.findByRole('radio', { name: 'Paint Issue' }));
    expect(screen.getByText('✎ Overriding the AI: Dent → Paint Issue')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Comments (optional)'), 'Discoloration, not a dent');
    await userEvent.click(screen.getByRole('button', { name: 'Save inspection' }));

    expect(await screen.findByText('✎ Overridden')).toBeInTheDocument();
    const sent = JSON.parse(
      String(api.calls.find((c) => c.path === '/api/inspections')!.init!.body),
    );
    expect(sent).toMatchObject({
      finalDefectType: 'PAINT_ISSUE',
      comments: 'Discoloration, not a dent',
    });
  });

  it('falls back to a manual choice when the AI fails', async () => {
    fakeApi({
      'POST /api/predictions': prediction({
        status: 'error',
        defectType: null,
        confidence: null,
        errorMessage:
          'The AI service is unavailable right now. Please classify this unit manually.',
      }),
    });
    renderApp('/inspect');
    await uploadPhoto();

    expect(await screen.findByText(/classify this unit manually/)).toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Save inspection' });
    expect(save).toBeDisabled(); // nothing chosen yet
    expect(screen.queryAllByRole('radio', { checked: true })).toHaveLength(0);

    await userEvent.click(screen.getByRole('radio', { name: 'Scratch' }));
    expect(save).toBeEnabled();
  });

  it('shows a server error such as a double submit', async () => {
    fakeApi({
      'POST /api/predictions': prediction(),
      'POST /api/inspections': () =>
        json(
          {
            error: { code: 'ALREADY_INSPECTED', message: 'This photo has already been inspected' },
          },
          409,
        ),
    });
    renderApp('/inspect');
    await uploadPhoto();
    await userEvent.click(await screen.findByRole('button', { name: 'Save inspection' }));

    expect(await screen.findByText('This photo has already been inspected')).toBeInTheDocument();
  });

  it('rejects an unsupported file type before uploading', async () => {
    const api = fakeApi({});
    renderApp('/inspect');
    const input = await screen.findByLabelText('Upload a photo of the unit');
    await userEvent.upload(input, new File(['x'], 'doc.pdf', { type: 'application/pdf' }), {
      applyAccept: false,
    });

    expect(await screen.findByText('Please choose a JPEG, PNG or WebP image.')).toBeInTheDocument();
    expect(api.calls.some((c) => c.path === '/api/predictions')).toBe(false);
  });

  it('lets the engineer discard the photo and start over', async () => {
    fakeApi({ 'POST /api/predictions': prediction() });
    renderApp('/inspect');
    await uploadPhoto();
    await screen.findByTestId('ai-suggestion');

    await userEvent.click(screen.getByRole('button', { name: 'Use a different photo' }));
    expect(await screen.findByLabelText('Upload a photo of the unit')).toBeInTheDocument();
    expect(screen.queryByTestId('ai-suggestion')).not.toBeInTheDocument();
  });

  it('does not offer the inspection form to a Production Supervisor', async () => {
    fakeApi({});
    renderApp('/inspect', 'u-sup');
    expect(
      await screen.findByText(/Only Quality Engineers can log inspections/),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByLabelText('Upload a photo of the unit')).not.toBeInTheDocument(),
    );
  });
});

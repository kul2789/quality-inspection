import { QueryClient } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

const users = [
  { id: 'u-eng', name: 'Priya Singh', role: 'QUALITY_ENGINEER' },
  { id: 'u-sup', name: 'Rahul Mehta', role: 'SUPERVISOR' },
];

function renderApp() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(users), { status: 200 })),
  );
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter initialEntries={['/']}>
      <App queryClient={queryClient} />
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('App shell', () => {
  it('defaults to the first user and shows the Inspect nav for a Quality Engineer', async () => {
    renderApp();
    expect(await screen.findByRole('heading', { name: 'Log an inspection' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Inspect' })).toBeInTheDocument();
  });

  it('hides Inspect for a Production Supervisor', async () => {
    localStorage.setItem('qi.userId', 'u-sup');
    renderApp();
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Inspect' })).not.toBeInTheDocument();
  });
});

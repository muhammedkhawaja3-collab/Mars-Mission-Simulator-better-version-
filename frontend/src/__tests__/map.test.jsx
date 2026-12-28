import { readFileSync } from 'node:fs';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderApp } from '../test/renderApp.jsx';

const rows = readFileSync('public/scene/mars_places.json', 'utf8');

describe('the map of Mars', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) =>
        String(url).endsWith('mars_places.json')
          ? { ok: true, json: async () => JSON.parse(rows) }
          : { ok: false, status: 404 },
      ),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('opens from the planning page, lists the landings and tells about one', async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole('button', { name: 'Open the map' }));
    const title = await screen.findByRole('heading', { level: 1, name: 'Map of Mars' });
    expect(title).toHaveFocus();
    const list = screen.getByRole('tabpanel');
    expect(within(list).getAllByRole('listitem')).toHaveLength(17);
    await user.click(within(list).getByRole('button', { name: /Curiosity/ }));
    const card = screen.getByRole('article');
    expect(within(card).getByText('6 August 2012')).toBeInTheDocument();
    expect(within(card).getByText('4.59° S, 137.44° E')).toBeInTheDocument();
    expect(within(card).getByText('3,753 km')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back to planning' }));
    expect(screen.getByRole('heading', { name: 'Mission parameters' })).toBeInTheDocument();
  });

  it('finds a place by name', async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole('button', { name: 'Map of Mars' }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await user.click(screen.getByRole('tab', { name: 'Places' }));
    await screen.findByText(/official names/);
    await user.type(screen.getByRole('searchbox', { name: 'Find a place' }), 'hellas');
    const found = screen.getAllByRole('button', { name: /Hellas/ });
    expect(found[0]).toHaveTextContent('Hellas Planitia');
    await user.clear(screen.getByRole('searchbox'));
    await user.type(screen.getByRole('searchbox'), 'qqq');
    expect(screen.getByText('No place on Mars has a name like that.')).toBeInTheDocument();
  });
});

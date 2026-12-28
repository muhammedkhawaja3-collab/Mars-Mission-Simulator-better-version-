import { act, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../test/renderApp.jsx';

const back = () => act(async () => window.history.back());
const plan = () => screen.findByRole('heading', { name: 'Mission parameters' });

describe('the Back button of the browser', () => {
  it('leaves the map, not the page', async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole('button', { name: 'Map of Mars' }));
    await screen.findByRole('heading', { level: 1, name: 'Map of Mars' });
    await back();
    expect(await plan()).toBeInTheDocument();
  });

  it('finds no leftovers after a button of the app was used instead', async () => {
    const { user } = renderApp();
    const before = window.history.state;
    await user.click(screen.getByRole('button', { name: 'Map of Mars' }));
    expect(window.history.state).toEqual({ inside: true });
    await user.click(await screen.findByRole('button', { name: 'Back to planning' }));
    await plan();
    await waitFor(() => expect(window.history.state).toEqual(before));
    // and the map can be opened and left again
    await user.click(screen.getByRole('button', { name: 'Map of Mars' }));
    await back();
    expect(await plan()).toBeInTheDocument();
  });
});

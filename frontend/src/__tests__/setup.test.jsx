import { describe, it, expect, vi } from 'vitest';
import { screen, within, fireEvent } from '@testing-library/react';
import { renderApp } from '../test/renderApp.jsx';

vi.mock('axios', () => ({ default: { post: vi.fn(() => Promise.reject(new Error('offline'))) } }));

describe('setup screen', () => {
  it('renders immediately (no forced splash) with landmarks, a skip link and ordered headings', () => {
    renderApp();
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main',
    );
    expect(screen.getByRole('link', { name: 'Mars Mission Control' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: /Plan a crewed mission to Mars/ }),
    ).toBeInTheDocument();
    const h2 = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(h2).toEqual(
      expect.arrayContaining(['Mission parameters', 'Compare the ships', 'How accurate is this?']),
    );
    expect(screen.getByRole('button', { name: 'Fly the mission' })).toBeEnabled();
  });

  it('associates a label with every control and gives sliders aria-valuetext', () => {
    renderApp();
    const crew = screen.getByLabelText('Crew size');
    expect(crew).toHaveAttribute('type', 'range');
    expect(crew).toHaveAttribute('aria-valuetext', '4 crew');
    expect(crew).toHaveAccessibleDescription(/room, food, water and air/);
    const risk = screen.getByLabelText('Risk tolerance');
    expect(risk.getAttribute('aria-valuetext')).toMatch(/5 of 10, Balanced, \d+ percent reserve/);
    expect(screen.getByLabelText('Launch window').tagName).toBe('SELECT');
    expect(screen.getByLabelText('Launch rocket').tagName).toBe('SELECT');
    expect(screen.getByLabelText('How to fly there').tagName).toBe('SELECT');
    expect(screen.getByLabelText('Event seed')).toHaveValue(42);
    // No unlabelled form controls anywhere on the page.
    for (const el of document.querySelectorAll('input, select, textarea')) {
      expect(el).toHaveAccessibleName();
    }
  });

  it('is keyboard operable: Tab reaches the controls in order and selects change the engine results', async () => {
    const { user } = renderApp();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveFocus();
    const seen = [];
    for (
      let i = 0;
      i < 30 && document.activeElement !== screen.getByLabelText('Launch window');
      i++
    ) {
      await user.tab();
      seen.push(document.activeElement);
    }
    const order = [
      screen.getByRole('link', { name: 'Mars Mission Control' }),
      screen.getByLabelText('Graphics'),
      screen.getByRole('button', { name: 'Reduce motion' }),
      screen.getByRole('button', { name: 'Fly the mission' }),
      screen.getByLabelText('Crew size'),
      screen.getByLabelText('Launch window'),
    ].map((el) => seen.indexOf(el));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);

    const win = screen.getByLabelText('Launch window');
    expect([...win.options].map((o) => o.value)).toEqual([
      '2026-11',
      '2028-12',
      '2031-01',
      '2033-03',
      '2035-07',
    ]);
    expect(win).toHaveValue('2028-12');
    expect(screen.getByLabelText('Launch window')).toHaveAccessibleDescription(/named after 2029/);

    const launchesOf = (name) =>
      within(screen.getByRole('article', { name })).getByText('Launches').nextSibling.textContent;
    const chemBefore = launchesOf('Chemical');
    const shipBefore = launchesOf('Starship');
    await user.selectOptions(screen.getByLabelText('Launch rocket'), 'new-glenn');
    expect(launchesOf('Chemical')).not.toBe(chemBefore); // more, smaller launches
    expect(launchesOf('Starship')).toBe(shipBefore); // Starship always flies on Starship
  });

  it('the textbook transfer gives every ship the same flight time; sliders speak their value', async () => {
    const { user } = renderApp();
    await user.selectOptions(screen.getByLabelText('How to fly there'), 'hohmann');
    const transits = ['Chemical', 'Nuclear Thermal', 'Starship'].map(
      (name) =>
        within(screen.getByRole('article', { name })).getByText('Flight to Mars').nextSibling
          .textContent,
    );
    expect(new Set(transits).size).toBe(1);
    fireEvent.change(screen.getByLabelText('Crew size'), { target: { value: '6' } });
    expect(screen.getByLabelText('Crew size')).toHaveAttribute('aria-valuetext', '6 crew');
  });

  it('shows neutral, engine-generated trade-offs with explained success factors', () => {
    renderApp();
    expect(
      screen.getByRole('heading', { name: 'What you gain and what it costs' }),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/DOMINATES|superior|bone loss/i);
    expect(screen.getAllByText(/Why [\d.]+% success\?/)).toHaveLength(3);
    expect(screen.getAllByText(/★ best/).length).toBeGreaterThan(3);
  });

  it('vehicle include toggles use aria-pressed and keep at least one vehicle', async () => {
    const { user } = renderApp();
    const toggle = screen.getByRole('button', { name: /In comparison: Nuclear Thermal/ });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await user.click(toggle);
    expect(
      screen.getByRole('button', { name: /Add to comparison: Nuclear Thermal/ }),
    ).toHaveAttribute('aria-pressed', 'false');
    await user.click(screen.getByRole('button', { name: /In comparison: Chemical/ }));
    expect(screen.getByRole('button', { name: /In comparison: Starship/ })).toBeDisabled();
  });

  it('picking a ship updates the answer, the timeline and the maths', async () => {
    const { user } = renderApp();
    expect(
      screen.getByRole('heading', { name: /It works, with [\d.]+ km\/s to spare/ }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Nuclear Thermal/ }));
    expect(screen.getByRole('button', { name: 'Launch all 3 ships' })).toBeEnabled();
    expect(screen.getByText(/You start in the nuclear ship and can switch any time/)).toBeVisible();
    expect(screen.getByText('Show the math for the nuclear ship')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Mission dates' })).toHaveTextContent(/Home/);
  });

  it('every ship leaves on the same day, and the plan says what that costs', async () => {
    const { user } = renderApp();
    const leaves = async (name) => {
      await user.click(screen.getByRole('radio', { name }));
      return screen.getByText(/^\d+ \w+ \d{4} to \d+ \w+ \d{4}$/).textContent.split(' to ')[0];
    };
    const days = [];
    for (const name of [/Chemical/, /Nuclear Thermal/, /Starship/]) days.push(await leaves(name));
    expect(new Set(days).size).toBe(1);
    expect(screen.getByText(/^Alone, from .* \d+ days$/)).toBeInTheDocument();
  });

  it('ships left out of the comparison do not fly', async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole('button', { name: /In comparison: Starship/ }));
    expect(screen.getByRole('button', { name: 'Launch all 2 ships' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: /In comparison: Nuclear Thermal/ }));
    expect(screen.getByRole('button', { name: 'Fly the chemical ship' })).toBeEnabled();
  });

  it('hand-picked dates are used, and impossible ones are explained instead of flown', async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole('tab', { name: 'Launch dates' }));
    fireEvent.change(screen.getByLabelText('Launch day'), { target: { value: '2028-12-10' } });
    fireEvent.change(screen.getByLabelText('Arrival day, Chemical'), {
      target: { value: '2029-07-20' },
    });
    await user.click(screen.getByRole('button', { name: 'Use these dates' }));
    expect(screen.getByLabelText('How to fly there')).toHaveValue('dates');
    expect(screen.getByText('10 Dec 2028 to 20 Jul 2029')).toBeInTheDocument();
    // The others leave that day too, but arrive when they can; ticking the box makes it a test.
    await user.click(screen.getByRole('radio', { name: /Nuclear Thermal/ }));
    expect(screen.getByText(/^10 Dec 2028 to /)).not.toHaveTextContent('20 Jul 2029');
    await user.click(screen.getByRole('radio', { name: /Chemical/ }));
    await user.click(screen.getByLabelText(/Same arrival day for every ship/));
    await user.click(screen.getByRole('button', { name: 'Use these dates' }));
    await user.click(screen.getByRole('radio', { name: /Nuclear Thermal/ }));
    expect(screen.getByText('10 Dec 2028 to 20 Jul 2029')).toBeInTheDocument();
    await user.click(screen.getByLabelText(/Same arrival day for every ship/));
    await user.click(screen.getByRole('radio', { name: /Chemical/ }));
    fireEvent.change(screen.getByLabelText('Launch day'), { target: { value: '2028-10-01' } });
    fireEvent.change(screen.getByLabelText('Arrival day, Chemical'), {
      target: { value: '2029-01-10' },
    });
    await user.click(screen.getByRole('button', { name: 'Use these dates' }));
    expect(screen.getByRole('heading', { name: 'This plan does not work.' })).toBeInTheDocument();
    // The other two can still go that day.
    expect(screen.getAllByRole('button', { name: 'Launch the other 2 ships' })[0]).toBeEnabled();
    await user.click(screen.getByLabelText(/Same arrival day for every ship/));
    await user.click(screen.getByRole('button', { name: 'Use these dates' }));
    expect(screen.getByRole('button', { name: 'Fly the chemical ship' })).toBeDisabled();
  });

  it('compares itself with NASA’s handbook on the page', () => {
    renderApp();
    const rows = within(screen.getByRole('region', { name: 'Comparison with NASA' }))
      .getAllByRole('row')
      .slice(2);
    expect(rows).toHaveLength(6);
    for (const r of rows) {
      const [c3, mine, v, myV] = within(r)
        .getAllByRole('cell')
        .map((c) => Number(c.textContent));
      expect(Math.abs(mine - c3)).toBeLessThan(0.021);
      expect(Math.abs(myV - v)).toBeLessThan(0.011);
    }
  });
});

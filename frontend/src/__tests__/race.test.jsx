import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RaceBoard from '../components/flight/RaceBoard.jsx';
import { drawLabels } from '../components/scene/drawLabels.js';
import { buildRace } from '../flight/race.js';
import { buildMissionResults } from '../model/fleet.js';
import { spread } from '../scene/core/spread.js';
import { initialState } from '../state/missionReducer.js';

const race = buildRace(buildMissionResults(initialState.config).rockets);
const show = (key, clock, onRide = () => {}) =>
  render(<RaceBoard race={race} you={key} state={race.get(key).at(clock)} onRide={onRide} />);

describe('the board of all ships', () => {
  it('lists every ship with its speed and marks the one you are in', () => {
    show('nuclear', 16);
    const board = screen.getByRole('region', { name: 'All ships, live' });
    const rows = within(board).getAllByRole('button');
    expect(rows).toHaveLength(3);
    expect(rows.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    expect(rows[1]).toHaveAccessibleName(
      /^You ride in Nuclear Thermal\. 139 days to Mars\. \d+\.\d\d km\/s\./,
    );
    expect(rows[2]).toHaveAccessibleName(/^Ride in Starship\. .* ahead, engines on\.$/);
    expect(screen.getByRole('img', { name: /Speed since ignition/ })).toBeInTheDocument();
  });

  it('a click on another ship rides over to it', async () => {
    const onRide = vi.fn();
    show('chemical', 60, onRide);
    await userEvent.click(screen.getByRole('button', { name: /^Ride in Starship/ }));
    expect(onRide).toHaveBeenCalledWith('starship');
    expect(screen.getByRole('img', { name: /Million km ahead of Chemical/ })).toBeInTheDocument();
  });

  it.each([1, 20, 41, 50, 78, 90, 110, 150, 182])('draws the chart at %s s for every ship', (c) => {
    for (const { rocket } of race.plans) {
      const { container, unmount } = show(rocket.key, c);
      const dots = [...container.querySelectorAll('circle')];
      expect(dots).toHaveLength(3);
      for (const d of dots) {
        expect(Number(d.getAttribute('cx'))).toBeGreaterThanOrEqual(0);
        expect(Number(d.getAttribute('cx'))).toBeLessThanOrEqual(276);
        expect(Number(d.getAttribute('cy'))).toBeLessThanOrEqual(126);
      }
      expect(container.innerHTML).not.toMatch(/NaN|undefined|Infinity/);
      unmount();
    }
  });
});

describe('names in the picture', () => {
  it('are moved apart when they would cover each other, and planets keep their place', () => {
    const labels = spread(
      [
        { id: 'mars', text: 'Mars', x: 50, y: 50 },
        { id: 'a', kind: 'ship', text: 'Chemical 26.5 km/s', x: 50, y: 50 },
        { id: 'b', kind: 'ship', text: 'Nuclear 27.0 km/s', x: 50.4, y: 50.5 },
        { id: 'c', kind: 'ship', text: 'Starship 26.7 km/s', x: 5, y: 50 },
      ],
      1000,
      800,
    );
    const y = Object.fromEntries(labels.map((l) => [l.id, (l.y / 100) * 800]));
    expect(y.mars).toBe(400);
    expect(y.c).toBe(400); // far to the left: nothing in the way
    const column = [y.mars, y.a, y.b].sort((a, b) => a - b);
    expect(column[1] - column[0]).toBeGreaterThan(20);
    expect(column[2] - column[1]).toBeGreaterThan(20);
  });

  it('carry the ship they belong to, so they can be clicked', () => {
    const host = document.createElement('div');
    drawLabels(host, [
      {
        id: 'ship-starship',
        ship: 'starship',
        kind: 'ship',
        color: '#B39B25',
        text: 'Starship',
        x: 10,
        y: 20,
      },
    ]);
    const el = host.querySelector('.scene-label');
    expect(el.dataset.ship).toBe('starship');
    expect(el.style.getPropertyValue('--ship')).toBe('#B39B25');
    drawLabels(host, []);
    expect(el.hidden).toBe(true);
  });
});

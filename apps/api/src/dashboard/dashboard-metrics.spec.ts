import { dashboardWindow, metricChangePercent } from './dashboard.service';

describe('dashboard metric formulas', () => {
  it.each([
    [15, 10, 50],
    [5, 10, -50],
    [2, 3, -33.3],
    [0, 0, 0],
    [4, 0, null],
  ])(
    'compares %s with %s without inventing a zero baseline',
    (current, previous, expected) => {
      expect(metricChangePercent(current, previous)).toBe(expected);
    },
  );

  it.each([
    ['7d', 7],
    ['30d', 30],
    ['90d', 90],
  ] as const)('builds equal current and prior %s windows', (range, days) => {
    const end = new Date('2026-08-24T18:30:00.000Z');
    const window = dashboardWindow(range, end);
    const expectedMilliseconds = days * 86_400_000;

    expect(window.days).toBe(days);
    expect(window.end.getTime() - window.start.getTime()).toBe(
      expectedMilliseconds,
    );
    expect(window.start.getTime() - window.previousStart.getTime()).toBe(
      expectedMilliseconds,
    );
  });
});

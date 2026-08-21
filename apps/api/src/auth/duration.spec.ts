import { durationToMilliseconds } from './duration';

describe('durationToMilliseconds', () => {
  it.each([
    ['45s', 45_000],
    ['30m', 1_800_000],
    ['12h', 43_200_000],
    ['7d', 604_800_000],
  ])('converts %s for cookie lifetime', (duration, expected) => {
    expect(durationToMilliseconds(duration)).toBe(expected);
  });

  it('rejects unsupported JWT duration forms instead of drifting silently', () => {
    expect(() => durationToMilliseconds('forever')).toThrow(
      'Unsupported duration',
    );
  });
});

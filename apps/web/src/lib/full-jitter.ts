export function fullJitterDelay(
  attempt: number,
  minDelayMs = 1_000,
  maxDelayMs = 30_000,
  random: () => number = Math.random,
) {
  const ceiling = Math.min(maxDelayMs, minDelayMs * 2 ** attempt);
  return Math.floor(random() * ceiling);
}

/** Wilder's RSI. Period shortens to available history until 14 closes of change exist. */
export function wilderRsi(closes: number[], period = 14): Array<number | null> {
  const n = closes.length;
  const out: Array<number | null> = Array(n).fill(null);
  if (n < 2) return out;

  const gains: number[] = [];
  const losses: number[] = [];
  for (let i = 1; i < n; i++) {
    const ch = closes[i]! - closes[i - 1]!;
    gains.push(Math.max(ch, 0));
    losses.push(Math.max(-ch, 0));
  }

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i < n; i++) {
    if (i < period) {
      // Expanding SMA window until Wilder's seed length is reached.
      avgGain = mean(gains.slice(0, i));
      avgLoss = mean(losses.slice(0, i));
    } else if (i === period) {
      avgGain = mean(gains.slice(0, period));
      avgLoss = mean(losses.slice(0, period));
    } else {
      avgGain = (avgGain * (period - 1) + gains[i - 1]!) / period;
      avgLoss = (avgLoss * (period - 1) + losses[i - 1]!) / period;
    }
    out[i] = rsiFromAverages(avgGain, avgLoss);
  }
  return out;
}

function rsiFromAverages(avgGain: number, avgLoss: number): number {
  if (avgLoss === 0) return avgGain > 0 ? 100 : 50;
  if (avgGain === 0) return 0;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** Population standard deviation (TA convention, same family as Bollinger). */
export function stdevPop(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  let acc = 0;
  for (const x of xs) acc += (x - m) ** 2;
  return Math.sqrt(acc / xs.length);
}

export function sma(xs: number[]): number {
  return mean(xs);
}

/**
 * 20-day range position, 0–100.
 * Window is last `window` bars, or all available if fewer (min `minBars`).
 */
export function rangePosition(
  highs: number[],
  lows: number[],
  closes: number[],
  index: number,
  window = 20,
  minBars = 5,
): number | null {
  if (index < minBars - 1) return null;
  const start = Math.max(0, index - window + 1);
  let hi = -Infinity;
  let lo = Infinity;
  for (let i = start; i <= index; i++) {
    hi = Math.max(hi, highs[i]!);
    lo = Math.min(lo, lows[i]!);
  }
  if (!Number.isFinite(hi) || !Number.isFinite(lo)) return null;
  if (hi === lo) return 50;
  return (100 * (closes[index]! - lo)) / (hi - lo);
}

/**
 * MA deviation mapped to 0–100 via 50 + 50 * tanh(z / 2),
 * z = (close - SMA) / stdev of close over the same window.
 */
export function maDeviationScore(
  closes: number[],
  index: number,
  window = 20,
  minBars = 5,
): number | null {
  if (index < minBars - 1) return null;
  const start = Math.max(0, index - window + 1);
  const slice = closes.slice(start, index + 1);
  const m = sma(slice);
  const s = stdevPop(slice);
  const z = s === 0 ? 0 : (closes[index]! - m) / s;
  return 50 + 50 * Math.tanh(z / 2);
}

export function clamp(n: number, lo = 0, hi = 100): number {
  return Math.min(hi, Math.max(lo, n));
}

/**
 * Mid-rank percentile of `value` in `sample`, 0–100.
 * (count(strictly less) + 0.5 * count(equal)) / count * 100
 * Percentile 0 = most negative in sample, 100 = most positive.
 */
export function percentileRank(value: number, sample: readonly number[]): number | null {
  const count = sample.length;
  if (count === 0) return null;
  let less = 0;
  let equal = 0;
  for (const x of sample) {
    if (x < value) less += 1;
    else if (x === value) equal += 1;
  }
  return ((less + 0.5 * equal) / count) * 100;
}

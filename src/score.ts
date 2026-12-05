import { clamp, maDeviationScore, percentileRank, rangePosition, wilderRsi } from "./indicators";
import type { Bar, DayScore, HourlyWindow, RegimeId } from "./types";

/** Fallback 3-component weights when hourly runScore is unavailable. */
export const W_RSI = 0.4;
export const W_RANGE = 0.35;
export const W_MA = 0.25;

/** 4-component weights when runScore is available. */
export const W4_RSI = 0.3;
export const W4_RANGE = 0.25;
export const W4_MA = 0.2;
export const W4_RUN = 0.25;

export const FULL_WINDOW = 20;
export const MIN_BARS = 5;

export const HOURLY_HORIZONS = [12, 24, 48, 96] as const;
export type HourlyHorizon = (typeof HOURLY_HORIZONS)[number];

export const RUN_HORIZON_WEIGHTS: Record<HourlyHorizon, number> = {
  12: 0.4,
  24: 0.3,
  48: 0.2,
  96: 0.1,
};

export const REGIME_META: Record<
  RegimeId,
  { label: string; en: string; hint: string; min: number; max: number }
> = {
  too_cold: { label: "过冷", en: "TOO COLD", hint: "综合分 < 20", min: 0, max: 20 },
  cold: { label: "冷", en: "COLD", hint: "20 ≤ 综合分 < 40", min: 20, max: 40 },
  neutral: { label: "中性", en: "NEUTRAL", hint: "40 ≤ 综合分 < 60", min: 40, max: 60 },
  hot: { label: "热", en: "HOT", hint: "60 ≤ 综合分 < 80", min: 60, max: 80 },
  too_hot: { label: "过热", en: "TOO HOT", hint: "综合分 ≥ 80", min: 80, max: 100 },
};

export function regimeFromScore(score: number): RegimeId {
  if (score < 20) return "too_cold";
  if (score < 40) return "cold";
  if (score < 60) return "neutral";
  if (score < 80) return "hot";
  return "too_hot";
}

function windowFor(closes: number[], n: HourlyHorizon): HourlyWindow {
  if (closes.length < n + 1) {
    return { n, ret: null, percentile: null };
  }
  const rets: number[] = [];
  for (let i = n; i < closes.length; i++) {
    const prev = closes[i - n];
    const cur = closes[i];
    if (prev === undefined || cur === undefined || prev === 0) continue;
    rets.push(cur / prev - 1);
  }
  const last = closes.length - 1;
  const prev = closes[last - n];
  const cur = closes[last];
  if (prev === undefined || cur === undefined || prev === 0 || rets.length === 0) {
    return { n, ret: null, percentile: null };
  }
  const ret = cur / prev - 1;
  return { n, ret, percentile: percentileRank(ret, rets) };
}

export function combinedRunScore(windows: HourlyWindow[]): number | null {
  let acc = 0;
  let wsum = 0;
  for (const w of windows) {
    if (w.percentile == null) continue;
    const wt = RUN_HORIZON_WEIGHTS[w.n];
    acc += wt * w.percentile;
    wsum += wt;
  }
  if (wsum === 0) return null;
  return acc / wsum;
}

export function evaluateHourlyRun(hourlyBars: Bar[]): {
  windows: HourlyWindow[];
  runScore: number | null;
} {
  const closes = hourlyBars.map((b) => b.close);
  const windows: HourlyWindow[] = HOURLY_HORIZONS.map((n) => windowFor(closes, n));
  return { windows, runScore: combinedRunScore(windows) };
}

function runScoreAsOf(hourlyBars: Bar[], date: string): number | null {
  const slice: Bar[] = [];
  for (const b of hourlyBars) {
    if (b.date <= date) slice.push(b);
  }
  return evaluateHourlyRun(slice).runScore;
}

export function scoreBars(bars: Bar[], hourlyBars: Bar[] | null = null): DayScore[] {
  const closes = bars.map((b) => b.close);
  const highs = bars.map((b) => b.high);
  const lows = bars.map((b) => b.low);
  const rsiArr = wilderRsi(closes, 14);
  const lastIdx = bars.length - 1;
  const latestRun =
    hourlyBars && hourlyBars.length > 0 ? evaluateHourlyRun(hourlyBars).runScore : null;

  return bars.map((bar, i) => {
    const rsi = rsiArr[i] ?? null;
    const rangePos = rangePosition(highs, lows, closes, i, FULL_WINDOW, MIN_BARS);
    const maDev = maDeviationScore(closes, i, FULL_WINDOW, MIN_BARS);
    const windowLen = Math.min(i + 1, FULL_WINDOW);
    const shortSample = windowLen < FULL_WINDOW;
    const runScore =
      hourlyBars == null || hourlyBars.length === 0
        ? null
        : i === lastIdx
          ? latestRun
          : runScoreAsOf(hourlyBars, bar.date);
    const ready =
      rsi != null &&
      rangePos != null &&
      maDev != null &&
      i >= MIN_BARS - 1;

    if (!ready) {
      return {
        bar,
        rsi,
        rangePos,
        maDev,
        runScore,
        score: null,
        regime: null,
        shortSample: true,
      };
    }

    const score =
      runScore != null
        ? clamp(W4_RSI * rsi + W4_RANGE * rangePos + W4_MA * maDev + W4_RUN * runScore)
        : clamp(W_RSI * rsi + W_RANGE * rangePos + W_MA * maDev);
    return {
      bar,
      rsi,
      rangePos,
      maDev,
      runScore,
      score,
      regime: regimeFromScore(score),
      shortSample,
    };
  });
}

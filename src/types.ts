export type RegimeId = "too_cold" | "cold" | "neutral" | "hot" | "too_hot";

export interface Bar {
  /** Unix seconds (session timestamp from Yahoo). */
  time: number;
  /** Calendar date in America/New_York, YYYY-MM-DD. */
  date: string;
  open: number;
  high: number;
  low: number;
  /** Adjusted close when available, otherwise close. */
  close: number;
  volume: number;
}

export interface Snapshot {
  symbol: string;
  name: string;
  currency: string;
  lastPrice: number;
  previousClose: number | null;
  marketTime: number;
  timezone: string;
  bars: Bar[];
  source: "live" | "fallback";
  fetchNote?: string;
  /** Hourly-only: RTH filter outcome. */
  sessionNote?: string;
}

export interface ComponentScores {
  rsi: number;
  rangePos: number;
  maDev: number;
  runScore?: number | null;
}

export interface HourlyWindow {
  n: 12 | 24 | 48 | 96;
  /** close[t] / close[t-N] - 1 */
  ret: number | null;
  /** Mid-rank percentile of ret among historical N-bar returns, 0–100. */
  percentile: number | null;
}

export interface HourlyRunView {
  barCount: number;
  source: Snapshot["source"];
  fetchNote?: string;
  sessionNote?: string;
  windows: HourlyWindow[];
  runScore: number | null;
}

export interface DayScore {
  bar: Bar;
  rsi: number | null;
  rangePos: number | null;
  maDev: number | null;
  runScore: number | null;
  score: number | null;
  regime: RegimeId | null;
  shortSample: boolean;
}

export interface YahooChartResponse {
  chart: {
    result: YahooChartResult[] | null;
    error: { code: string; description: string } | null;
  };
}

export interface YahooChartResult {
  meta: {
    currency?: string;
    symbol?: string;
    exchangeTimezoneName?: string;
    gmtoffset?: number;
    regularMarketPrice?: number;
    regularMarketTime?: number;
    previousClose?: number;
    chartPreviousClose?: number;
    dataGranularity?: string;
    longName?: string;
    shortName?: string;
  };
  timestamp: number[];
  indicators: {
    quote: Array<{
      open: Array<number | null>;
      high: Array<number | null>;
      low: Array<number | null>;
      close: Array<number | null>;
      volume: Array<number | null>;
    }>;
    adjclose?: Array<{ adjclose: Array<number | null> }>;
  };
}

export interface FallbackFile {
  symbol: string;
  name: string;
  currency: string;
  regularMarketPrice: number;
  regularMarketTime: number;
  timezone: string;
  previousClose?: number | null;
  fetchedAt?: string;
  bars: Array<{
    t: number;
    date: string;
    open: number;
    high: number;
    low: number;
    close: number;
    adjClose: number;
    volume: number;
  }>;
}

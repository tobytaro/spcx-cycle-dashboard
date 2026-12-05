import type {
  Bar,
  FallbackFile,
  Snapshot,
  YahooChartResponse,
  YahooChartResult,
} from "./types";

const SYMBOL = "SPCX";
const CHART_PATH = `/v8/finance/chart/${SYMBOL}`;
const FALLBACK_URL = "/spcx-daily.json";
const HOURLY_FALLBACK_URL = "/spcx-hourly.json";

const LIVE_QUERIES = [
  "range=max&interval=1d&includeAdjustedClose=true",
  "range=3mo&interval=1d&includeAdjustedClose=true",
  "range=ytd&interval=1d&includeAdjustedClose=true",
];

const HOURLY_QUERIES = [
  "range=3mo&interval=1h",
  "range=3mo&interval=1h&includeAdjustedClose=true",
];

const PROXY_PREFIXES = ["/api/yahoo1", "/api/yahoo2", "/api/yahoo"];

function nyDate(unixSeconds: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(unixSeconds * 1000));
}

function nyMinutesFromMidnight(unixSeconds: number): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const bag: Record<string, string> = {};
  for (const p of dtf.formatToParts(new Date(unixSeconds * 1000))) {
    if (p.type !== "literal") bag[p.type] = p.value;
  }
  return Number(bag.hour) * 60 + Number(bag.minute);
}

/** Regular NASDAQ session: NY 9:30–16:00 inclusive. */
function isRegularHours(unixSeconds: number): boolean {
  const mins = nyMinutesFromMidnight(unixSeconds);
  return mins >= 9 * 60 + 30 && mins <= 16 * 60;
}

function filterRegularHours(bars: Bar[]): { bars: Bar[]; sessionNote?: string } {
  if (bars.length === 0) return { bars };
  const rth = bars.filter((b) => isRegularHours(b.time));
  if (rth.length === bars.length) {
    return { bars: rth };
  }
  if (rth.length < bars.length * 0.5) {
    return {
      bars,
      sessionNote: `常规时段过滤会丢掉大部分小时线（${rth.length}/${bars.length}），已保留全部`,
    };
  }
  return {
    bars: rth,
    sessionNote: `已剔除 ${bars.length - rth.length} 根盘前/盘后小时线，保留 ${rth.length} 根常规时段`,
  };
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function aggregateHourlyToDaily(result: YahooChartResult): YahooChartResult {
  const quote = result.indicators.quote[0];
  const adjArr = result.indicators.adjclose?.[0]?.adjclose;
  if (!quote) return result;

  type Acc = {
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    adj: number | null;
    volume: number;
  };

  const byDate = new Map<string, Acc>();
  for (let i = 0; i < result.timestamp.length; i++) {
    const t = result.timestamp[i];
    if (t == null) continue;
    const o = quote.open[i];
    const h = quote.high[i];
    const l = quote.low[i];
    const c = quote.close[i];
    const v = quote.volume[i];
    const a = adjArr?.[i] ?? null;
    if (!isFiniteNumber(c) && !isFiniteNumber(a)) continue;
    if (!isFiniteNumber(h) || !isFiniteNumber(l)) continue;
    const date = nyDate(t);
    const close = isFiniteNumber(c) ? c : (a as number);
    const open = isFiniteNumber(o) ? o : close;
    const vol = isFiniteNumber(v) ? v : 0;
    const adj = isFiniteNumber(a) ? a : close;
    const existing = byDate.get(date);
    if (!existing) {
      byDate.set(date, {
        time: t,
        open,
        high: h,
        low: l,
        close,
        adj,
        volume: vol,
      });
    } else {
      existing.high = Math.max(existing.high, h);
      existing.low = Math.min(existing.low, l);
      existing.close = close;
      existing.adj = adj;
      existing.volume += vol;
      // keep first open; last close/adj
    }
  }

  const rows = [...byDate.values()];
  return {
    ...result,
    meta: { ...result.meta, dataGranularity: "1d" },
    timestamp: rows.map((r) => r.time),
    indicators: {
      quote: [
        {
          open: rows.map((r) => r.open),
          high: rows.map((r) => r.high),
          low: rows.map((r) => r.low),
          close: rows.map((r) => r.close),
          volume: rows.map((r) => r.volume),
        },
      ],
      adjclose: [{ adjclose: rows.map((r) => r.adj) }],
    },
  };
}

function looksIntraday(result: YahooChartResult): boolean {
  const gran = result.meta.dataGranularity ?? "";
  if (["1h", "30m", "15m", "5m", "2m", "1m"].includes(gran)) return true;
  if (result.timestamp.length < 3) return false;
  const diffs: number[] = [];
  for (let i = 1; i < result.timestamp.length; i++) {
    const a = result.timestamp[i - 1];
    const b = result.timestamp[i];
    if (a != null && b != null) diffs.push(b - a);
  }
  diffs.sort((x, y) => x - y);
  const median = diffs[Math.floor(diffs.length / 2)] ?? 0;
  return median > 0 && median < 20 * 3600;
}

function resultToBars(result: YahooChartResult, mode: "daily" | "hourly" = "daily"): Bar[] {
  const src =
    mode === "hourly" ? result : looksIntraday(result) ? aggregateHourlyToDaily(result) : result;

  const quote = src.indicators.quote[0];
  const adjArr = src.indicators.adjclose?.[0]?.adjclose;
  if (!quote) return [];

  const bars: Bar[] = [];
  for (let i = 0; i < src.timestamp.length; i++) {
    const t = src.timestamp[i];
    const rawClose = quote.close[i];
    const adj = adjArr?.[i];
    const close = isFiniteNumber(adj)
      ? adj
      : isFiniteNumber(rawClose)
        ? rawClose
        : null;
    const high = quote.high[i];
    const low = quote.low[i];
    const open = quote.open[i];
    if (t == null || close == null || !isFiniteNumber(high) || !isFiniteNumber(low)) {
      continue;
    }
    const factor =
      isFiniteNumber(adj) && isFiniteNumber(rawClose) && rawClose !== 0
        ? adj / rawClose
        : 1;
    bars.push({
      time: t,
      date: nyDate(t),
      open: isFiniteNumber(open) ? open * factor : close,
      high: high * factor,
      low: low * factor,
      close,
      volume: isFiniteNumber(quote.volume[i]) ? (quote.volume[i] as number) : 0,
    });
  }
  return bars;
}

function snapshotFromResult(
  result: YahooChartResult,
  source: Snapshot["source"],
  note?: string,
  mode: "daily" | "hourly" = "daily",
): Snapshot {
  let bars = resultToBars(result, mode);
  let sessionNote: string | undefined;
  if (mode === "hourly") {
    const filtered = filterRegularHours(bars);
    bars = filtered.bars;
    sessionNote = filtered.sessionNote;
  }
  if (bars.length === 0) {
    throw new Error("行情为空");
  }
  const last = bars[bars.length - 1]!;
  const prev = bars.length > 1 ? bars[bars.length - 2]!.close : null;
  const meta = result.meta;
  return {
    symbol: meta.symbol ?? SYMBOL,
    name: meta.longName ?? meta.shortName ?? "Space Exploration Technologies Corp.",
    currency: meta.currency ?? "USD",
    lastPrice: isFiniteNumber(meta.regularMarketPrice) ? meta.regularMarketPrice : last.close,
    previousClose: isFiniteNumber(meta.previousClose)
      ? meta.previousClose
      : prev,
    marketTime: isFiniteNumber(meta.regularMarketTime) ? meta.regularMarketTime : last.time,
    timezone: meta.exchangeTimezoneName ?? "America/New_York",
    bars,
    source,
    fetchNote: note,
    sessionNote,
  };
}

async function fetchJson<T>(url: string, timeoutMs = 8000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function tryLive(): Promise<Snapshot> {
  const errors: string[] = [];
  for (const prefix of PROXY_PREFIXES) {
    for (const query of LIVE_QUERIES) {
      const url = `${prefix}${CHART_PATH}?${query}`;
      try {
        const body = await fetchJson<YahooChartResponse>(url);
        const err = body.chart?.error;
        const result = body.chart?.result?.[0];
        if (err) {
          errors.push(`${prefix} ${query}: ${err.description}`);
          continue;
        }
        if (!result) {
          errors.push(`${prefix} ${query}: empty result`);
          continue;
        }
        const gran = result.meta.dataGranularity ?? "";
        // Prefer true daily; if max returns hourly, keep looking for a 1d payload.
        if (gran !== "1d" && query.includes("range=max")) {
          errors.push(`${prefix} max→${gran}, try next`);
          continue;
        }
        return snapshotFromResult(result, "live", `Yahoo ${prefix} ${query}`);
      } catch (e) {
        errors.push(`${prefix} ${query}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
  throw new Error(errors.slice(-3).join(" · "));
}

function snapshotFromFallback(
  file: FallbackFile,
  fallbackLabel = "本地备份 public/spcx-daily.json",
  rth = false,
): Snapshot {
  let bars: Bar[] = file.bars
    .filter((b) => isFiniteNumber(b.adjClose) || isFiniteNumber(b.close))
    .map((b) => ({
      time: b.t,
      date: b.date,
      open: b.open,
      high: b.high,
      low: b.low,
      close: isFiniteNumber(b.adjClose) ? b.adjClose : b.close,
      volume: b.volume,
    }));
  if (bars.length === 0) throw new Error("本地备份为空");
  let sessionNote: string | undefined;
  if (rth) {
    const filtered = filterRegularHours(bars);
    bars = filtered.bars;
    sessionNote = filtered.sessionNote;
    if (bars.length === 0) throw new Error("本地备份为空");
  }
  const last = bars[bars.length - 1]!;
  const prev = bars.length > 1 ? bars[bars.length - 2]!.close : null;
  return {
    symbol: file.symbol,
    name: file.name,
    currency: file.currency,
    lastPrice: isFiniteNumber(file.regularMarketPrice)
      ? file.regularMarketPrice
      : last.close,
    previousClose: isFiniteNumber(file.previousClose) ? file.previousClose : prev,
    marketTime: file.regularMarketTime || last.time,
    timezone: file.timezone || "America/New_York",
    bars,
    source: "fallback",
    fetchNote: file.fetchedAt ? `本地备份 ${file.fetchedAt}` : fallbackLabel,
    sessionNote,
  };
}

export async function loadSnapshot(): Promise<Snapshot> {
  try {
    return await tryLive();
  } catch (liveErr) {
    try {
      const file = await fetchJson<FallbackFile>(FALLBACK_URL, 4000);
      const snap = snapshotFromFallback(file);
      snap.fetchNote = `实时行情失败（${liveErr instanceof Error ? liveErr.message : "network"}），已改用本地备份`;
      return snap;
    } catch {
      throw liveErr instanceof Error ? liveErr : new Error("无法获取 SPCX 行情");
    }
  }
}

async function tryLiveHourly(): Promise<Snapshot> {
  const errors: string[] = [];
  for (const prefix of PROXY_PREFIXES) {
    for (const query of HOURLY_QUERIES) {
      const url = `${prefix}${CHART_PATH}?${query}`;
      try {
        const body = await fetchJson<YahooChartResponse>(url);
        const err = body.chart?.error;
        const result = body.chart?.result?.[0];
        if (err) {
          errors.push(`${prefix} ${query}: ${err.description}`);
          continue;
        }
        if (!result) {
          errors.push(`${prefix} ${query}: empty result`);
          continue;
        }
        const gran = result.meta.dataGranularity ?? "";
        if (gran !== "1h" && !looksIntraday(result)) {
          errors.push(`${prefix} ${query}→${gran || "unknown"}, skip`);
          continue;
        }
        return snapshotFromResult(result, "live", `Yahoo ${prefix} ${query}`, "hourly");
      } catch (e) {
        errors.push(`${prefix} ${query}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
  throw new Error(errors.slice(-3).join(" · "));
}

export async function loadHourlySnapshot(): Promise<Snapshot> {
  try {
    return await tryLiveHourly();
  } catch (liveErr) {
    try {
      const file = await fetchJson<FallbackFile>(HOURLY_FALLBACK_URL, 4000);
      const snap = snapshotFromFallback(file, "本地备份 public/spcx-hourly.json", true);
      snap.fetchNote = `实时小时线失败（${liveErr instanceof Error ? liveErr.message : "network"}），已改用本地备份`;
      return snap;
    } catch {
      throw liveErr instanceof Error ? liveErr : new Error("无法获取 SPCX 小时线");
    }
  }
}

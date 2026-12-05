import { mountPriceChart, type ChartHandle } from "./chart";
import {
  formatAsOf,
  formatPct,
  formatPrice,
  formatScore,
  formatVolume,
  weekdayShort,
} from "./format";
import { REGIME_META, W4_MA, W4_RANGE, W4_RSI, W4_RUN, W_MA, W_RANGE, W_RSI } from "./score";
import type { DayScore, HourlyRunView, HourlyWindow, RegimeId, Snapshot } from "./types";

export interface ViewModel {
  snapshot: Snapshot;
  days: DayScore[];
  latest: DayScore;
  hourly: HourlyRunView | null;
}

const REGIME_ORDER: RegimeId[] = ["too_cold", "cold", "neutral", "hot", "too_hot"];

export function renderShell(root: HTMLElement): void {
  root.innerHTML = `
    <div class="orb orb-a"></div>
    <div class="orb orb-b"></div>
    <div class="app">
      <header class="top">
        <div class="brand">
          <div class="mark" aria-hidden="true">
            <span class="mark-core"></span>
          </div>
          <div>
            <h1>SPCX 价格周期看板</h1>
            <p class="sub">Space Exploration Technologies · NASDAQ: SPCX</p>
          </div>
        </div>
        <div class="quote" id="quote">
          <div class="quote-skeleton">载入行情…</div>
        </div>
      </header>
      <div id="banner" class="banner hidden" role="status"></div>
      <main id="main">
        <div class="loading-panel">正在拉取日线 / 小时线并计算周期温度…</div>
      </main>
      <footer class="foot">
        非投资建议。周期分基于 RSI、20日区间位置、均线偏离、小时连续涨幅 12/24/48/96 交易小时，样本自 2026-06-12 IPO 起。
      </footer>
    </div>
  `;
}

export function renderError(root: HTMLElement, message: string, onRetry: () => void): void {
  const main = root.querySelector("#main");
  if (!main) return;
  main.innerHTML = `
    <section class="panel error-panel">
      <p class="error-kicker">行情不可用</p>
      <h2>无法计算周期温度</h2>
      <p class="muted">${escapeHtml(message)}</p>
      <button type="button" class="btn" id="retry">重试</button>
    </section>
  `;
  main.querySelector("#retry")?.addEventListener("click", onRetry);
}

export function renderDashboard(root: HTMLElement, vm: ViewModel): ChartHandle | null {
  const { snapshot, days, latest, hourly } = vm;
  const quoteEl = root.querySelector("#quote");
  const bannerEl = root.querySelector("#banner");
  const main = root.querySelector("#main");
  if (!quoteEl || !main) return null;

  const last = latest.bar;
  const prev = snapshot.previousClose ?? (days.length > 1 ? days[days.length - 2]!.bar.close : null);
  const chg = prev && prev !== 0 ? ((snapshot.lastPrice - prev) / prev) * 100 : null;
  const asOf = formatAsOf(snapshot.marketTime);
  const dir = chg == null ? "" : chg >= 0 ? "up" : "down";
  const live = snapshot.source === "live";

  quoteEl.innerHTML = `
    <div class="px-block">
      <div class="px-row">
        <span class="ticker">SPCX</span>
        <span class="pill ${live ? "live" : "cache"}">${live ? "LIVE" : "备份"}</span>
      </div>
      <div class="px">
        <span class="ccy">$</span>${formatPrice(snapshot.lastPrice)}
      </div>
    </div>
    <div class="chg-block">
      <div class="chg ${dir}">${chg == null ? "—" : formatPct(chg)}</div>
      <div class="asof">
        截至 ${asOf.ny}
        <span class="asof-hk">（${asOf.hk}）</span>
      </div>
    </div>
  `;

  if (bannerEl) {
    if (snapshot.source === "fallback") {
      bannerEl.classList.remove("hidden");
      bannerEl.textContent =
        snapshot.fetchNote ?? "实时行情暂不可用，已载入本地日线备份。";
    } else {
      bannerEl.classList.add("hidden");
      bannerEl.textContent = "";
    }
  }

  const regime = latest.regime;
  const score = latest.score;
  const meta = regime ? REGIME_META[regime] : null;
  const shortBadge =
    days.length < 20 || latest.shortSample
      ? `<span class="badge warn">样本不足 / 短周期</span>`
      : `<span class="badge ok">${days.length} 个交易日</span>`;

  const four = latest.runScore != null;
  const compsNote = four
    ? "RSI 30% · 区间 25% · 偏离 20% · 小时连续涨幅 25%"
    : "RSI 40% · 区间 35% · 偏离 25%（小时线不足，未计入连续涨幅）";

  main.innerHTML = `
    <section class="hero">
      <article class="panel regime-card ${regime ? `r-${regime}` : "r-unknown"}">
        <p class="kicker">当前周期</p>
        <div class="regime-label">${meta ? meta.label : "—"}</div>
        <div class="regime-en">${meta ? meta.en : "UNAVAILABLE"}</div>
        <div class="score-wrap">
          <div class="score-num">${score == null ? "—" : formatScore(score)}</div>
          <div class="score-unit">综合温度 / 100</div>
        </div>
        <div class="regime-meta">
          ${shortBadge}
          <span class="hint">${meta ? meta.hint : "需至少 5 根日线"}</span>
        </div>
      </article>

      <article class="panel gauge-card">
        <p class="kicker">温度计</p>
        <div class="gauge" id="gauge">${gaugeSvg(score)}</div>
        <ul class="band-legend">
          ${REGIME_ORDER.map((id) => {
            const m = REGIME_META[id];
            const on = regime === id ? "on" : "";
            return `<li class="band ${on} b-${id}"><span class="dot"></span>${m.label}<em>${m.min}–${m.max === 100 ? "100" : m.max}</em></li>`;
          }).join("")}
        </ul>
      </article>

      <article class="panel comps-card">
        <p class="kicker">分项构成</p>
        ${componentRow("RSI(14)", "相对强弱 · Wilder · 日线", four ? W4_RSI : W_RSI, latest.rsi)}
        ${componentRow("20日区间位置", "收盘在高低点区间中的位置", four ? W4_RANGE : W_RANGE, latest.rangePos)}
        ${componentRow("均线偏离", "相对 SMA20 的 z 值，tanh 映射", four ? W4_MA : W_MA, latest.maDev)}
        ${componentRow("小时连续涨幅", "12/24/48/96 交易小时分位合成", four ? W4_RUN : 0, latest.runScore)}
        <p class="comps-note">${compsNote}</p>
      </article>
    </section>

    ${hourlyRunPanel(hourly)}

    <section class="panel chart-card">
      <div class="card-head">
        <div>
          <h2>日线收盘</h2>
          <p class="muted">色带为当日周期分档 · 自 IPO 以来</p>
        </div>
        <div class="legend-row">
          ${REGIME_ORDER.map((id) => `<span class="lg b-${id}">${REGIME_META[id].label}</span>`).join("")}
        </div>
      </div>
      <div id="chart" class="chart"></div>
    </section>

    <section class="panel table-card">
      <div class="card-head">
        <div>
          <h2>近 20 个交易日</h2>
          <p class="muted">日期以纽约时段日历日计</p>
        </div>
        <div class="last-close">最近收盘 <strong>$${formatPrice(last.close)}</strong> · ${last.date}</div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>日期</th>
              <th>星期</th>
              <th class="num">收盘</th>
              <th class="num">成交量</th>
              <th class="num">RSI</th>
              <th class="num">区间</th>
              <th class="num">偏离</th>
              <th class="num">温度</th>
              <th>周期</th>
            </tr>
          </thead>
          <tbody>
            ${[...days].slice(-20).reverse().map((d) => rowHtml(d)).join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;

  const chartEl = main.querySelector("#chart") as HTMLElement | null;
  if (!chartEl) return null;
  return mountPriceChart(chartEl, days);
}

function componentRow(title: string, desc: string, weight: number, value: number | null): string {
  const pct = value == null ? 0 : Math.min(100, Math.max(0, value));
  const shown = value == null ? "—" : formatScore(value);
  return `
    <div class="comp">
      <div class="comp-top">
        <div>
          <div class="comp-title">${title}</div>
          <div class="comp-desc">${desc}</div>
        </div>
        <div class="comp-val">
          <strong>${shown}</strong>
          <span>权重 ${(weight * 100).toFixed(0)}%</span>
        </div>
      </div>
      <div class="meter" aria-hidden="true">
        <div class="meter-fill" style="width:${pct}%"></div>
      </div>
    </div>
  `;
}

function rowHtml(d: DayScore): string {
  const r = d.regime;
  const cls = r ? `r-${r}` : "";
  const label = r ? REGIME_META[r].label : "—";
  const n = (v: number | null) => (v == null ? "—" : formatScore(v));
  const short = d.shortSample ? `<span class="mini-warn" title="窗口不足 20 日">短</span>` : "";
  return `
    <tr class="${cls}">
      <td>${d.bar.date}${short}</td>
      <td class="muted">${weekdayShort(d.bar.date)}</td>
      <td class="num">${formatPrice(d.bar.close)}</td>
      <td class="num muted">${formatVolume(d.bar.volume)}</td>
      <td class="num">${n(d.rsi)}</td>
      <td class="num">${n(d.rangePos)}</td>
      <td class="num">${n(d.maDev)}</td>
      <td class="num score-cell">${n(d.score)}</td>
      <td><span class="chip ${cls}">${label}</span></td>
    </tr>
  `;
}

function gaugeSvg(score: number | null): string {
  const w = 420;
  const h = 250;
  const cx = 210;
  const cy = 210;
  const r = 148;
  const stroke = 22;
  const start = Math.PI; // left
  const end = 0; // right
  const bands: Array<{ id: RegimeId; from: number; to: number }> = [
    { id: "too_cold", from: 0, to: 20 },
    { id: "cold", from: 20, to: 40 },
    { id: "neutral", from: 40, to: 60 },
    { id: "hot", from: 60, to: 80 },
    { id: "too_hot", from: 80, to: 100 },
  ];
  const colors: Record<RegimeId, string> = {
    too_cold: "#67e8f9",
    cold: "#2dd4bf",
    neutral: "#c4b5a0",
    hot: "#fb923c",
    too_hot: "#f43f5e",
  };

  const polar = (t: number, rad: number) => {
    const a = start + (end - start) * (t / 100);
    return [cx + rad * Math.cos(a), cy - rad * Math.sin(a)];
  };

  const arc = (from: number, to: number, rad: number) => {
    const [x1, y1] = polar(from, rad);
    const [x2, y2] = polar(to, rad);
    const large = to - from > 50 ? 1 : 0;
    return `M ${x1} ${y1} A ${rad} ${rad} 0 ${large} 1 ${x2} ${y2}`;
  };

  const ticks = [0, 20, 40, 60, 80, 100]
    .map((t) => {
      const [x1, y1] = polar(t, r + 18);
      const [x2, y2] = polar(t, r + 28);
      const [lx, ly] = polar(t, r + 44);
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="rgba(255,255,255,0.28)" />
        <text x="${lx}" y="${ly}" text-anchor="middle" dominant-baseline="middle" class="tick">${t}</text>`;
    })
    .join("");

  const needle =
    score == null
      ? ""
      : (() => {
          const s = Math.min(100, Math.max(0, score));
          const [nx, ny] = polar(s, r - 18);
          const [bx1, by1] = polar(s - 1.8, 18);
          const [bx2, by2] = polar(s + 1.8, 18);
          return `
            <polygon points="${bx1},${by1} ${nx},${ny} ${bx2},${by2}" fill="#f8fafc" opacity="0.95" />
            <circle cx="${cx}" cy="${cy}" r="8" fill="#f8fafc" />
            <circle cx="${cx}" cy="${cy}" r="4" fill="#05060a" />
          `;
        })();

  const tracks = bands
    .map(
      (b) =>
        `<path d="${arc(b.from, b.to, r)}" fill="none" stroke="${colors[b.id]}" stroke-width="${stroke}" stroke-linecap="butt" />`,
    )
    .join("");

  return `
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="周期温度 ${score == null ? "暂无" : formatScore(score)}">
      <path d="${arc(0, 100, r)}" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="${stroke + 10}" />
      ${tracks}
      ${ticks}
      ${needle}
    </svg>
  `;
}

const HORIZON_LABEL: Record<HourlyWindow["n"], string> = {
  12: "12小时",
  24: "24小时",
  48: "48小时",
  96: "96小时",
};

function hourlyRunPanel(hourly: HourlyRunView | null): string {
  if (!hourly) {
    return `
      <section class="panel run-card">
        <div class="card-head">
          <div>
            <h2>连续涨幅（小时线）</h2>
            <p class="muted">暂无小时线，综合分回退为日线三项</p>
          </div>
        </div>
      </section>
    `;
  }
  const srcPill =
    hourly.source === "live"
      ? `<span class="pill live">LIVE</span>`
      : `<span class="pill cache">备份</span>`;
  const runShown = hourly.runScore == null ? "—" : formatScore(hourly.runScore);
  const noteBits = [
    `已用 ${hourly.barCount} 根小时线（交易时段，非日历小时）`,
    hourly.sessionNote,
  ].filter(Boolean);
  return `
    <section class="panel run-card">
      <div class="card-head">
        <div>
          <h2>连续涨幅（小时线）</h2>
          <p class="muted">${escapeHtml(noteBits.join(" · "))}</p>
        </div>
        <div class="run-score-head">
          ${srcPill}
          <div class="run-score-val">
            <strong>${runShown}</strong>
            <span>runScore</span>
          </div>
        </div>
      </div>
      <div class="run-grid">
        ${hourly.windows.map((w) => runWindowCard(w)).join("")}
      </div>
    </section>
  `;
}

function runWindowCard(w: HourlyWindow): string {
  const title = HORIZON_LABEL[w.n];
  if (w.ret == null || w.percentile == null) {
    return `
      <article class="run-item">
        <div class="run-n">${title}</div>
        <div class="run-ret muted">样本不足</div>
        <div class="run-heat"><span>分位</span><span>—</span></div>
        <div class="meter" aria-hidden="true"><div class="meter-fill" style="width:0%"></div></div>
      </article>
    `;
  }
  const dir = w.ret >= 0 ? "up" : "down";
  const heat = Math.min(100, Math.max(0, w.percentile));
  return `
    <article class="run-item">
      <div class="run-n">${title}</div>
      <div class="run-ret ${dir}">${formatPct(w.ret * 100)}</div>
      <div class="run-heat">
        <span>分位热度</span>
        <span class="run-pct">${formatScore(w.percentile)}</span>
      </div>
      <div class="meter" aria-hidden="true">
        <div class="meter-fill" style="width:${heat}%"></div>
      </div>
    </article>
  `;
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

import {
  ColorType,
  CrosshairMode,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
  createChart,
} from "lightweight-charts";
import type { DayScore, RegimeId } from "./types";

const REGIME_COLOR: Record<RegimeId, string> = {
  too_cold: "#67e8f9",
  cold: "#2dd4bf",
  neutral: "#c4b5a0",
  hot: "#fb923c",
  too_hot: "#f43f5e",
};

export interface ChartHandle {
  chart: IChartApi;
  destroy: () => void;
  resize: () => void;
}

export function mountPriceChart(container: HTMLElement, days: DayScore[]): ChartHandle {
  const chart = createChart(container, {
    autoSize: true,
    layout: {
      background: { type: ColorType.Solid, color: "transparent" },
      textColor: "#8b90a0",
      fontFamily: "Outfit, Noto Sans SC, sans-serif",
      fontSize: 12,
    },
    grid: {
      vertLines: { color: "rgba(255,255,255,0.035)" },
      horzLines: { color: "rgba(255,255,255,0.035)" },
    },
    rightPriceScale: {
      borderVisible: false,
      scaleMargins: { top: 0.08, bottom: 0.18 },
    },
    timeScale: {
      borderVisible: false,
      timeVisible: false,
      rightOffset: 2,
    },
    crosshair: {
      mode: CrosshairMode.Magnet,
      vertLine: { color: "rgba(255,255,255,0.18)", width: 1, labelBackgroundColor: "#1a1e2b" },
      horzLine: { color: "rgba(255,255,255,0.18)", width: 1, labelBackgroundColor: "#1a1e2b" },
    },
    handleScroll: { mouseWheel: true, pressedMouseMove: true },
    handleScale: { mouseWheel: true, pinch: true },
  });

  const lastRegime = [...days].reverse().find((d) => d.regime)?.regime ?? "neutral";
  const lineColor = REGIME_COLOR[lastRegime];

  const area: ISeriesApi<"Area"> = chart.addAreaSeries({
    lineColor,
    lineWidth: 2,
    topColor: hexAlpha(lineColor, 0.28),
    bottomColor: hexAlpha(lineColor, 0.02),
    priceLineVisible: false,
    lastValueVisible: true,
    crosshairMarkerRadius: 5,
  });

  area.setData(
    days.map((d) => ({
      time: d.bar.time as UTCTimestamp,
      value: d.bar.close,
    })),
  );

  const ribbon: ISeriesApi<"Histogram"> = chart.addHistogramSeries({
    priceScaleId: "regime",
    lastValueVisible: false,
    priceLineVisible: false,
    base: 0,
  });

  chart.priceScale("regime").applyOptions({
    visible: false,
    scaleMargins: { top: 0.9, bottom: 0 },
  });

  ribbon.setData(
    days.map((d) => ({
      time: d.bar.time as UTCTimestamp,
      value: 1,
      color: d.regime ? hexAlpha(REGIME_COLOR[d.regime], 0.85) : "rgba(255,255,255,0.12)",
    })),
  );

  chart.timeScale().fitContent();

  const onResize = () => {
    // autoSize handles this; keep a no-op for callers
  };

  return {
    chart,
    resize: onResize,
    destroy: () => chart.remove(),
  };
}

function hexAlpha(hex: string, a: number): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

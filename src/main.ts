import { loadHourlySnapshot, loadSnapshot } from "./fetch";
import { evaluateHourlyRun, scoreBars } from "./score";
import { renderDashboard, renderError, renderShell, type ViewModel } from "./ui";
import type { ChartHandle } from "./chart";
import type { HourlyRunView } from "./types";
import "./style.css";

const appEl = document.querySelector<HTMLElement>("#app");
if (!appEl) {
  throw new Error("#app missing");
}
const root: HTMLElement = appEl;

renderShell(root);

let chart: ChartHandle | null = null;

async function boot(): Promise<void> {
  chart?.destroy();
  chart = null;
  try {
    const hourlyPromise = loadHourlySnapshot().catch(() => null);
    const snapshot = await loadSnapshot();
    const hourlySnap = await hourlyPromise;

    const hourlyEval =
      hourlySnap && hourlySnap.bars.length > 0 ? evaluateHourlyRun(hourlySnap.bars) : null;
    const hourly: HourlyRunView | null =
      hourlySnap && hourlyEval
        ? {
            barCount: hourlySnap.bars.length,
            source: hourlySnap.source,
            fetchNote: hourlySnap.fetchNote,
            sessionNote: hourlySnap.sessionNote,
            windows: hourlyEval.windows,
            runScore: hourlyEval.runScore,
          }
        : null;

    const days = scoreBars(snapshot.bars, hourlySnap?.bars ?? null);
    const latest = days[days.length - 1];
    if (!latest) {
      throw new Error("没有可用的日线样本");
    }
    const vm: ViewModel = { snapshot, days, latest, hourly };
    chart = renderDashboard(root, vm);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "未知错误";
    renderError(root, msg, () => {
      renderShell(root);
      void boot();
    });
  }
}

void boot();

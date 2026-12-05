const NY = "America/New_York";
const HK = "Asia/Hong_Kong";

export function formatPrice(n: number, digits = 2): string {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatScore(n: number): string {
  return n.toFixed(1);
}

export function formatPct(n: number): string {
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(2)}%`;
}

export function formatVolume(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(n);
}

export function formatNyDate(isoDate: string): string {
  // isoDate is YYYY-MM-DD already in NY calendar
  const [y, m, d] = isoDate.split("-");
  return `${y}-${m}-${d}`;
}

function tzParts(unixSeconds: number, timeZone: string) {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
  });
  const bag: Record<string, string> = {};
  for (const p of dtf.formatToParts(new Date(unixSeconds * 1000))) {
    if (p.type !== "literal") bag[p.type] = p.value;
  }
  return bag;
}

export function formatAsOf(unixSeconds: number): { ny: string; hk: string } {
  const ny = tzParts(unixSeconds, NY);
  const hk = tzParts(unixSeconds, HK);
  const nyStr = `${ny.year}-${ny.month}-${ny.day} ${ny.hour}:${ny.minute} ${ny.timeZoneName ?? "ET"}`;
  const hkStr = `${hk.year}-${hk.month}-${hk.day} ${hk.hour}:${hk.minute} HKT`;
  return { ny: nyStr, hk: hkStr };
}

export function weekdayShort(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return "";
  // Noon UTC is safe for a NY calendar date label
  const dt = new Date(Date.UTC(y, m - 1, d, 16, 0, 0));
  return new Intl.DateTimeFormat("zh-CN", { weekday: "short", timeZone: NY }).format(dt);
}

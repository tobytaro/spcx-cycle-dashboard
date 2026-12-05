# SPCX 价格周期看板

面向 SpaceX（NASDAQ: SPCX）的单页行情周期仪表盘。用日线三项加小时线连续涨幅合成 0-100 的温度分，并映射到五档中文周期。

## 五档周期

- 过冷 (Too cold): 综合分 < 20，冰蓝
- 冷 (Cold): 20 <= 分 < 40，冷青绿
- 中性 (Neutral): 40 <= 分 < 60，灰琥珀
- 热 (Hot): 60 <= 分 < 80，橙
- 过热 (Too hot): 分 >= 80，热红

样本自 2026-06-12 IPO 起。历史很短时，窗口会自动缩短，并显示「样本不足 / 短周期」标记，直至满 20 个交易日。

非投资建议。

## Run
Install dependencies, then start the Vite dev server. Open the printed URL (default port 5173).
For a production bundle, run the build script then the preview script.

## 数据
前端经 Vite 代理请求 Yahoo Finance 非官方 chart 接口（query1，失败则 query2）。日线优先 `range=3mo&interval=1d`（range=max 若返回小时线会改拉真日线，或按纽约日历日聚合）。小时线用 `range=3mo&interval=1h`，不聚合成日线；若夹带盘前/盘后，只保留美东 9:30–16:00 常规时段。一根「小时」= 一根 1h K 线，隔夜不补零。优先复权收盘，否则用收盘价。缺失 K 线跳过。实时失败时日线回退 public/spcx-daily.json，小时线回退 public/spcx-hourly.json。

## 温度模型
日线三项：
1. RSI(14)，Wilder 平滑。不足 14 根时用较短窗口。
2. 20 日区间位置：(收盘-近20日最低)/(最高-最低)*100。不足 20 根则用 IPO 以来全部（至少 5 根）。
3. 均线偏离：z=(收盘-SMA20)/收盘20日总体标准差，映射 50+50*tanh(z/2)。

小时连续涨幅（交易小时，非日历小时）：
4. 对 N ∈ {12, 24, 48, 96}，`ret_N = close[t]/close[t-N] - 1`（至少 N+1 根小时线）。当前 ret_N 相对 IPO 以来全部滚动 N 小时收益做中位秩分位：`(严格更小的个数 + 0.5×相等个数) / 样本数 × 100`。runScore = 0.40×p12 + 0.30×p24 + 0.20×p48 + 0.10×p96；缺窗则把剩余权重归一化。

有 runScore 时：综合分 = 0.30×RSI + 0.25×区间 + 0.20×偏离 + 0.25×runScore。
小时线不可用时回退：0.40×RSI + 0.35×区间 + 0.25×偏离。截断 0-100。

## 源码
- src/fetch.ts 日线 / 小时线拉数与本地回退
- src/indicators.ts RSI / 区间 / 标准差 / 分位
- src/score.ts 综合温度、小时连续涨幅与五档
- src/chart.ts 日线与周期色带
- src/ui.ts 中文深色界面
- src/format.ts 纽约与香港时间

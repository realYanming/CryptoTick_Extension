import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import { TIMEFRAMES } from '../utils/constants';
import { fetchKlines } from '../services/marketApi';
import {
  formatCompactPrice,
  formatSignedPct,
  getDirectionColors,
  getPricePrecision,
  resolveIsDark,
} from '../utils/format';
import type {
  ColorTheme,
  ExchangeId,
  OHLCBar,
  PriceAlert,
  ThemeMode,
  Timeframe,
} from '../types/cryptotick';

interface ChartComponentProps {
  exchange: ExchangeId;
  asset: string;
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  theme: ThemeMode;
  colorTheme: ColorTheme;
  livePrice: number | null;
  priceAlerts: PriceAlert[];
  stealthBlur: boolean;
  fluidHeight?: boolean;
}

interface CrosshairReadout {
  open: number;
  high: number;
  low: number;
  close: number;
  changePct: number;
}

const ChartComponent: React.FC<ChartComponentProps> = ({
  exchange,
  asset,
  timeframe,
  onTimeframeChange,
  theme,
  colorTheme,
  livePrice,
  priceAlerts,
  stealthBlur,
  fluidHeight = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const lastBarRef = useRef<OHLCBar | null>(null);

  const [bars, setBars] = useState<OHLCBar[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hoverOhlc, setHoverOhlc] = useState<CrosshairReadout | null>(null);
  const [systemDark, setSystemDark] = useState<boolean>(() => resolveIsDark('system'));

  useEffect(() => {
    if (theme !== 'system' || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);

  const isDark = theme === 'system' ? systemDark : theme === 'dark';
  const dirColors = useMemo(() => getDirectionColors(colorTheme), [colorTheme]);

  // Fetch historical klines whenever exchange / asset / timeframe changes
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    setHoverOhlc(null);

    void (async () => {
      try {
        const data = await fetchKlines(exchange, asset, timeframe, 120);
        if (cancelled) return;
        setBars(data);
        lastBarRef.current = data.length > 0 ? { ...data[data.length - 1] } : null;
      } catch (err) {
        if (cancelled) return;
        setBars([]);
        lastBarRef.current = null;
        setErrorMsg(err instanceof Error ? err.message : 'Chart unavailable');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [exchange, asset, timeframe]);

  // Active alerts for current asset
  const activeAlerts = useMemo(
    () =>
      priceAlerts.filter(
        (a) =>
          a.enabled &&
          !a.triggered &&
          a.asset.toUpperCase() === asset.toUpperCase() &&
          (a.exchange === 'any' || a.exchange === exchange),
      ),
    [priceAlerts, asset, exchange],
  );

  // Initialize & update Lightweight Charts instance
  useEffect(() => {
    const el = containerRef.current;
    if (!el || bars.length === 0) return;

    const bgColor = isDark ? '#12151a' : '#ffffff';
    const textColor = isDark ? '#8e97a6' : '#525c6b';
    const horzGrid = isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 20, 25, 0.06)';
    const crosshairColor = isDark ? '#4b5563' : '#94a3b8';

    const chart = createChart(el, {
      width: el.clientWidth,
      height: el.clientHeight || 190,
      layout: {
        background: { type: ColorType.Solid, color: bgColor },
        textColor,
        fontSize: 10,
        fontFamily: '"SF Mono", "JetBrains Mono", ui-monospace, Menlo, monospace',
        attributionLogo: false,
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: horzGrid, style: LineStyle.Solid },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: crosshairColor,
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: isDark ? '#191d24' : '#0f1419',
        },
        horzLine: {
          color: crosshairColor,
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: isDark ? '#191d24' : '#0f1419',
        },
      },
      rightPriceScale: {
        borderVisible: false,
        scaleMargins: { top: 0.14, bottom: 0.08 },
      },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
      },
      handleScroll: { vertTouchDrag: false },
    });

    const lastClose = bars[bars.length - 1].close;
    const { precision, minMove } = getPricePrecision(lastClose);

    const series = chart.addSeries(CandlestickSeries, {
      upColor: dirColors.upHex,
      downColor: dirColors.downHex,
      borderVisible: false,
      wickUpColor: dirColors.upHex,
      wickDownColor: dirColors.downHex,
      priceFormat: {
        type: 'price',
        precision,
        minMove,
      },
    });

    series.setData(
      bars.map((b) => ({
        time: b.time as UTCTimestamp,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      })),
    );
    chart.timeScale().fitContent();

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        setHoverOhlc(null);
        return;
      }
      const point = param.seriesData.get(series) as
        | { open?: number; high?: number; low?: number; close?: number }
        | undefined;
      if (
        point &&
        typeof point.open === 'number' &&
        typeof point.high === 'number' &&
        typeof point.low === 'number' &&
        typeof point.close === 'number'
      ) {
        const changePct = point.open > 0 ? ((point.close - point.open) / point.open) * 100 : 0;
        setHoverOhlc({
          open: point.open,
          high: point.high,
          low: point.low,
          close: point.close,
          changePct,
        });
      } else {
        setHoverOhlc(null);
      }
    });

    chartRef.current = chart;
    seriesRef.current = series;
    priceLinesRef.current = [];

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.resize(Math.floor(width), Math.floor(height));
        }
      }
    });
    resizeObserver.observe(el);

    // Ensure chart matches settled flex layout height immediately after mount
    const rafId = requestAnimationFrame(() => {
      const w = Math.floor(el.clientWidth);
      const h = Math.floor(el.clientHeight);
      if (w > 0 && h > 0) {
        chart.resize(w, h);
      }
    });

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      priceLinesRef.current = [];
      seriesRef.current = null;
      chartRef.current = null;
      chart.remove();
    };
  }, [bars, isDark, dirColors.upHex, dirColors.downHex]);

  // Render dashed target-price alert reference lines on the chart
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;

    for (const line of priceLinesRef.current) {
      try {
        series.removePriceLine(line);
      } catch {
        // ignore if chart already disposed
      }
    }
    priceLinesRef.current = [];

    for (const alert of activeAlerts) {
      const isAbove = alert.condition === 'above';
      const line = series.createPriceLine({
        price: alert.targetPrice,
        color: isAbove ? dirColors.upHex : dirColors.downHex,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `${isAbove ? '▲' : '▼'} ${formatCompactPrice(alert.targetPrice)}`,
      });
      priceLinesRef.current.push(line);
    }
  }, [activeAlerts, bars, isDark, dirColors.upHex, dirColors.downHex]);

  // Update the latest candle in real-time when livePrice ticks
  useEffect(() => {
    if (livePrice === null || !Number.isFinite(livePrice) || !seriesRef.current || !lastBarRef.current) {
      return;
    }
    const bar = lastBarRef.current;
    const updated: OHLCBar = {
      time: bar.time,
      open: bar.open,
      high: Math.max(bar.high, livePrice),
      low: Math.min(bar.low, livePrice),
      close: livePrice,
    };
    lastBarRef.current = updated;
    try {
      seriesRef.current.update({
        time: updated.time as UTCTimestamp,
        open: updated.open,
        high: updated.high,
        low: updated.low,
        close: updated.close,
      });
    } catch {
      // ignore if time scale reset concurrently
    }
  }, [livePrice]);

  const displayedOhlc: CrosshairReadout | null = useMemo(() => {
    if (hoverOhlc) return hoverOhlc;
    if (!lastBarRef.current) return null;
    const b = lastBarRef.current;
    const c = livePrice ?? b.close;
    const changePct = b.open > 0 ? ((c - b.open) / b.open) * 100 : 0;
    return {
      open: b.open,
      high: Math.max(b.high, c),
      low: Math.min(b.low, c),
      close: c,
      changePct,
    };
  }, [hoverOhlc, bars, livePrice]);

  return (
    <div className={`w-full flex flex-col ${fluidHeight ? 'flex-1 min-h-0' : 'shrink-0'}`}>
      {/* Timeframe selector row */}
      <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
        <div className="flex items-center gap-0.5 bg-[var(--ct-surface-2)] p-0.5 rounded-md border border-[var(--ct-border)]">
          {TIMEFRAMES.map((tf, idx) => {
            const active = timeframe === tf;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => onTimeframeChange(tf)}
                title={`${tf} (Key ${idx + 1})`}
                className={`px-2 py-0.5 text-[10px] ct-mono font-medium rounded transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--ct-accent)] text-[var(--ct-accent-fg)]'
                    : 'text-[var(--ct-text-secondary)] hover:text-[var(--ct-text)]'
                }`}
              >
                {tf}
              </button>
            );
          })}
        </div>

        {activeAlerts.length > 0 && (
          <span className="text-[10px] ct-mono text-[var(--ct-text-muted)]">
            {activeAlerts.length} {activeAlerts.length === 1 ? 'line' : 'lines'}
          </span>
        )}
      </div>

      {/* Chart Canvas Container */}
      <div
        className={`relative w-full ${
          fluidHeight ? 'flex-1 min-h-[200px]' : 'h-[192px] shrink-0'
        } rounded-lg overflow-hidden border border-[var(--ct-border)] bg-[var(--ct-surface)]`}
      >
        {/* Single-line Top-Left OHLC Crosshair Readout */}
        {displayedOhlc && !loading && !errorMsg && (
          <div
            className={`absolute top-1.5 left-2 right-16 z-10 pointer-events-none flex items-center gap-1.5 text-[9.5px] ct-mono bg-[var(--ct-surface)]/85 px-1.5 py-0.5 rounded truncate transition-all ${
              stealthBlur ? 'blur-[6px] select-none' : ''
            }`}
          >
            <span className="text-[var(--ct-text-muted)]">
              O <span className="text-[var(--ct-text)]">{formatCompactPrice(displayedOhlc.open)}</span>
            </span>
            <span className="text-[var(--ct-text-muted)]">
              H <span className="text-[var(--ct-text)]">{formatCompactPrice(displayedOhlc.high)}</span>
            </span>
            <span className="text-[var(--ct-text-muted)]">
              L <span className="text-[var(--ct-text)]">{formatCompactPrice(displayedOhlc.low)}</span>
            </span>
            <span className="text-[var(--ct-text-muted)]">
              C <span className="text-[var(--ct-text)]">{formatCompactPrice(displayedOhlc.close)}</span>
            </span>
            <span
              className={
                displayedOhlc.changePct >= 0 ? dirColors.upTextClass : dirColors.downTextClass
              }
            >
              {formatSignedPct(displayedOhlc.changePct)}
            </span>
          </div>
        )}

        <div
          ref={containerRef}
          data-ct-chart-canvas="true"
          className={`absolute inset-0 transition-all ${stealthBlur ? 'blur-[7px] select-none' : ''}`}
        />

        {/* Skeletal Loading State */}
        {loading && (
          <div className="absolute inset-0 z-20 flex flex-col justify-between p-3 bg-[var(--ct-surface)]">
            <div className="h-3 w-44 rounded bg-[var(--ct-surface-2)] animate-pulse" />
            <div className="flex items-end gap-1.5 h-24 px-2">
              {[42, 60, 50, 74, 66, 82, 58, 70, 88, 64, 76, 92].map((h, i) => (
                <div
                  key={i}
                  style={{ height: `${h}%` }}
                  className="flex-1 rounded-sm bg-[var(--ct-surface-2)] animate-pulse"
                />
              ))}
            </div>
            <div className="h-2.5 w-full rounded bg-[var(--ct-surface-2)] animate-pulse" />
          </div>
        )}

        {/* Inline Error State */}
        {!loading && errorMsg && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-4 text-center bg-[var(--ct-surface)]">
            <p className="text-xs font-medium text-[var(--ct-text-secondary)]">
              {asset}/USDT unavailable on {exchange.toUpperCase()}
            </p>
            <p className="text-[10px] text-[var(--ct-text-muted)] mt-1 ct-mono">{errorMsg}</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default ChartComponent;

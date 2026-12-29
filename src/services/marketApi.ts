import { EXCHANGE_URLS, FALLBACK_SYMBOLS } from '../utils/constants';
import { storage } from '../utils/storage';
import type {
  CrossExchangeSpread,
  ExchangeId,
  FundingRateData,
  MarketSymbolInfo,
  OHLCBar,
  SpotTickerStats,
  SymbolCacheEntry,
  Timeframe,
  WatchlistItemData,
} from '../types/cryptotick';

const SYMBOL_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const SPARKLINE_CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutes

const sparklineMemoryCache = new Map<string, { updatedAt: number; points: number[] }>();

const LEVERAGED_SUFFIXES = ['UP', 'DOWN', 'BULL', 'BEAR'];

function isExcludedBaseAsset(base: string): boolean {
  if (!base || base.length > 12) return true;
  return LEVERAGED_SUFFIXES.some((suffix) => base.length > suffix.length + 1 && base.endsWith(suffix));
}

function buildFallbackSymbols(exchange: ExchangeId): MarketSymbolInfo[] {
  return FALLBACK_SYMBOLS.map((symbol) => ({
    symbol,
    pair: exchange === 'binance' ? `${symbol}USDT` : `${symbol}-USDT`,
    lastPrice: 0,
    change24h: 0,
    quoteVolume: 0,
  }));
}

export async function fetchSpotSymbols(
  exchange: ExchangeId,
  forceRefresh = false,
): Promise<MarketSymbolInfo[]> {
  const cacheKey = `symbolCache_${exchange}`;

  let cached: SymbolCacheEntry | undefined;
  try {
    const stored = await storage.get<Record<string, SymbolCacheEntry>>([cacheKey]);
    cached = stored[cacheKey];
    if (
      !forceRefresh &&
      cached &&
      Array.isArray(cached.items) &&
      cached.items.length > 0 &&
      Date.now() - cached.updatedAt < SYMBOL_CACHE_TTL_MS
    ) {
      return cached.items;
    }
  } catch {
    // ignore storage read errors
  }

  try {
    let items: MarketSymbolInfo[] = [];

    if (exchange === 'binance') {
      const response = await fetch(`${EXCHANGE_URLS.binance.api}/ticker/24hr`);
      if (!response.ok) throw new Error(`Binance ticker/24hr HTTP ${response.status}`);
      const rows = (await response.json()) as Array<{
        symbol: string;
        lastPrice: string;
        priceChangePercent: string;
        quoteVolume: string;
      }>;

      items = rows
        .filter((row) => row.symbol.endsWith('USDT'))
        .map((row) => {
          const base = row.symbol.slice(0, -4);
          return {
            symbol: base,
            pair: row.symbol,
            lastPrice: parseFloat(row.lastPrice) || 0,
            change24h: parseFloat(row.priceChangePercent) || 0,
            quoteVolume: parseFloat(row.quoteVolume) || 0,
          };
        })
        .filter((item) => item.lastPrice > 0 && !isExcludedBaseAsset(item.symbol))
        .sort((a, b) => b.quoteVolume - a.quoteVolume)
        .slice(0, 450);
    } else {
      const response = await fetch(`${EXCHANGE_URLS.okx.api}/market/tickers?instType=SPOT`);
      if (!response.ok) throw new Error(`OKX tickers HTTP ${response.status}`);
      const json = (await response.json()) as {
        data?: Array<{
          instId: string;
          last: string;
          open24h: string;
          volCcy24h: string;
        }>;
      };
      const rows = json.data ?? [];

      items = rows
        .filter((row) => row.instId.endsWith('-USDT'))
        .map((row) => {
          const base = row.instId.slice(0, -5);
          const last = parseFloat(row.last) || 0;
          const open = parseFloat(row.open24h) || 0;
          const change24h = open > 0 ? ((last - open) / open) * 100 : 0;
          return {
            symbol: base,
            pair: row.instId,
            lastPrice: last,
            change24h,
            quoteVolume: parseFloat(row.volCcy24h) || 0,
          };
        })
        .filter((item) => item.lastPrice > 0 && !isExcludedBaseAsset(item.symbol))
        .sort((a, b) => b.quoteVolume - a.quoteVolume)
        .slice(0, 450);
    }

    if (items.length > 0) {
      await storage.set({
        [cacheKey]: {
          updatedAt: Date.now(),
          items,
        } satisfies SymbolCacheEntry,
      });
      return items;
    }
  } catch (error) {
    console.warn(`[marketApi] fetchSpotSymbols(${exchange}) failed:`, error);
  }

  if (cached?.items?.length) return cached.items;
  return buildFallbackSymbols(exchange);
}

export async function fetchLatestSpotPrice(
  exchange: ExchangeId,
  asset: string,
): Promise<number | null> {
  const sym = asset.toUpperCase();
  try {
    if (exchange === 'binance') {
      const res = await fetch(`${EXCHANGE_URLS.binance.api}/ticker/price?symbol=${sym}USDT`);
      if (!res.ok) return null;
      const data = (await res.json()) as { price?: string };
      const parsed = data.price ? parseFloat(data.price) : NaN;
      return Number.isFinite(parsed) ? parsed : null;
    } else {
      const res = await fetch(`${EXCHANGE_URLS.okx.api}/market/ticker?instId=${sym}-USDT`);
      if (!res.ok) return null;
      const json = (await res.json()) as { data?: Array<{ last?: string }> };
      const raw = json.data?.[0]?.last;
      const parsed = raw ? parseFloat(raw) : NaN;
      return Number.isFinite(parsed) ? parsed : null;
    }
  } catch {
    return null;
  }
}

/**
 * Fetch latest spot prices for a deduplicated list of symbols using strictly
 * 1 batch HTTP request per polling cycle (0 requests when list is empty).
 */
export async function fetchBatchSpotPrices(
  exchange: ExchangeId,
  assets: string[],
): Promise<Record<string, number>> {
  const uniqueSymbols = Array.from(
    new Set(assets.map((s) => s.trim().toUpperCase()).filter(Boolean)),
  );
  if (uniqueSymbols.length === 0) return {};

  const targetSet = new Set(uniqueSymbols);
  const result: Record<string, number> = {};

  try {
    if (exchange === 'binance') {
      const pairs = uniqueSymbols.map((s) => `${s}USDT`);
      const encoded = encodeURIComponent(JSON.stringify(pairs));
      let res = await fetch(`${EXCHANGE_URLS.binance.api}/ticker/price?symbols=${encoded}`);

      // If any requested symbol is unlisted on Binance, Binance returns 400.
      // Fall back to a single all-ticker price fetch and filter locally (still 1 batch call).
      if (!res.ok) {
        res = await fetch(`${EXCHANGE_URLS.binance.api}/ticker/price`);
      }
      if (!res.ok) return result;

      const rows = (await res.json()) as Array<{ symbol?: string; price?: string }>;
      for (const row of rows) {
        if (!row.symbol || !row.symbol.endsWith('USDT') || !row.price) continue;
        const base = row.symbol.slice(0, -4);
        if (!targetSet.has(base)) continue;
        const parsed = parseFloat(row.price);
        if (Number.isFinite(parsed)) {
          result[base] = parsed;
        }
      }
      return result;
    } else {
      if (uniqueSymbols.length === 1) {
        const price = await fetchLatestSpotPrice('okx', uniqueSymbols[0]);
        if (price !== null) result[uniqueSymbols[0]] = price;
        return result;
      }

      const res = await fetch(`${EXCHANGE_URLS.okx.api}/market/tickers?instType=SPOT`);
      if (!res.ok) return result;

      const json = (await res.json()) as {
        data?: Array<{ instId?: string; last?: string }>;
      };
      for (const row of json.data ?? []) {
        if (!row.instId || !row.instId.endsWith('-USDT') || !row.last) continue;
        const base = row.instId.slice(0, -5);
        if (!targetSet.has(base)) continue;
        const parsed = parseFloat(row.last);
        if (Number.isFinite(parsed)) {
          result[base] = parsed;
        }
      }
      return result;
    }
  } catch (err) {
    console.warn(`[marketApi] fetchBatchSpotPrices(${exchange}) failed:`, err);
    return result;
  }
}

export async function fetchSpotTicker(
  exchange: ExchangeId,
  asset: string,
): Promise<SpotTickerStats | null> {
  const sym = asset.toUpperCase();
  try {
    if (exchange === 'binance') {
      const res = await fetch(`${EXCHANGE_URLS.binance.api}/ticker/24hr?symbol=${sym}USDT`);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        lastPrice: string;
        priceChangePercent: string;
        highPrice: string;
        lowPrice: string;
        quoteVolume: string;
      };
      const lastPrice = parseFloat(data.lastPrice);
      if (!Number.isFinite(lastPrice)) return null;
      return {
        symbol: sym,
        exchange,
        lastPrice,
        change24h: parseFloat(data.priceChangePercent) || 0,
        high24h: parseFloat(data.highPrice) || undefined,
        low24h: parseFloat(data.lowPrice) || undefined,
        quoteVolume: parseFloat(data.quoteVolume) || undefined,
      };
    } else {
      const res = await fetch(`${EXCHANGE_URLS.okx.api}/market/ticker?instId=${sym}-USDT`);
      if (!res.ok) return null;
      const json = (await res.json()) as {
        data?: Array<{
          last: string;
          open24h: string;
          high24h: string;
          low24h: string;
          volCcy24h: string;
        }>;
      };
      const row = json.data?.[0];
      if (!row) return null;
      const lastPrice = parseFloat(row.last);
      const open24h = parseFloat(row.open24h);
      if (!Number.isFinite(lastPrice)) return null;
      const change24h = open24h > 0 ? ((lastPrice - open24h) / open24h) * 100 : 0;
      return {
        symbol: sym,
        exchange,
        lastPrice,
        change24h,
        high24h: parseFloat(row.high24h) || undefined,
        low24h: parseFloat(row.low24h) || undefined,
        quoteVolume: parseFloat(row.volCcy24h) || undefined,
      };
    }
  } catch {
    return null;
  }
}

export async function fetchCrossExchangeSpread(asset: string): Promise<CrossExchangeSpread> {
  const sym = asset.toUpperCase();
  const [bnRes, okxRes] = await Promise.allSettled([
    fetchLatestSpotPrice('binance', sym),
    fetchLatestSpotPrice('okx', sym),
  ]);

  const binancePrice = bnRes.status === 'fulfilled' ? bnRes.value : null;
  const okxPrice = okxRes.status === 'fulfilled' ? okxRes.value : null;

  let spreadAbs: number | null = null;
  let spreadPct: number | null = null;

  if (binancePrice !== null && okxPrice !== null && okxPrice > 0) {
    spreadAbs = binancePrice - okxPrice;
    spreadPct = ((binancePrice - okxPrice) / okxPrice) * 100;
  }

  return {
    asset: sym,
    binancePrice,
    okxPrice,
    spreadAbs,
    spreadPct,
    updatedAt: Date.now(),
  };
}

async function fetchExchangeFundingRate(
  exchange: ExchangeId,
  asset: string,
): Promise<FundingRateData | null> {
  const sym = asset.toUpperCase();
  try {
    if (exchange === 'binance') {
      const res = await fetch(`${EXCHANGE_URLS.binance.fapi}/premiumIndex?symbol=${sym}USDT`);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        lastFundingRate?: string;
        nextFundingTime?: number;
        markPrice?: string;
      };
      if (data.lastFundingRate === undefined || !data.nextFundingTime) return null;
      const fundingRate = parseFloat(data.lastFundingRate);
      if (!Number.isFinite(fundingRate)) return null;
      return {
        asset: sym,
        exchange: 'binance',
        fundingRate,
        fundingRatePct: fundingRate * 100,
        nextFundingTime: Number(data.nextFundingTime),
        markPrice: data.markPrice ? parseFloat(data.markPrice) : undefined,
        available: true,
      };
    } else {
      const res = await fetch(
        `${EXCHANGE_URLS.okx.api}/public/funding-rate?instId=${sym}-USDT-SWAP`,
      );
      if (!res.ok) return null;
      const json = (await res.json()) as {
        data?: Array<{
          fundingRate?: string;
          fundingTime?: string;
        }>;
      };
      const row = json.data?.[0];
      if (!row?.fundingRate || !row.fundingTime) return null;
      const fundingRate = parseFloat(row.fundingRate);
      const nextFundingTime = parseInt(row.fundingTime, 10);
      if (!Number.isFinite(fundingRate) || !Number.isFinite(nextFundingTime)) return null;
      return {
        asset: sym,
        exchange: 'okx',
        fundingRate,
        fundingRatePct: fundingRate * 100,
        nextFundingTime,
        available: true,
      };
    }
  } catch {
    return null;
  }
}

export async function fetchFundingRate(
  preferredExchange: ExchangeId,
  asset: string,
): Promise<FundingRateData> {
  const primary = await fetchExchangeFundingRate(preferredExchange, asset);
  if (primary) return primary;

  const secondaryExchange: ExchangeId = preferredExchange === 'binance' ? 'okx' : 'binance';
  const fallback = await fetchExchangeFundingRate(secondaryExchange, asset);
  if (fallback) return fallback;

  return {
    asset: asset.toUpperCase(),
    exchange: preferredExchange,
    fundingRate: 0,
    fundingRatePct: 0,
    nextFundingTime: 0,
    available: false,
  };
}

export async function fetchKlines(
  exchange: ExchangeId,
  asset: string,
  interval: Timeframe,
  limit = 120,
): Promise<OHLCBar[]> {
  const sym = asset.toUpperCase();
  const bars: OHLCBar[] = [];

  if (exchange === 'binance') {
    const res = await fetch(
      `${EXCHANGE_URLS.binance.api}/klines?symbol=${sym}USDT&interval=${interval}&limit=${limit}`,
    );
    if (!res.ok) throw new Error(`Binance klines HTTP ${res.status}`);
    const rows = (await res.json()) as Array<Array<string | number>>;
    for (const d of rows) {
      bars.push({
        time: Math.floor(Number(d[0]) / 1000),
        open: parseFloat(String(d[1])),
        high: parseFloat(String(d[2])),
        low: parseFloat(String(d[3])),
        close: parseFloat(String(d[4])),
      });
    }
  } else {
    const okxBar = interval.replace('h', 'H').replace('d', 'D');
    const res = await fetch(
      `${EXCHANGE_URLS.okx.api}/market/candles?instId=${sym}-USDT&bar=${okxBar}&limit=${limit}`,
    );
    if (!res.ok) throw new Error(`OKX candles HTTP ${res.status}`);
    const json = (await res.json()) as { data?: Array<string[]> };
    const rows = (json.data ?? []).slice().reverse();
    for (const d of rows) {
      bars.push({
        time: Math.floor(parseInt(d[0], 10) / 1000),
        open: parseFloat(d[1]),
        high: parseFloat(d[2]),
        low: parseFloat(d[3]),
        close: parseFloat(d[4]),
      });
    }
  }

  // Deduplicate and enforce strictly ascending timestamps for lightweight-charts
  const byTime = new Map<number, OHLCBar>();
  for (const bar of bars) {
    if (Number.isFinite(bar.time) && Number.isFinite(bar.close)) {
      byTime.set(bar.time, bar);
    }
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

async function fetchSparkline(exchange: ExchangeId, asset: string): Promise<number[]> {
  const key = `${exchange}:${asset.toUpperCase()}`;
  const cached = sparklineMemoryCache.get(key);
  if (cached && Date.now() - cached.updatedAt < SPARKLINE_CACHE_TTL_MS) {
    return cached.points;
  }

  try {
    const bars = await fetchKlines(exchange, asset, '1h', 24);
    const points = bars.map((b) => b.close).filter((v) => Number.isFinite(v));
    if (points.length > 1) {
      sparklineMemoryCache.set(key, { updatedAt: Date.now(), points });
      return points;
    }
  } catch {
    // ignore individual sparkline errors
  }

  return cached?.points ?? [];
}

export async function fetchWatchlistData(
  exchange: ExchangeId,
  symbols: string[],
): Promise<WatchlistItemData[]> {
  const uniqueSymbols = Array.from(new Set(symbols.map((s) => s.toUpperCase()).filter(Boolean)));
  if (uniqueSymbols.length === 0) return [];

  const tickerMap = new Map<string, SpotTickerStats>();

  if (exchange === 'binance') {
    // Try single batch request first; if any symbol is unsupported on Binance, fall back per-symbol
    try {
      const pairs = uniqueSymbols.map((s) => `${s}USDT`);
      const encoded = encodeURIComponent(JSON.stringify(pairs));
      const res = await fetch(`${EXCHANGE_URLS.binance.api}/ticker/24hr?symbols=${encoded}`);
      if (res.ok) {
        const rows = (await res.json()) as Array<{
          symbol: string;
          lastPrice: string;
          priceChangePercent: string;
        }>;
        for (const row of rows) {
          const base = row.symbol.slice(0, -4);
          tickerMap.set(base, {
            symbol: base,
            exchange: 'binance',
            lastPrice: parseFloat(row.lastPrice),
            change24h: parseFloat(row.priceChangePercent),
          });
        }
      }
    } catch {
      // fall through to individual fetches below
    }
  }

  const missingTickers = uniqueSymbols.filter((s) => !tickerMap.has(s));
  if (missingTickers.length > 0) {
    const settled = await Promise.allSettled(
      missingTickers.map((sym) => fetchSpotTicker(exchange, sym)),
    );
    for (const result of settled) {
      if (result.status === 'fulfilled' && result.value) {
        tickerMap.set(result.value.symbol, result.value);
      }
    }
  }

  const sparklines = await Promise.allSettled(
    uniqueSymbols.map((sym) => fetchSparkline(exchange, sym)),
  );

  return uniqueSymbols.map((sym, index) => {
    const ticker = tickerMap.get(sym);
    const spark = sparklines[index]?.status === 'fulfilled' ? sparklines[index].value : [];
    return {
      symbol: sym,
      price: ticker?.lastPrice ?? null,
      change24h: ticker?.change24h ?? null,
      sparkline: spark,
    };
  });
}

import type { CryptoTickSettings, Timeframe } from '../types/cryptotick';

export const ALARM_NAME = 'keepAlive';
export const POLLING_ALARM = 'pricePolling';
export const FUNDING_ALARM = 'fundingCheck';
export const MAX_ACTIVE_PRICE_ALERTS = 20;

export const TIMEFRAMES: readonly Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1d'] as const;

export const VOLATILITY_PRESETS: readonly number[] = [1, 2, 5] as const;

export const DEFAULT_WATCHLIST: string[] = ['BTC', 'ETH', 'SOL', 'DOGE', 'PAXG'];

export const FALLBACK_SYMBOLS: string[] = [
  'BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'SUI',
  'AVAX', 'LINK', 'TON', 'PAXG', 'XAUT', 'PEPE', 'ARB', 'OP',
  'LTC', 'BCH', 'DOT', 'UNI', 'AAVE', 'NEAR', 'APT', 'TRX',
];

const detectDefaultLanguage = (): 'en' | 'zh' => {
  try {
    if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('zh')) {
      return 'zh';
    }
  } catch {
    // ignore in restricted environments
  }
  return 'en';
};

export const DEFAULT_SETTINGS: CryptoTickSettings = {
  asset: 'BTC',
  badgeAsset: 'BTC',
  exchange: 'binance',
  watchlist: [...DEFAULT_WATCHLIST],
  timeframe: '15m',
  volatilityThreshold: 2,
  timeWindow: 1,
  alertsEnabled: {
    sound: true,
    notification: true,
  },
  priceAlerts: [],
  fundingAlertEnabled: false,
  fundingAlertThreshold: 0.05,
  stealthMode: false,
  stealthSilenceNotifications: true,
  stealthStyle: 'neutral',
  futuresRadarExpanded: true,
  toolbarDisplayMode: 'badge',
  colorTheme: 'green-up',
  refreshInterval: 10,
  language: detectDefaultLanguage(),
  theme: 'dark',
};

export const EXCHANGE_URLS = {
  binance: {
    ws: 'wss://stream.binance.com:9443/ws',
    api: 'https://api.binance.com/api/v3',
    fapi: 'https://fapi.binance.com/fapi/v1',
  },
  okx: {
    ws: 'wss://ws.okx.com:8443/ws/v5/public',
    api: 'https://www.okx.com/api/v5',
  },
} as const;

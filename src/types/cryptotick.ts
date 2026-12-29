export type ExchangeId = 'binance' | 'okx';
export type ColorTheme = 'green-up' | 'red-up';
export type ThemeMode = 'dark' | 'light' | 'system';
export type Language = 'en' | 'zh';
export type StealthStyle = 'neutral' | 'blur';
export type ToolbarDisplayMode = 'badge' | 'icon-canvas';
export type Timeframe = '1m' | '5m' | '15m' | '1h' | '4h' | '1d';
export type ViewMode = 'popup' | 'sidepanel' | 'pin';

export interface PriceAlert {
  id: string;
  asset: string;
  exchange: ExchangeId | 'any';
  targetPrice: number;
  condition: 'above' | 'below';
  enabled: boolean;
  triggered?: boolean;
  triggeredAt?: number;
  createdAt: number;
}

export interface AlertsEnabledConfig {
  sound: boolean;
  notification: boolean;
}

export interface CryptoTickSettings {
  asset: string;
  badgeAsset: string;
  exchange: ExchangeId;
  watchlist: string[];
  timeframe: Timeframe;
  volatilityThreshold: number; // percentage
  timeWindow: number; // minutes
  alertsEnabled: AlertsEnabledConfig;
  priceAlerts: PriceAlert[];
  fundingAlertEnabled: boolean;
  fundingAlertThreshold: number; // percentage e.g. 0.05 means ±0.05%
  stealthMode: boolean;
  stealthSilenceNotifications: boolean;
  stealthStyle: StealthStyle;
  futuresRadarExpanded: boolean;
  toolbarDisplayMode: ToolbarDisplayMode;
  colorTheme: ColorTheme;
  refreshInterval: number; // seconds
  language: Language;
  theme: ThemeMode;
}

export interface MarketSymbolInfo {
  symbol: string; // e.g. BTC
  pair: string; // e.g. BTCUSDT or BTC-USDT
  lastPrice: number;
  change24h: number;
  quoteVolume: number;
}

export interface SymbolCacheEntry {
  updatedAt: number;
  items: MarketSymbolInfo[];
}

export interface SpotTickerStats {
  symbol: string;
  exchange: ExchangeId;
  lastPrice: number;
  change24h: number;
  high24h?: number;
  low24h?: number;
  quoteVolume?: number;
}

export interface CrossExchangeSpread {
  asset: string;
  binancePrice: number | null;
  okxPrice: number | null;
  spreadAbs: number | null; // binance - okx
  spreadPct: number | null; // (binance - okx) / okx * 100
  updatedAt: number;
}

export interface FundingRateData {
  asset: string;
  exchange: ExchangeId;
  fundingRate: number; // decimal, e.g. 0.0001 = 0.01%
  fundingRatePct: number; // percentage, e.g. 0.01
  nextFundingTime: number; // ms timestamp
  markPrice?: number;
  available: boolean;
}

export interface WatchlistItemData {
  symbol: string;
  price: number | null;
  change24h: number | null;
  sparkline: number[];
}

export interface OHLCBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

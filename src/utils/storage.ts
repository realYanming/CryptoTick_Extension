import { DEFAULT_SETTINGS } from './constants';
import type { CryptoTickSettings } from '../types/cryptotick';

const isChromeStorageAvailable = (): boolean =>
  typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);

export const storage = {
  async get<T = Record<string, unknown>>(keys?: string | string[] | null): Promise<T> {
    if (!isChromeStorageAvailable()) {
      try {
        const raw = localStorage.getItem('cryptotick_store');
        const all = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        if (!keys) return all as T;
        const list = Array.isArray(keys) ? keys : [keys];
        const picked: Record<string, unknown> = {};
        for (const k of list) {
          if (k in all) picked[k] = all[k];
        }
        return picked as T;
      } catch {
        return {} as T;
      }
    }
    const result = await chrome.storage.local.get(keys ?? null);
    return result as T;
  },

  async set(data: Record<string, unknown>): Promise<void> {
    if (!isChromeStorageAvailable()) {
      try {
        const raw = localStorage.getItem('cryptotick_store');
        const all = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        localStorage.setItem('cryptotick_store', JSON.stringify({ ...all, ...data }));
      } catch {
        // ignore quota errors in preview
      }
      return;
    }
    await chrome.storage.local.set(data);
  },

  async getSettings(): Promise<CryptoTickSettings> {
    const raw = await this.get<Partial<CryptoTickSettings>>(null);
    return normalizeSettings(raw);
  },
};

export function normalizeSettings(raw: Partial<CryptoTickSettings> | null | undefined): CryptoTickSettings {
  const safe = raw ?? {};
  const asset = typeof safe.asset === 'string' && safe.asset.trim() ? safe.asset.toUpperCase() : DEFAULT_SETTINGS.asset;
  const watchlistRaw = Array.isArray(safe.watchlist) && safe.watchlist.length > 0
    ? safe.watchlist.map((s) => String(s).toUpperCase()).filter(Boolean)
    : [...DEFAULT_SETTINGS.watchlist];
  const uniqueWatchlist = Array.from(new Set(watchlistRaw));

  const badgeAsset =
    typeof safe.badgeAsset === 'string' && safe.badgeAsset.trim()
      ? safe.badgeAsset.toUpperCase()
      : asset;

  const toolbarDisplayMode =
    safe.toolbarDisplayMode === 'icon-canvas' ? 'icon-canvas' : 'badge';

  return {
    ...DEFAULT_SETTINGS,
    ...safe,
    asset,
    badgeAsset,
    toolbarDisplayMode,
    watchlist: uniqueWatchlist,
    alertsEnabled: {
      ...DEFAULT_SETTINGS.alertsEnabled,
      ...(safe.alertsEnabled ?? {}),
    },
    priceAlerts: Array.isArray(safe.priceAlerts) ? safe.priceAlerts : [],
  };
}

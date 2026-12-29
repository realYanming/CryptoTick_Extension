import { formatBadgePrice, formatTerminalPrice } from '../utils/format';
import { storage } from '../utils/storage';
import type { CryptoTickSettings } from '../types/cryptotick';

export { formatBadgePrice };

export const STATIC_ICON_PATHS = {
  16: 'icons/icon16.png',
  48: 'icons/icon48.png',
  128: 'icons/icon128.png',
} as const;

export class BadgeManager {
  private lastPrice = 0;
  private lastAsset = '';
  private initialized = false;

  async ensureLoaded(): Promise<void> {
    if (this.initialized) return;
    const stored = await storage.get<{ lastBadgePrice?: number; lastBadgeAsset?: string }>([
      'lastBadgePrice',
      'lastBadgeAsset',
    ]);
    if (typeof stored.lastBadgePrice === 'number') {
      this.lastPrice = stored.lastBadgePrice;
    }
    if (typeof stored.lastBadgeAsset === 'string') {
      this.lastAsset = stored.lastBadgeAsset.toUpperCase();
    }
    this.initialized = true;
  }

  async restoreStaticIcon(): Promise<void> {
    try {
      await chrome.action.setIcon({ path: STATIC_ICON_PATHS });
    } catch (err) {
      console.error('[BadgeManager] restoreStaticIcon failed:', err);
    }
  }

  async applyStealth(): Promise<void> {
    try {
      await chrome.action.setBadgeText({ text: '' });
      await chrome.action.setBadgeBackgroundColor({ color: '#52525b' });
      await chrome.action.setTitle({ title: 'CryptoTick' });
    } catch (err) {
      console.error('[BadgeManager] applyStealth failed:', err);
    }
  }

  async update(
    incomingSymbol: string,
    price: number,
    settings: CryptoTickSettings,
    options?: { preserveDirection?: boolean },
  ): Promise<boolean> {
    await this.ensureLoaded();

    const expectedAsset = settings.badgeAsset.toUpperCase();
    const receivedAsset = incomingSymbol.trim().toUpperCase();

    // Strict guard: never allow non-badge symbol updates to touch the toolbar badge
    if (!receivedAsset || receivedAsset !== expectedAsset) {
      return false;
    }

    if (settings.stealthMode) {
      await this.applyStealth();
      return false;
    }

    const text = formatBadgePrice(price);
    const sameAsset = this.lastAsset === expectedAsset;
    const isUp = !sameAsset || this.lastPrice === 0 ? true : price >= this.lastPrice;

    if (!options?.preserveDirection || !sameAsset) {
      this.lastPrice = price;
      this.lastAsset = expectedAsset;
      await storage.set({ lastBadgePrice: price, lastBadgeAsset: expectedAsset });
    }

    const color =
      settings.colorTheme === 'green-up'
        ? isUp
          ? '#059669'
          : '#dc2626'
        : isUp
          ? '#dc2626'
          : '#059669';

    try {
      await chrome.action.setBadgeText({ text });
      await chrome.action.setBadgeBackgroundColor({ color });
      if (chrome.action.setBadgeTextColor) {
        await chrome.action.setBadgeTextColor({ color: '#ffffff' });
      }
      await chrome.action.setTitle({
        title: `${expectedAsset} · ${formatTerminalPrice(price)} (${settings.exchange.toUpperCase()})`,
      });
      return true;
    } catch (err) {
      console.error('[BadgeManager] update failed:', err);
      return false;
    }
  }
}

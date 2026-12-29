import { formatBadgePrice, formatTerminalPrice } from '../utils/format';
import { storage } from '../utils/storage';
import type { CryptoTickSettings } from '../types/cryptotick';

export { formatBadgePrice };

export class BadgeManager {
  private lastPrice = 0;
  private initialized = false;

  async ensureLoaded(): Promise<void> {
    if (this.initialized) return;
    const stored = await storage.get<{ lastBadgePrice?: number }>(['lastBadgePrice']);
    if (typeof stored.lastBadgePrice === 'number') {
      this.lastPrice = stored.lastBadgePrice;
    }
    this.initialized = true;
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

  async update(price: number, settings: CryptoTickSettings): Promise<void> {
    await this.ensureLoaded();

    if (settings.stealthMode) {
      await this.applyStealth();
      return;
    }

    const text = formatBadgePrice(price);
    const isUp = this.lastPrice === 0 ? true : price >= this.lastPrice;
    this.lastPrice = price;
    await storage.set({ lastBadgePrice: price });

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
        title: `${settings.badgeAsset} · ${formatTerminalPrice(price)} (${settings.exchange.toUpperCase()})`,
      });
    } catch (err) {
      console.error('[BadgeManager] update failed:', err);
    }
  }
}

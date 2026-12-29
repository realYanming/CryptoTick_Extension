import { formatBadgePrice, formatTerminalPrice } from '../utils/format';
import { storage } from '../utils/storage';
import type { CryptoTickSettings } from '../types/cryptotick';

export { formatBadgePrice };

export const STATIC_ICON_PATHS = {
  16: 'icons/icon16.png',
  48: 'icons/icon48.png',
  128: 'icons/icon128.png',
} as const;

const CANVAS_COLOR_UP_GREEN = '#15803d';
const CANVAS_COLOR_DOWN_RED = '#dc2626';
const CANVAS_COLOR_NEUTRAL = '#334155';

function drawRoundedRectPath(
  ctx: OffscreenCanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

export function renderNumericIconImageData(params: {
  symbol: string;
  priceText: string;
  bgColor: string;
  size: number;
}): ImageData | null {
  if (typeof OffscreenCanvas === 'undefined') return null;

  const { symbol, priceText, bgColor, size } = params;
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const pad = Math.max(1, Math.round(size * 0.03));
  const rectW = size - pad * 2;
  const rectH = size - pad * 2;
  const radius = Math.round(size * 0.21);

  // Rounded high-contrast micro-display background
  drawRoundedRectPath(ctx, pad, pad, rectW, rectH, radius);
  ctx.fillStyle = bgColor;
  ctx.fill();

  // Crisp subtle inner edge definition for Retina displays
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = Math.max(1, size / 64);
  ctx.stroke();

  const fontStack = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif';
  const maxContentWidth = size * 0.86;

  // Top line: uppercase short symbol (max 4 chars)
  const shortSymbol = symbol.trim().toUpperCase().slice(0, 4) || 'BTC';
  let symFontSize = Math.round(size * 0.26);
  ctx.font = `700 ${symFontSize}px ${fontStack}`;
  while (symFontSize > Math.round(size * 0.18) && ctx.measureText(shortSymbol).width > maxContentWidth) {
    symFontSize -= 1;
    ctx.font = `700 ${symFontSize}px ${fontStack}`;
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(shortSymbol, size / 2, size * 0.27);

  // Main line: formatted <= 4-char price with measureText auto-fit
  const displayPrice = priceText.slice(0, 4);
  let priceFontSize = Math.round(size * (displayPrice.length <= 3 ? 0.44 : 0.37));
  const minPriceFontSize = Math.round(size * 0.22);
  ctx.font = `800 ${priceFontSize}px ${fontStack}`;
  while (priceFontSize > minPriceFontSize && ctx.measureText(displayPrice).width > maxContentWidth) {
    priceFontSize -= 1;
    ctx.font = `800 ${priceFontSize}px ${fontStack}`;
  }
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(displayPrice, size / 2, size * 0.68);

  return ctx.getImageData(0, 0, size, size);
}

export function renderNumericIconSet(params: {
  symbol: string;
  priceText: string;
  bgColor: string;
}): { 32: ImageData; 64: ImageData } | null {
  const img32 = renderNumericIconImageData({ ...params, size: 32 });
  const img64 = renderNumericIconImageData({ ...params, size: 64 });
  if (!img32 || !img64) return null;
  return { 32: img32, 64: img64 };
}

export class BadgeManager {
  private lastPrice = 0;
  private initialized = false;
  private lastRenderMode: 'badge' | 'icon-canvas' | null = null;

  async ensureLoaded(): Promise<void> {
    if (this.initialized) return;
    const stored = await storage.get<{ lastBadgePrice?: number }>(['lastBadgePrice']);
    if (typeof stored.lastBadgePrice === 'number') {
      this.lastPrice = stored.lastBadgePrice;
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
      await this.restoreStaticIcon();
      await chrome.action.setBadgeText({ text: '' });
      await chrome.action.setBadgeBackgroundColor({ color: '#52525b' });
      await chrome.action.setTitle({ title: 'CryptoTick' });
      this.lastRenderMode = 'badge';
    } catch (err) {
      console.error('[BadgeManager] applyStealth failed:', err);
    }
  }

  async renderLoadingState(settings: CryptoTickSettings): Promise<void> {
    if (settings.stealthMode) {
      await this.applyStealth();
      return;
    }

    if (settings.toolbarDisplayMode === 'icon-canvas') {
      const icons = renderNumericIconSet({
        symbol: settings.badgeAsset,
        priceText: '--',
        bgColor: CANVAS_COLOR_NEUTRAL,
      });
      if (icons) {
        try {
          await chrome.action.setIcon({ imageData: icons });
          await chrome.action.setBadgeText({ text: '' });
          this.lastRenderMode = 'icon-canvas';
          return;
        } catch (err) {
          console.error('[BadgeManager] renderLoadingState canvas failed:', err);
        }
      }
    }

    await this.restoreStaticIcon();
    this.lastRenderMode = 'badge';
  }

  async update(
    price: number,
    settings: CryptoTickSettings,
    options?: { forceIconRestore?: boolean; preserveDirection?: boolean },
  ): Promise<void> {
    await this.ensureLoaded();

    if (settings.stealthMode) {
      await this.applyStealth();
      return;
    }

    const text = formatBadgePrice(price);
    const hasPrev = this.lastPrice > 0;
    const isUp = !hasPrev ? true : price >= this.lastPrice;
    const isFlatNeutral = !hasPrev;

    if (!options?.preserveDirection) {
      this.lastPrice = price;
      await storage.set({ lastBadgePrice: price });
    }

    const badgeColor =
      settings.colorTheme === 'green-up'
        ? isUp
          ? '#059669'
          : '#dc2626'
        : isUp
          ? '#dc2626'
          : '#059669';

    const canvasBgColor = isFlatNeutral
      ? CANVAS_COLOR_NEUTRAL
      : settings.colorTheme === 'green-up'
        ? isUp
          ? CANVAS_COLOR_UP_GREEN
          : CANVAS_COLOR_DOWN_RED
        : isUp
          ? CANVAS_COLOR_DOWN_RED
          : CANVAS_COLOR_UP_GREEN;

    const title = `${settings.badgeAsset} · ${formatTerminalPrice(price)} (${settings.exchange.toUpperCase()})`;

    if (settings.toolbarDisplayMode === 'icon-canvas') {
      const icons = renderNumericIconSet({
        symbol: settings.badgeAsset,
        priceText: text,
        bgColor: canvasBgColor,
      });

      if (icons) {
        try {
          await chrome.action.setIcon({ imageData: icons });
          await chrome.action.setBadgeText({ text: '' });
          await chrome.action.setTitle({ title });
          this.lastRenderMode = 'icon-canvas';
          return;
        } catch (err) {
          console.error('[BadgeManager] canvas icon update failed, falling back to badge:', err);
        }
      }
    }

    // Classic Icon + Native Badge mode (or automatic OffscreenCanvas fallback)
    try {
      if (options?.forceIconRestore || this.lastRenderMode !== 'badge') {
        await this.restoreStaticIcon();
      }
      await chrome.action.setBadgeText({ text });
      await chrome.action.setBadgeBackgroundColor({ color: badgeColor });
      if (chrome.action.setBadgeTextColor) {
        await chrome.action.setBadgeTextColor({ color: '#ffffff' });
      }
      await chrome.action.setTitle({ title });
      this.lastRenderMode = 'badge';
    } catch (err) {
      console.error('[BadgeManager] badge update failed:', err);
    }
  }
}

import type { ColorTheme } from '../types/cryptotick';

function roundToFixed(value: number, decimals: number): string {
  const factor = 10 ** decimals;
  return (Math.round((value + Number.EPSILON) * factor) / factor).toFixed(decimals);
}

/**
 * Format any crypto price strictly within 4 characters for Chrome toolbar badge
 * (`chrome.action.setBadgeText`), maximizing significant digits without clipping.
 */
export function formatBadgePrice(price: number | null | undefined): string {
  if (price === null || price === undefined || !Number.isFinite(price)) return '...';
  if (price <= 0) return '0';

  let out: string;

  if (price >= 1_000_000_000) {
    const b = price / 1_000_000_000;
    out = b >= 9.95 ? `${Math.round(b)}B` : `${roundToFixed(b, 1).replace(/\.0$/, '')}B`;
  } else if (price >= 999_500) {
    const m = price / 1_000_000;
    out = m >= 9.95 ? `${Math.round(m)}M` : `${roundToFixed(m, 1).replace(/\.0$/, '')}M`;
  } else if (price >= 9_999.5) {
    // 10k..999k -> "49k", "105k" (3-4 chars, never "49.0k")
    out = `${Math.round(price / 1_000)}k`;
  } else if (price >= 1_000) {
    // 1000..9999 -> "1575" (4 chars)
    out = `${Math.round(price)}`;
  } else if (price >= 99.95) {
    // 100..999 -> "580" (3 chars; 999.6 -> "1000" 4 chars)
    out = `${Math.round(price)}`;
  } else if (price >= 9.995) {
    // 10..99.9 -> "60.1" (4 chars)
    out = roundToFixed(price, 1);
  } else if (price >= 0.0995) {
    // 0.10..9.99 -> "3.46", "0.48" (4 chars)
    out = roundToFixed(price, 2);
  } else if (price >= 0.00095) {
    // 0.001..0.099 -> ".048", ".005" (4 chars, omits leading 0 to preserve extra digit)
    out = roundToFixed(price, 3).slice(1);
  } else if (price >= 1e-6) {
    // Micro-dollar range (e.g. 0.00001234 -> "12u", 0.0000012 -> "1.2u")
    const micro = price * 1e6;
    out = micro >= 9.95 ? `${Math.round(micro)}u` : `${roundToFixed(micro, 1).replace(/\.0$/, '')}u`;
  } else if (price >= 1e-9) {
    const nano = price * 1e9;
    out = nano >= 9.95 ? `${Math.round(nano)}n` : `${roundToFixed(nano, 1).replace(/\.0$/, '')}n`;
  } else {
    out = '<1n';
  }

  return out.length <= 4 ? out : out.slice(0, 4);
}

export function getPricePrecision(price: number): { precision: number; minMove: number } {
  if (!Number.isFinite(price) || price <= 0) return { precision: 2, minMove: 0.01 };
  if (price < 0.0001) return { precision: 8, minMove: 0.00000001 };
  if (price < 0.01) return { precision: 6, minMove: 0.000001 };
  if (price < 1) return { precision: 4, minMove: 0.0001 };
  if (price < 10) return { precision: 3, minMove: 0.001 };
  return { precision: 2, minMove: 0.01 };
}

export function formatTerminalPrice(price: number | null | undefined, withSymbol = true): string {
  if (price === null || price === undefined || !Number.isFinite(price)) return '--';
  const { precision } = getPricePrecision(price);
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  }).format(price);
  return withSymbol ? `$${formatted}` : formatted;
}

export function formatCompactPrice(price: number | null | undefined): string {
  if (price === null || price === undefined || !Number.isFinite(price)) return '--';
  if (price >= 1000) {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(price);
  }
  if (price >= 1) return price.toFixed(2);
  if (price >= 0.01) return price.toFixed(4);
  return price.toFixed(6);
}

export function formatSignedPct(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(digits)}%`;
}

export function formatCountdown(targetMs: number, nowMs: number): string {
  const diff = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const hrs = Math.floor(diff / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  const secs = diff % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export function getDirectionColors(colorTheme: ColorTheme) {
  const greenHex = '#10b981';
  const redHex = '#ef4444';
  if (colorTheme === 'red-up') {
    return {
      upHex: redHex,
      downHex: greenHex,
      upTextClass: 'text-[var(--ct-red)]',
      downTextClass: 'text-[var(--ct-green)]',
      upBgClass: 'bg-[var(--ct-red-bg)] text-[var(--ct-red)]',
      downBgClass: 'bg-[var(--ct-green-bg)] text-[var(--ct-green)]',
      upFlashClass: 'ct-flash-red',
      downFlashClass: 'ct-flash-green',
    };
  }
  return {
    upHex: greenHex,
    downHex: redHex,
    upTextClass: 'text-[var(--ct-green)]',
    downTextClass: 'text-[var(--ct-red)]',
    upBgClass: 'bg-[var(--ct-green-bg)] text-[var(--ct-green)]',
    downBgClass: 'bg-[var(--ct-red-bg)] text-[var(--ct-red)]',
    upFlashClass: 'ct-flash-green',
    downFlashClass: 'ct-flash-red',
  };
}

export function resolveIsDark(theme: 'dark' | 'light' | 'system'): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return true;
}

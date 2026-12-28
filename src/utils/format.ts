import type { ColorTheme } from '../types/cryptotick';

export function formatBadgePrice(price: number | null | undefined): string {
  if (price === null || price === undefined || Number.isNaN(price)) return '...';
  if (price >= 1_000_000) {
    return (price / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  }
  if (price >= 10_000) {
    return (price / 1_000).toFixed(1).replace(/\.0$/, '') + 'k';
  }
  if (price < 0.000001) return '0.00';
  if (price >= 1_000) return Math.round(price).toString();
  const str = price.toString();
  if (str.length <= 5) return str;
  if (price >= 100) return price.toFixed(1);
  if (price >= 1) return parseFloat(price.toFixed(3)).toString().slice(0, 5);
  return price.toFixed(4).slice(0, 5);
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

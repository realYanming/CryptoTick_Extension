import React from 'react';
import { BookmarkSimple, Plus } from '@phosphor-icons/react';
import { formatCompactPrice, formatSignedPct, getDirectionColors } from '../utils/format';
import type { ColorTheme, WatchlistItemData } from '../types/cryptotick';

interface WatchlistStripProps {
  items: WatchlistItemData[];
  activeAsset: string;
  badgeAsset: string;
  colorTheme: ColorTheme;
  stealthBlur: boolean;
  onSelectAsset: (symbol: string) => void;
  onSetBadgeAsset: (symbol: string) => void;
  onOpenSearch: () => void;
  t: (key: string) => string;
}

const MiniSparkline: React.FC<{ points: number[]; stroke: string }> = ({ points, stroke }) => {
  if (!points || points.length < 2) {
    return <div className="w-11 h-4 rounded bg-[var(--ct-surface-2)]/60" />;
  }
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const width = 44;
  const height = 16;
  const pad = 1.5;

  const coords = points
    .map((v, i) => {
      const x = (i / (points.length - 1)) * width;
      const y = height - pad - ((v - min) / range) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="shrink-0">
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
      />
    </svg>
  );
};

const WatchlistStrip: React.FC<WatchlistStripProps> = ({
  items,
  activeAsset,
  badgeAsset,
  colorTheme,
  stealthBlur,
  onSelectAsset,
  onSetBadgeAsset,
  onOpenSearch,
  t,
}) => {
  const dirColors = getDirectionColors(colorTheme);

  return (
    <div className="w-full shrink-0">
      <div className="flex items-stretch gap-1.5 overflow-x-auto ct-scroll pb-1">
        {items.map((item) => {
          const isActive = item.symbol.toUpperCase() === activeAsset.toUpperCase();
          const isBadge = item.symbol.toUpperCase() === badgeAsset.toUpperCase();
          const isUp = (item.change24h ?? 0) >= 0;

          return (
            <div
              key={item.symbol}
              onClick={() => onSelectAsset(item.symbol)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectAsset(item.symbol);
                }
              }}
              className={`group shrink-0 min-w-[104px] px-2 py-1.5 rounded-lg border text-left transition-colors cursor-pointer select-none ${
                isActive
                  ? 'border-[var(--ct-border-strong)] bg-[var(--ct-surface-2)]'
                  : 'border-[var(--ct-border)] bg-[var(--ct-surface)] hover:border-[var(--ct-border-strong)]'
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <div className="flex items-center gap-1 min-w-0">
                  <span className="text-[11px] font-bold tracking-tight text-[var(--ct-text)]">
                    {item.symbol}
                  </span>
                  {isBadge && (
                    <span
                      title={t('setAsBadge')}
                      className="text-[8px] font-bold uppercase px-1 py-px rounded bg-[var(--ct-accent)] text-[var(--ct-accent-fg)] leading-tight"
                    >
                      {t('badgeLabel')}
                    </span>
                  )}
                </div>

                {!isBadge && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSetBadgeAsset(item.symbol);
                    }}
                    title={t('setAsBadge')}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 rounded text-[var(--ct-text-muted)] hover:text-[var(--ct-text)] transition-opacity cursor-pointer"
                  >
                    <BookmarkSimple size={11} weight="regular" />
                  </button>
                )}
              </div>

              <div
                className={`flex items-end justify-between gap-1.5 transition-all ${
                  stealthBlur ? 'blur-[5px] select-none' : ''
                }`}
              >
                <div className="flex flex-col ct-mono leading-tight">
                  <span className="text-[11px] font-medium text-[var(--ct-text)]">
                    {formatCompactPrice(item.price)}
                  </span>
                  <span
                    className={`text-[9.5px] font-medium ${
                      item.change24h === null
                        ? 'text-[var(--ct-text-muted)]'
                        : isUp
                          ? dirColors.upTextClass
                          : dirColors.downTextClass
                    }`}
                  >
                    {formatSignedPct(item.change24h, 2)}
                  </span>
                </div>
                <MiniSparkline
                  points={item.sparkline}
                  stroke={isUp ? dirColors.upHex : dirColors.downHex}
                />
              </div>
            </div>
          );
        })}

        {/* Add coin trigger */}
        <button
          type="button"
          onClick={onOpenSearch}
          title={t('searchTitle')}
          className="shrink-0 w-9 rounded-lg border border-dashed border-[var(--ct-border)] hover:border-[var(--ct-border-strong)] bg-[var(--ct-surface)] hover:bg-[var(--ct-surface-2)] text-[var(--ct-text-muted)] hover:text-[var(--ct-text)] flex items-center justify-center transition-colors cursor-pointer"
        >
          <Plus size={14} weight="bold" />
        </button>
      </div>
    </div>
  );
};

export default WatchlistStrip;

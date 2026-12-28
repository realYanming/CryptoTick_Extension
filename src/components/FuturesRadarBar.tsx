import React, { useEffect, useState } from 'react';
import { CaretDown, CaretRight, Pulse } from '@phosphor-icons/react';
import {
  formatCompactPrice,
  formatCountdown,
  formatSignedPct,
  getDirectionColors,
} from '../utils/format';
import type {
  ColorTheme,
  CrossExchangeSpread,
  FundingRateData,
} from '../types/cryptotick';

interface FuturesRadarBarProps {
  expanded: boolean;
  onToggle: () => void;
  funding: FundingRateData | null;
  spread: CrossExchangeSpread | null;
  fundingAlertThreshold: number;
  colorTheme: ColorTheme;
  stealthBlur: boolean;
  t: (key: string) => string;
}

const FuturesRadarBar: React.FC<FuturesRadarBarProps> = ({
  expanded,
  onToggle,
  funding,
  spread,
  fundingAlertThreshold,
  colorTheme,
  stealthBlur,
  t,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const dirColors = getDirectionColors(colorTheme);

  useEffect(() => {
    if (!funding?.available || !funding.nextFundingTime) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [funding?.available, funding?.nextFundingTime]);

  const hasFunding = Boolean(funding?.available);
  const hasSpread = spread !== null && spread.spreadPct !== null;

  // Gracefully hide entirely if neither futures nor cross-exchange spread is available
  if (!hasFunding && !hasSpread && funding !== null && spread !== null) {
    return null;
  }

  const isExtremeFunding =
    hasFunding && funding !== null && Math.abs(funding.fundingRatePct) >= fundingAlertThreshold;

  return (
    <div className="rounded-lg border border-[var(--ct-border)] bg-[var(--ct-surface)] overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--ct-surface-2)]/60 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {expanded ? (
            <CaretDown size={11} weight="bold" className="text-[var(--ct-text-muted)] shrink-0" />
          ) : (
            <CaretRight size={11} weight="bold" className="text-[var(--ct-text-muted)] shrink-0" />
          )}
          <Pulse size={12} weight="regular" className="text-[var(--ct-text-secondary)] shrink-0" />
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ct-text-secondary)] truncate">
            {t('futuresRadar')}
          </span>
        </div>

        {/* Compact inline summary pills even when collapsed */}
        <div
          className={`flex items-center gap-2 text-[10px] ct-mono shrink-0 transition-all ${
            stealthBlur ? 'blur-[5px] select-none' : ''
          }`}
        >
          {hasFunding && funding && (
            <span
              className={`px-1.5 py-0.5 rounded font-medium ${
                isExtremeFunding
                  ? 'bg-[var(--ct-amber-bg)] text-[var(--ct-amber)]'
                  : funding.fundingRatePct >= 0
                    ? dirColors.upTextClass
                    : dirColors.downTextClass
              }`}
            >
              {formatSignedPct(funding.fundingRatePct, 4)}
            </span>
          )}
          {hasSpread && spread && spread.spreadPct !== null && (
            <span className="text-[var(--ct-text-secondary)]">
              Δ {formatSignedPct(spread.spreadPct, 3)}
            </span>
          )}
        </div>
      </button>

      {expanded && (
        <div
          className={`px-2.5 pb-2 pt-1 border-t border-[var(--ct-border)] grid grid-cols-2 gap-2 text-[10px] transition-all ${
            stealthBlur ? 'blur-[6px] select-none' : ''
          }`}
        >
          {/* Funding Rate Block */}
          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="flex items-center justify-between text-[var(--ct-text-muted)]">
              <span>{t('fundingRate')}</span>
              {hasFunding && funding && (
                <span className="uppercase text-[9px]">{funding.exchange} PERP</span>
              )}
            </div>
            {hasFunding && funding ? (
              <div className="flex items-baseline justify-between gap-1.5 ct-mono">
                <span
                  className={`text-xs font-semibold ${
                    isExtremeFunding
                      ? 'text-[var(--ct-amber)]'
                      : funding.fundingRatePct >= 0
                        ? dirColors.upTextClass
                        : dirColors.downTextClass
                  }`}
                >
                  {formatSignedPct(funding.fundingRatePct, 4)}
                </span>
                <span className="text-[10px] text-[var(--ct-text-muted)]">
                  {t('nextSettle')} {formatCountdown(funding.nextFundingTime, nowMs)}
                </span>
              </div>
            ) : (
              <span className="text-[11px] text-[var(--ct-text-muted)] ct-mono">{t('noPerp')}</span>
            )}
          </div>

          {/* Binance vs OKX Spread Block */}
          <div className="flex flex-col gap-0.5 pl-2 border-l border-[var(--ct-border)] min-w-0">
            <div className="flex items-center justify-between text-[var(--ct-text-muted)]">
              <span className="truncate">{t('spread')}</span>
              {hasSpread && spread?.spreadPct !== null && (
                <span
                  className={`ct-mono font-semibold ${
                    (spread?.spreadPct ?? 0) >= 0 ? dirColors.upTextClass : dirColors.downTextClass
                  }`}
                >
                  {formatSignedPct(spread?.spreadPct, 3)}
                </span>
              )}
            </div>
            {hasSpread && spread ? (
              <div className="flex items-center justify-between gap-1 ct-mono text-[10px] text-[var(--ct-text-secondary)] truncate">
                <span>BN {formatCompactPrice(spread.binancePrice)}</span>
                <span className="text-[var(--ct-text-muted)]">/</span>
                <span>OKX {formatCompactPrice(spread.okxPrice)}</span>
              </div>
            ) : (
              <span className="text-[11px] text-[var(--ct-text-muted)] ct-mono">
                {t('singleExchangeOnly')}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default FuturesRadarBar;

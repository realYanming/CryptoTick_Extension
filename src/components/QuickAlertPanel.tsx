import React, { useState } from 'react';
import { ArrowClockwise, BellRinging, Plus, Trash, X } from '@phosphor-icons/react';
import { MAX_ACTIVE_PRICE_ALERTS, VOLATILITY_PRESETS } from '../utils/constants';
import { formatTerminalPrice } from '../utils/format';
import type { ExchangeId, PriceAlert } from '../types/cryptotick';

interface QuickAlertPanelProps {
  asset: string;
  exchange: ExchangeId;
  livePrice: number | null;
  volatilityThreshold: number;
  timeWindow: number;
  priceAlerts: PriceAlert[];
  onUpdateVolatility: (threshold: number) => void;
  onAddPriceAlert: (condition: 'above' | 'below', targetPrice: number) => void;
  onDeletePriceAlert: (id: string) => void;
  onRearmPriceAlert: (id: string) => void;
  onClose: () => void;
  t: (key: string) => string;
}

const QuickAlertPanel: React.FC<QuickAlertPanelProps> = ({
  asset,
  livePrice,
  volatilityThreshold,
  timeWindow,
  priceAlerts,
  onUpdateVolatility,
  onAddPriceAlert,
  onDeletePriceAlert,
  onRearmPriceAlert,
  onClose,
  t,
}) => {
  const [condition, setCondition] = useState<'above' | 'below'>('above');
  const [priceInput, setPriceInput] = useState('');

  const assetAlerts = priceAlerts.filter(
    (a) => a.asset.toUpperCase() === asset.toUpperCase(),
  );
  const totalActiveAlerts = priceAlerts.filter((a) => a.enabled && !a.triggered).length;
  const isLimitReached = totalActiveAlerts >= MAX_ACTIVE_PRICE_ALERTS;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLimitReached) return;
    const parsed = parseFloat(priceInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    onAddPriceAlert(condition, parsed);
    setPriceInput('');
  };

  return (
    <div className="rounded-lg border border-[var(--ct-border-strong)] bg-[var(--ct-surface)] p-2.5 space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <BellRinging size={13} className="text-[var(--ct-text-secondary)]" />
          <span className="text-[11px] font-semibold text-[var(--ct-text)]">
            {t('quickAlert')} · {asset}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('close')}
          className="p-0.5 rounded text-[var(--ct-text-muted)] hover:text-[var(--ct-text)] cursor-pointer"
        >
          <X size={13} />
        </button>
      </div>

      {/* Volatility quick presets */}
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <span className="text-[var(--ct-text-secondary)]">
          {t('volatilityAlert')} ({timeWindow}m)
        </span>
        <div className="flex items-center gap-1">
          {VOLATILITY_PRESETS.map((preset) => {
            const active = Math.abs(volatilityThreshold - preset) < 0.001;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => onUpdateVolatility(preset)}
                className={`px-2 py-0.5 rounded ct-mono font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--ct-accent)] text-[var(--ct-accent-fg)] border-transparent'
                    : 'bg-[var(--ct-surface-2)] text-[var(--ct-text-secondary)] border-[var(--ct-border)] hover:text-[var(--ct-text)]'
                }`}
              >
                ±{preset}%
              </button>
            );
          })}
        </div>
      </div>

      {/* Target price alert input */}
      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <div className="flex rounded-md border border-[var(--ct-border)] bg-[var(--ct-surface-2)] p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setCondition('above')}
            className={`px-2 py-1 text-[10px] font-semibold rounded cursor-pointer transition-colors ${
              condition === 'above'
                ? 'bg-[var(--ct-surface)] text-[var(--ct-text)]'
                : 'text-[var(--ct-text-muted)] hover:text-[var(--ct-text)]'
            }`}
          >
            {t('above')}
          </button>
          <button
            type="button"
            onClick={() => setCondition('below')}
            className={`px-2 py-1 text-[10px] font-semibold rounded cursor-pointer transition-colors ${
              condition === 'below'
                ? 'bg-[var(--ct-surface)] text-[var(--ct-text)]'
                : 'text-[var(--ct-text-muted)] hover:text-[var(--ct-text)]'
            }`}
          >
            {t('below')}
          </button>
        </div>

        <input
          type="number"
          step="any"
          min="0"
          value={priceInput}
          onChange={(e) => setPriceInput(e.target.value)}
          placeholder={
            livePrice ? `${(livePrice * (condition === 'above' ? 1.02 : 0.98)).toFixed(livePrice < 1 ? 4 : 2)}` : t('targetPricePlaceholder')
          }
          className="flex-1 min-w-0 px-2 py-1 text-xs ct-mono rounded-md bg-[var(--ct-surface-2)] border border-[var(--ct-border)] text-[var(--ct-text)] placeholder:text-[var(--ct-text-muted)] focus:outline-none focus:border-[var(--ct-focus)]"
        />

        <button
          type="submit"
          disabled={isLimitReached}
          className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--ct-accent)] text-[var(--ct-accent-fg)] hover:opacity-90 active:scale-[0.98] transition-all flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <Plus size={12} weight="bold" />
          <span>{t('addTargetAlert')}</span>
        </button>
      </form>

      {isLimitReached && (
        <p className="text-[10px] text-[var(--ct-amber)]">{t('priceAlertLimitReached')}</p>
      )}

      {/* Active/Triggered Price Alerts for current asset */}
      {assetAlerts.length > 0 && (
        <div className="space-y-1 max-h-24 overflow-y-auto ct-scroll pt-1 border-t border-[var(--ct-border)]">
          {assetAlerts.map((alert) => (
            <div
              key={alert.id}
              className="flex items-center justify-between text-[11px] ct-mono px-2 py-1 rounded bg-[var(--ct-surface-2)]/70"
            >
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase text-[var(--ct-text-secondary)]">
                  {alert.condition === 'above' ? t('above') : t('below')}
                </span>
                <span className={alert.triggered ? 'line-through text-[var(--ct-text-muted)]' : 'text-[var(--ct-text)]'}>
                  {formatTerminalPrice(alert.targetPrice)}
                </span>
                {alert.triggered && (
                  <span className="text-[9px] px-1 rounded bg-[var(--ct-amber-bg)] text-[var(--ct-amber)]">
                    {t('triggered')}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                {alert.triggered && (
                  <button
                    type="button"
                    onClick={() => onRearmPriceAlert(alert.id)}
                    title={t('rearm')}
                    className="p-0.5 rounded text-[var(--ct-text-secondary)] hover:text-[var(--ct-text)] cursor-pointer"
                  >
                    <ArrowClockwise size={12} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDeletePriceAlert(alert.id)}
                  aria-label="Delete alert"
                  className="p-0.5 rounded text-[var(--ct-text-muted)] hover:text-[var(--ct-red)] cursor-pointer"
                >
                  <Trash size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default QuickAlertPanel;

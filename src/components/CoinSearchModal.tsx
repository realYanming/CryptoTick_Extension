import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowsClockwise,
  BookmarkSimple,
  MagnifyingGlass,
  Star,
  X,
} from '@phosphor-icons/react';
import { fetchSpotSymbols } from '../services/marketApi';
import { formatCompactPrice, formatSignedPct, getDirectionColors } from '../utils/format';
import type { ColorTheme, ExchangeId, MarketSymbolInfo } from '../types/cryptotick';

interface CoinSearchModalProps {
  open: boolean;
  onClose: () => void;
  exchange: ExchangeId;
  activeAsset: string;
  badgeAsset: string;
  watchlist: string[];
  colorTheme: ColorTheme;
  onSelectAsset: (symbol: string) => void;
  onToggleWatchlist: (symbol: string) => void;
  onSetBadgeAsset: (symbol: string) => void;
  t: (key: string) => string;
}

const CoinSearchModal: React.FC<CoinSearchModalProps> = ({
  open,
  onClose,
  exchange,
  activeAsset,
  badgeAsset,
  watchlist,
  colorTheme,
  onSelectAsset,
  onToggleWatchlist,
  onSetBadgeAsset,
  t,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [symbols, setSymbols] = useState<MarketSymbolInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);

  const dirColors = useMemo(() => getDirectionColors(colorTheme), [colorTheme]);

  // Open/close native <dialog> using showModal()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      setQuery('');
      setHighlightIdx(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Fallback light-dismiss for browsers without native closedby="any" support
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      if (open) onClose();
    };
    dialog.addEventListener('close', handleClose);

    const supportsClosedBy = 'closedBy' in HTMLDialogElement.prototype;
    const handleBackdropClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) {
        dialog.close();
      }
    };

    if (!supportsClosedBy) {
      dialog.addEventListener('click', handleBackdropClick);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (!supportsClosedBy) {
        dialog.removeEventListener('click', handleBackdropClick);
      }
    };
  }, [open, onClose]);

  const loadSymbols = async (forceRefresh = false) => {
    setLoading(true);
    try {
      const list = await fetchSpotSymbols(exchange, forceRefresh);
      setSymbols(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadSymbols(false);
    }
  }, [open, exchange]);

  const watchlistSet = useMemo(() => new Set(watchlist.map((s) => s.toUpperCase())), [watchlist]);

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    if (!q) {
      // Show watchlisted first, then top volume coins
      const pinned = symbols.filter((s) => watchlistSet.has(s.symbol));
      const rest = symbols.filter((s) => !watchlistSet.has(s.symbol)).slice(0, 40);
      return [...pinned, ...rest];
    }
    const exact: MarketSymbolInfo[] = [];
    const prefix: MarketSymbolInfo[] = [];
    const includes: MarketSymbolInfo[] = [];
    for (const item of symbols) {
      if (item.symbol === q) exact.push(item);
      else if (item.symbol.startsWith(q)) prefix.push(item);
      else if (item.symbol.includes(q) || item.pair.includes(q)) includes.push(item);
    }
    return [...exact, ...prefix, ...includes].slice(0, 50);
  }, [symbols, query, watchlistSet]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((prev) => Math.min(prev + 1, Math.max(0, filtered.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter' && filtered[highlightIdx]) {
      e.preventDefault();
      onSelectAsset(filtered[highlightIdx].symbol);
      onClose();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="ct-search-title"
      className="ct-dialog m-auto w-[min(352px,94vw)] rounded-xl"
    >
      <div className="bg-[var(--ct-surface)] border border-[var(--ct-border-strong)] rounded-xl overflow-hidden flex flex-col max-h-[420px]">
        {/* Header + Search Input */}
        <div className="px-3 pt-2.5 pb-2 border-b border-[var(--ct-border)]">
          <div className="flex items-center justify-between mb-2">
            <h2 id="ct-search-title" className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ct-text-secondary)]">
              {t('searchTitle')} · {exchange.toUpperCase()}
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void loadSymbols(true)}
                disabled={loading}
                title={t('refreshList')}
                className="p-1 rounded text-[var(--ct-text-muted)] hover:text-[var(--ct-text)] hover:bg-[var(--ct-surface-2)] transition-colors cursor-pointer disabled:opacity-50"
              >
                <ArrowsClockwise size={13} className={loading ? 'animate-spin' : ''} />
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('close')}
                className="p-1 rounded text-[var(--ct-text-muted)] hover:text-[var(--ct-text)] hover:bg-[var(--ct-surface-2)] transition-colors cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>
          </div>

          <div className="relative flex items-center">
            <MagnifyingGlass
              size={14}
              className="absolute left-2.5 text-[var(--ct-text-muted)] pointer-events-none"
            />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t('searchCoins')}
              className="w-full pl-8 pr-3 py-1.5 text-xs ct-mono rounded-lg bg-[var(--ct-surface-2)] border border-[var(--ct-border)] text-[var(--ct-text)] placeholder:text-[var(--ct-text-muted)] focus:outline-none focus:border-[var(--ct-focus)]"
            />
          </div>
        </div>

        {/* Results List */}
        <div className="flex-1 overflow-y-auto ct-scroll divide-y divide-[var(--ct-border)]/60">
          {loading && symbols.length === 0 ? (
            <div className="p-4 space-y-2">
              {[0, 1, 2, 3, 4].map((n) => (
                <div key={n} className="h-8 rounded bg-[var(--ct-surface-2)] animate-pulse" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-6 text-center text-xs text-[var(--ct-text-muted)]">
              {t('noResults')}
            </div>
          ) : (
            filtered.map((item, idx) => {
              const inList = watchlistSet.has(item.symbol);
              const isSelected = idx === highlightIdx;
              const isCurrent = item.symbol === activeAsset.toUpperCase();
              const isBadge = item.symbol === badgeAsset.toUpperCase();
              const isUp = item.change24h >= 0;

              return (
                <div
                  key={item.pair}
                  onMouseEnter={() => setHighlightIdx(idx)}
                  onClick={() => {
                    onSelectAsset(item.symbol);
                    onClose();
                  }}
                  className={`px-3 py-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    isSelected ? 'bg-[var(--ct-surface-2)]' : 'hover:bg-[var(--ct-surface-2)]/60'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleWatchlist(item.symbol);
                      }}
                      title={inList ? t('removeFromWatchlist') : t('addToWatchlist')}
                      className={`p-0.5 rounded cursor-pointer transition-colors ${
                        inList
                          ? 'text-[var(--ct-amber)]'
                          : 'text-[var(--ct-text-muted)] hover:text-[var(--ct-text)]'
                      }`}
                    >
                      <Star size={14} weight={inList ? 'fill' : 'regular'} />
                    </button>

                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-[var(--ct-text)]">{item.symbol}</span>
                        <span className="text-[10px] text-[var(--ct-text-muted)]">/USDT</span>
                        {isCurrent && (
                          <span className="text-[9px] px-1 rounded bg-[var(--ct-surface)] border border-[var(--ct-border)] text-[var(--ct-text-secondary)]">
                            ACTIVE
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.lastPrice > 0 && (
                      <div className="text-right ct-mono leading-tight">
                        <div className="text-[11px] font-medium text-[var(--ct-text)]">
                          ${formatCompactPrice(item.lastPrice)}
                        </div>
                        <div
                          className={`text-[10px] ${
                            isUp ? dirColors.upTextClass : dirColors.downTextClass
                          }`}
                        >
                          {formatSignedPct(item.change24h)}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSetBadgeAsset(item.symbol);
                      }}
                      title={t('setAsBadge')}
                      className={`p-1 rounded border text-[9px] font-semibold cursor-pointer transition-colors ${
                        isBadge
                          ? 'bg-[var(--ct-accent)] text-[var(--ct-accent-fg)] border-transparent'
                          : 'border-[var(--ct-border)] text-[var(--ct-text-muted)] hover:text-[var(--ct-text)]'
                      }`}
                    >
                      <BookmarkSimple size={11} weight={isBadge ? 'fill' : 'regular'} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </dialog>
  );
};

export default CoinSearchModal;

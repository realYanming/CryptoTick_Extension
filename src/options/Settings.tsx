import '../index.css';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowClockwise,
  ArrowSquareOut,
  BookmarkSimple,
  CaretDown,
  Check,
  Copy,
  Desktop,
  EyeSlash,
  GithubLogo,
  MagnifyingGlass,
  Moon,
  Plus,
  SpeakerHigh,
  Sun,
  Trash,
} from '@phosphor-icons/react';
import { getEnabledAffiliates } from '../config/affiliates';
import { fetchSpotSymbols } from '../services/marketApi';
import {
  DEFAULT_SETTINGS,
  MAX_ACTIVE_PRICE_ALERTS,
  VOLATILITY_PRESETS,
} from '../utils/constants';
import { formatCompactPrice, formatTerminalPrice, resolveIsDark } from '../utils/format';
import { normalizeSettings, storage } from '../utils/storage';
import { createTranslator } from '../utils/translations';
import type {
  CryptoTickSettings,
  MarketSymbolInfo,
  PriceAlert,
  ThemeMode,
} from '../types/cryptotick';
import okxQr from '../assets/qr_okx.png';
import binanceQr from '../assets/qr_binance.png';
import logoOkx from '../assets/logo_okx.png';
import logoBinance from '../assets/logo_binance.png';

const Settings: React.FC = () => {
  const [settings, setSettings] = useState<CryptoTickSettings>(DEFAULT_SETTINGS);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [newWatchSymbol, setNewWatchSymbol] = useState('');
  const [spotSymbols, setSpotSymbols] = useState<MarketSymbolInfo[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [watchNotice, setWatchNotice] = useState<string | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const watchNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [alertAsset, setAlertAsset] = useState('BTC');
  const [alertAssetQuery, setAlertAssetQuery] = useState('BTC');
  const [alertSearchOpen, setAlertSearchOpen] = useState(false);
  const [alertHighlightIdx, setAlertHighlightIdx] = useState(0);
  const alertSearchBoxRef = useRef<HTMLDivElement | null>(null);
  const [alertCondition, setAlertCondition] = useState<'above' | 'below'>('above');
  const [alertPriceInput, setAlertPriceInput] = useState('');

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const loaded = await storage.getSettings();
      if (mounted) {
        setSettings(loaded);
        setAlertAsset(loaded.asset);
        setAlertAssetQuery(loaded.asset);
      }
    })();

    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== 'local') return;
      setSettings((prev) => {
        const patch: Record<string, unknown> = {};
        let hasChange = false;
        for (const [key, change] of Object.entries(changes)) {
          if (key in prev) {
            patch[key] = change.newValue;
            hasChange = true;
          }
        }
        return hasChange ? normalizeSettings({ ...prev, ...patch }) : prev;
      });
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => {
      mounted = false;
      chrome.storage.onChanged.removeListener(onChanged);
    };
  }, []);

  useEffect(() => {
    const apply = () => {
      document.documentElement.classList.toggle('dark', resolveIsDark(settings.theme));
    };
    apply();
    if (settings.theme === 'system' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [settings.theme]);

  const patchSettings = useCallback((patch: Partial<CryptoTickSettings>) => {
    setSettings((prev) => {
      const next = normalizeSettings({ ...prev, ...patch });
      void storage.set(patch as Record<string, unknown>);
      return next;
    });
  }, []);

  const t = useMemo(() => createTranslator(settings.language), [settings.language]);
  const affiliates = useMemo(() => getEnabledAffiliates(), []);

  // Load cached full spot symbol list for autocomplete search
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const list = await fetchSpotSymbols(settings.exchange);
      if (!cancelled) setSpotSymbols(list);
    })();
    return () => {
      cancelled = true;
    };
  }, [settings.exchange]);

  // Close autocomplete dropdowns on outside click
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
      if (alertSearchBoxRef.current && !alertSearchBoxRef.current.contains(e.target as Node)) {
        setAlertSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  const flashWatchNotice = useCallback((msg: string) => {
    setWatchNotice(msg);
    if (watchNoticeTimerRef.current) clearTimeout(watchNoticeTimerRef.current);
    watchNoticeTimerRef.current = setTimeout(() => setWatchNotice(null), 2000);
  }, []);

  const watchlistSet = useMemo(
    () => new Set(settings.watchlist.map((s) => s.toUpperCase())),
    [settings.watchlist],
  );

  const filteredCandidates = useMemo(() => {
    const q = newWatchSymbol.trim().toUpperCase().replace(/USDT$/i, '');
    if (!q) {
      return spotSymbols.filter((item) => !watchlistSet.has(item.symbol)).slice(0, 8);
    }
    const exact: MarketSymbolInfo[] = [];
    const prefix: MarketSymbolInfo[] = [];
    const includes: MarketSymbolInfo[] = [];
    for (const item of spotSymbols) {
      if (item.symbol === q) exact.push(item);
      else if (item.symbol.startsWith(q)) prefix.push(item);
      else if (item.symbol.includes(q) || item.pair.includes(q)) includes.push(item);
    }
    return [...exact, ...prefix, ...includes].slice(0, 8);
  }, [spotSymbols, newWatchSymbol, watchlistSet]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [newWatchSymbol]);

  const spotSymbolMap = useMemo(() => {
    const map = new Map<string, MarketSymbolInfo>();
    for (const item of spotSymbols) {
      map.set(item.symbol, item);
    }
    return map;
  }, [spotSymbols]);

  const alertCandidates = useMemo(() => {
    const q = alertAssetQuery.trim().toUpperCase().replace(/USDT$/i, '');
    const isIdleOrExactSelected = !q || q === alertAsset.toUpperCase();
    if (isIdleOrExactSelected) {
      const watchItems: MarketSymbolInfo[] = settings.watchlist.map((sym) => {
        const hit = spotSymbolMap.get(sym);
        return (
          hit ?? {
            symbol: sym,
            pair: settings.exchange === 'binance' ? `${sym}USDT` : `${sym}-USDT`,
            lastPrice: 0,
            change24h: 0,
            quoteVolume: 0,
          }
        );
      });
      const rest = spotSymbols.filter((item) => !watchlistSet.has(item.symbol)).slice(0, 6);
      return [...watchItems, ...rest].slice(0, 10);
    }

    const exact: MarketSymbolInfo[] = [];
    const prefix: MarketSymbolInfo[] = [];
    const includes: MarketSymbolInfo[] = [];
    for (const item of spotSymbols) {
      if (item.symbol === q) exact.push(item);
      else if (item.symbol.startsWith(q)) prefix.push(item);
      else if (item.symbol.includes(q) || item.pair.includes(q)) includes.push(item);
    }
    return [...exact, ...prefix, ...includes].slice(0, 10);
  }, [
    alertAssetQuery,
    alertAsset,
    settings.watchlist,
    settings.exchange,
    spotSymbols,
    spotSymbolMap,
    watchlistSet,
  ]);

  useEffect(() => {
    setAlertHighlightIdx(0);
  }, [alertAssetQuery]);

  const activePriceAlertCount = useMemo(
    () => settings.priceAlerts.filter((a) => a.enabled && !a.triggered).length,
    [settings.priceAlerts],
  );
  const isPriceAlertLimitReached = activePriceAlertCount >= MAX_ACTIVE_PRICE_ALERTS;

  const selectAlertSymbol = (symbol: string) => {
    const sym = symbol.trim().toUpperCase().replace(/USDT$/i, '').replace(/[^A-Z0-9]/g, '');
    if (!sym) return;
    setAlertAsset(sym);
    setAlertAssetQuery(sym);
    setAlertSearchOpen(false);
  };

  const handleAlertSymbolKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!alertSearchOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setAlertSearchOpen(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setAlertHighlightIdx((prev) => Math.min(prev + 1, Math.max(0, alertCandidates.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setAlertHighlightIdx((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter' && alertSearchOpen) {
      e.preventDefault();
      const picked = alertCandidates[alertHighlightIdx];
      if (picked) {
        selectAlertSymbol(picked.symbol);
      } else if (alertAssetQuery.trim()) {
        selectAlertSymbol(alertAssetQuery);
      }
    } else if (e.key === 'Escape') {
      setAlertSearchOpen(false);
      setAlertAssetQuery(alertAsset);
    }
  };

  const copyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const addWatchlistSymbol = (rawSymbol: string, alsoSetBadge = false) => {
    const sym = rawSymbol.trim().toUpperCase().replace(/USDT$/i, '').replace(/[^A-Z0-9]/g, '');
    if (!sym) return;

    const alreadyExists = settings.watchlist.includes(sym);
    if (alreadyExists) {
      if (alsoSetBadge) {
        patchSettings({ badgeAsset: sym });
        flashWatchNotice(`${sym} → ${t('badgeLabel')}`);
      } else {
        flashWatchNotice(`${sym} · ${t('alreadyInWatchlist')}`);
      }
      setNewWatchSymbol('');
      setSearchOpen(false);
      return;
    }

    const patch: Partial<CryptoTickSettings> = {
      watchlist: [...settings.watchlist, sym],
    };
    if (alsoSetBadge) {
      patch.badgeAsset = sym;
    }
    patchSettings(patch);
    flashWatchNotice(alsoSetBadge ? `${sym} → ${t('badgeLabel')}` : `${sym} · ${t('addedToWatchlist')}`);
    setNewWatchSymbol('');
    setSearchOpen(false);
  };

  const handleAddWatchlist = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchOpen && filteredCandidates.length > 0 && newWatchSymbol.trim()) {
      const picked = filteredCandidates[highlightIdx];
      if (picked) {
        addWatchlistSymbol(picked.symbol, false);
        return;
      }
    }
    addWatchlistSymbol(newWatchSymbol, false);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!searchOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setSearchOpen(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((prev) => Math.min(prev + 1, Math.max(0, filteredCandidates.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Escape') {
      setSearchOpen(false);
    }
  };

  const handleRemoveWatchlist = (sym: string) => {
    if (settings.watchlist.length <= 1) return;
    const next = settings.watchlist.filter((item) => item !== sym);
    const patch: Partial<CryptoTickSettings> = { watchlist: next };
    if (settings.badgeAsset === sym) patch.badgeAsset = next[0];
    if (settings.asset === sym) patch.asset = next[0];
    patchSettings(patch);
  };

  const handleAddPriceAlert = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPriceAlertLimitReached) return;
    const normalizedSym = (alertAssetQuery || alertAsset)
      .trim()
      .toUpperCase()
      .replace(/USDT$/i, '')
      .replace(/[^A-Z0-9]/g, '');
    const parsed = parseFloat(alertPriceInput);
    if (!normalizedSym || !Number.isFinite(parsed) || parsed <= 0) return;
    setAlertAsset(normalizedSym);
    setAlertAssetQuery(normalizedSym);
    setAlertSearchOpen(false);
    const nextAlert: PriceAlert = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      asset: normalizedSym,
      exchange: 'any',
      targetPrice: parsed,
      condition: alertCondition,
      enabled: true,
      triggered: false,
      createdAt: Date.now(),
    };
    patchSettings({ priceAlerts: [nextAlert, ...settings.priceAlerts] });
    setAlertPriceInput('');
  };

  const handleRearmAlert = (id: string) => {
    if (isPriceAlertLimitReached) return;
    patchSettings({
      priceAlerts: settings.priceAlerts.map((a) =>
        a.id === id ? { ...a, enabled: true, triggered: false, triggeredAt: undefined } : a,
      ),
    });
  };

  const handleDeleteAlert = (id: string) => {
    patchSettings({
      priceAlerts: settings.priceAlerts.filter((a) => a.id !== id),
    });
  };

  const triggerTestSound = (sound: 'rise' | 'fall') => {
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      void chrome.runtime.sendMessage({ type: 'TEST_SOUND', sound });
    }
  };

  return (
    <div className="min-h-screen bg-[var(--ct-canvas)] text-[var(--ct-text)] py-8 px-4 flex justify-center">
      <div className="w-full max-w-[720px] space-y-6">
        {/* Header Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[var(--ct-border)]">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-[var(--ct-text)]">CryptoTick</h1>
              <span className="px-1.5 py-0.5 text-[10px] font-semibold ct-mono rounded bg-[var(--ct-surface-2)] border border-[var(--ct-border)] text-[var(--ct-text-secondary)]">
                V2.0
              </span>
            </div>
            <p className="text-xs text-[var(--ct-text-secondary)] mt-1">{t('subtitle')}</p>
          </div>

          <div className="flex items-center gap-2">
            {/* Language */}
            <div className="flex p-0.5 rounded-lg bg-[var(--ct-surface)] border border-[var(--ct-border)]">
              {(['en', 'zh'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => patchSettings({ language: lang })}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    settings.language === lang
                      ? 'bg-[var(--ct-accent)] text-[var(--ct-accent-fg)]'
                      : 'text-[var(--ct-text-secondary)] hover:text-[var(--ct-text)]'
                  }`}
                >
                  {lang === 'en' ? 'EN' : '中文'}
                </button>
              ))}
            </div>

            {/* Theme */}
            <div className="flex p-0.5 rounded-lg bg-[var(--ct-surface)] border border-[var(--ct-border)]">
              {(
                [
                  { id: 'light', icon: Sun, label: t('light') },
                  { id: 'dark', icon: Moon, label: t('dark') },
                  { id: 'system', icon: Desktop, label: t('system') },
                ] as const
              ).map(({ id, icon: Icon, label }) => (
                <button
                  key={id}
                  type="button"
                  title={label}
                  aria-label={label}
                  onClick={() => patchSettings({ theme: id as ThemeMode })}
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    settings.theme === id
                      ? 'bg-[var(--ct-accent)] text-[var(--ct-accent-fg)]'
                      : 'text-[var(--ct-text-secondary)] hover:text-[var(--ct-text)]'
                  }`}
                >
                  <Icon size={14} weight="regular" />
                </button>
              ))}
            </div>
          </div>
        </header>

        {/* Section 1: Data Source & Watchlist */}
        <section className="rounded-xl border border-[var(--ct-border)] bg-[var(--ct-surface)] p-5 space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ct-text-secondary)]">
            {t('dataSource')}
          </h2>

          {/* Clean 2-column top row: Exchange + Fallback Polling Interval */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--ct-text-secondary)]">
                {t('exchange')}
              </label>
              <div className="relative">
                <select
                  value={settings.exchange}
                  onChange={(e) => patchSettings({ exchange: e.target.value as 'binance' | 'okx' })}
                  className="w-full h-9 appearance-none pl-3 pr-9 rounded-lg bg-[var(--ct-surface-2)] border border-[var(--ct-border)] text-xs font-medium text-[var(--ct-text)] focus:outline-none focus:border-[var(--ct-focus)] cursor-pointer"
                >
                  <option value="binance">Binance</option>
                  <option value="okx">OKX</option>
                </select>
                <CaretDown
                  size={12}
                  weight="bold"
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ct-text-secondary)]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[var(--ct-text-secondary)]">
                {t('backupInterval')}
              </label>
              <input
                type="number"
                min={5}
                value={settings.refreshInterval}
                onChange={(e) =>
                  patchSettings({ refreshInterval: Math.max(5, parseInt(e.target.value, 10) || 5) })
                }
                className="w-full h-9 px-3 rounded-lg bg-[var(--ct-surface-2)] border border-[var(--ct-border)] text-xs ct-mono text-[var(--ct-text)] focus:outline-none focus:border-[var(--ct-focus)]"
              />
            </div>
          </div>

          <p className="text-[11px] text-[var(--ct-text-muted)] -mt-1">{t('backupWarning')}</p>

          {/* Unified Watchlist Chips + Click-to-Set Toolbar Badge */}
          <div className="pt-3.5 border-t border-[var(--ct-border)] space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ct-text)]">
                {t('watchlistAndBadge')}
              </span>
              <span className="text-[11px] text-[var(--ct-text-muted)]">
                {t('watchlistBadgeHint')}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2" data-ct-watchlist-chips="true">
              {settings.watchlist.map((sym) => {
                const isBadge = sym.toUpperCase() === settings.badgeAsset.toUpperCase();
                return (
                  <div
                    key={sym}
                    role="button"
                    tabIndex={0}
                    data-ct-chip={sym}
                    data-ct-badge-active={isBadge ? 'true' : 'false'}
                    onClick={() => patchSettings({ badgeAsset: sym })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        patchSettings({ badgeAsset: sym });
                      }
                    }}
                    title={isBadge ? `${sym} · ${t('badgeLabel')}` : t('setAsBadge')}
                    className={`inline-flex items-center gap-1.5 pl-2.5 pr-2 py-1 rounded-md text-xs ct-mono font-semibold border transition-colors cursor-pointer select-none ${
                      isBadge
                        ? 'bg-[var(--ct-accent)] text-[var(--ct-accent-fg)] border-transparent'
                        : 'bg-[var(--ct-surface-2)] text-[var(--ct-text)] border-[var(--ct-border)] hover:border-[var(--ct-border-strong)]'
                    }`}
                  >
                    <BookmarkSimple
                      size={11}
                      weight={isBadge ? 'fill' : 'regular'}
                      className={isBadge ? 'opacity-100' : 'opacity-45'}
                    />
                    <span>{sym}</span>
                    {isBadge && (
                      <span className="text-[9px] uppercase tracking-wider opacity-80 font-sans">
                        {t('badgeLabel')}
                      </span>
                    )}
                    {settings.watchlist.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveWatchlist(sym);
                        }}
                        aria-label={`Remove ${sym}`}
                        className={`ml-0.5 leading-none px-0.5 rounded cursor-pointer transition-colors ${
                          isBadge
                            ? 'opacity-70 hover:opacity-100'
                            : 'text-[var(--ct-text-muted)] hover:text-[var(--ct-red)]'
                        }`}
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Full-symbol Autocomplete Search & Add */}
            <div ref={searchBoxRef} className="relative max-w-md">
              <form onSubmit={handleAddWatchlist} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <MagnifyingGlass
                    size={13}
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ct-text-muted)]"
                  />
                  <input
                    type="text"
                    value={newWatchSymbol}
                    onFocus={() => setSearchOpen(true)}
                    onChange={(e) => {
                      setNewWatchSymbol(e.target.value);
                      setSearchOpen(true);
                    }}
                    onKeyDown={handleSearchKeyDown}
                    placeholder={t('watchlistSearchPlaceholder')}
                    data-ct-watchlist-search="true"
                    className="w-full h-9 pl-8 pr-3 rounded-lg bg-[var(--ct-surface-2)] border border-[var(--ct-border)] text-xs ct-mono text-[var(--ct-text)] placeholder:text-[var(--ct-text-muted)] focus:outline-none focus:border-[var(--ct-focus)]"
                  />
                </div>
                <button
                  type="submit"
                  className="h-9 px-3 rounded-lg text-xs font-semibold bg-[var(--ct-accent)] text-[var(--ct-accent-fg)] hover:opacity-90 flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Plus size={12} weight="bold" />
                  <span>{t('addToWatchlist')}</span>
                </button>
              </form>

              {/* Autocomplete Candidates Popover */}
              {searchOpen && filteredCandidates.length > 0 && (
                <div
                  data-ct-watchlist-dropdown="true"
                  className="absolute left-0 right-0 mt-1.5 z-30 rounded-lg border border-[var(--ct-border-strong)] bg-[var(--ct-surface)] shadow-lg overflow-hidden divide-y divide-[var(--ct-border)]/70 max-h-60 overflow-y-auto ct-scroll"
                >
                  {filteredCandidates.map((item, idx) => {
                    const exists = watchlistSet.has(item.symbol);
                    const active = idx === highlightIdx;
                    return (
                      <div
                        key={item.pair}
                        onMouseEnter={() => setHighlightIdx(idx)}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          addWatchlistSymbol(item.symbol, false);
                        }}
                        className={`px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors ${
                          active ? 'bg-[var(--ct-surface-2)]' : 'hover:bg-[var(--ct-surface-2)]/60'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="ct-mono font-bold text-[var(--ct-text)]">
                            {item.symbol}
                          </span>
                          <span className="ct-mono text-[10px] text-[var(--ct-text-muted)]">
                            /USDT
                          </span>
                          {item.lastPrice > 0 && (
                            <span className="ct-mono text-[10.5px] text-[var(--ct-text-secondary)]">
                              ${formatCompactPrice(item.lastPrice)}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {exists ? (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--ct-surface-2)] border border-[var(--ct-border)] text-[var(--ct-text-muted)]">
                              {t('alreadyInWatchlist')}
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  addWatchlistSymbol(item.symbol, false);
                                }}
                                className="px-2 py-0.5 rounded text-[10.5px] font-semibold bg-[var(--ct-surface)] border border-[var(--ct-border)] hover:border-[var(--ct-border-strong)] text-[var(--ct-text)] cursor-pointer transition-colors"
                              >
                                + {t('addToWatchlist')}
                              </button>
                              <button
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  addWatchlistSymbol(item.symbol, true);
                                }}
                                title={t('addAndSetBadge')}
                                className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-[var(--ct-surface)] border border-[var(--ct-border)] hover:border-[var(--ct-border-strong)] text-[var(--ct-text-secondary)] hover:text-[var(--ct-text)] inline-flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                <BookmarkSimple size={10} weight="fill" />
                                <span>{t('badgeLabel')}</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {watchNotice && (
                <p className="mt-1.5 text-[11px] ct-mono text-[var(--ct-text-secondary)]">
                  {watchNotice}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Section 2: Dual-Track & Funding Alerts */}
        <section className="rounded-xl border border-[var(--ct-border)] bg-[var(--ct-surface)] p-5 space-y-5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ct-text-secondary)]">
            {t('alerts')}
          </h2>

          {/* Track 1: Short-term Volatility */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ct-text)]">
                {t('volatilityAlert')}
              </span>
              <div className="flex items-center gap-1">
                {VOLATILITY_PRESETS.map((preset) => {
                  const active = Math.abs(settings.volatilityThreshold - preset) < 0.001;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => patchSettings({ volatilityThreshold: preset })}
                      className={`px-2 py-0.5 rounded text-[11px] ct-mono font-medium border transition-colors cursor-pointer ${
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs text-[var(--ct-text-secondary)]">
                  {t('threshold')}
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={settings.volatilityThreshold}
                    onChange={(e) =>
                      patchSettings({
                        volatilityThreshold: Math.max(0.1, parseFloat(e.target.value) || 1),
                      })
                    }
                    className="w-full h-9 pl-3 pr-8 rounded-lg bg-[var(--ct-surface-2)] border border-[var(--ct-border)] text-xs ct-mono text-[var(--ct-text)] focus:outline-none focus:border-[var(--ct-focus)]"
                  />
                  <span className="absolute right-3 top-2.5 text-[11px] text-[var(--ct-text-muted)] ct-mono">
                    %
                  </span>
                </div>
                <p className="text-[11px] text-[var(--ct-text-muted)]">{t('thresholdDesc')}</p>
              </div>

              <div className="space-y-1">
                <label className="block text-xs text-[var(--ct-text-secondary)]">
                  {t('timeWindow')}
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min="1"
                    value={settings.timeWindow}
                    onChange={(e) =>
                      patchSettings({
                        timeWindow: Math.max(1, parseInt(e.target.value, 10) || 1),
                      })
                    }
                    className="w-full h-9 pl-3 pr-10 rounded-lg bg-[var(--ct-surface-2)] border border-[var(--ct-border)] text-xs ct-mono text-[var(--ct-text)] focus:outline-none focus:border-[var(--ct-focus)]"
                  />
                  <span className="absolute right-3 top-2.5 text-[11px] text-[var(--ct-text-muted)] ct-mono">
                    min
                  </span>
                </div>
                <p className="text-[11px] text-[var(--ct-text-muted)]">{t('timeWindowDesc')}</p>
              </div>
            </div>
          </div>

          {/* Track 2: Target Price Alerts */}
          <div className="pt-4 border-t border-[var(--ct-border)] space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[var(--ct-text)]">{t('priceAlerts')}</div>
                <p className="text-[11px] text-[var(--ct-text-muted)] mt-0.5">
                  {t('priceAlertsDesc')}
                </p>
              </div>
              <span
                data-ct-alert-counter="true"
                className={`shrink-0 px-2 py-0.5 rounded text-[10.5px] ct-mono font-semibold border ${
                  isPriceAlertLimitReached
                    ? 'bg-[var(--ct-amber-bg)] text-[var(--ct-amber)] border-transparent'
                    : 'bg-[var(--ct-surface-2)] text-[var(--ct-text-secondary)] border-[var(--ct-border)]'
                }`}
              >
                {activePriceAlertCount} / {MAX_ACTIVE_PRICE_ALERTS}
              </span>
            </div>

            <form onSubmit={handleAddPriceAlert} className="flex flex-wrap items-center gap-2">
              {/* All-Symbol Autocomplete Combobox */}
              <div ref={alertSearchBoxRef} className="relative w-[124px] shrink-0">
                <MagnifyingGlass
                  size={12}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ct-text-muted)]"
                />
                <input
                  type="text"
                  value={alertAssetQuery}
                  onClick={() => setAlertSearchOpen(true)}
                  onFocus={(e) => {
                    setAlertSearchOpen(true);
                    e.currentTarget.select();
                  }}
                  onChange={(e) => {
                    setAlertAssetQuery(e.target.value.toUpperCase());
                    setAlertSearchOpen(true);
                  }}
                  onBlur={() => {
                    const cleaned = alertAssetQuery
                      .trim()
                      .toUpperCase()
                      .replace(/USDT$/i, '')
                      .replace(/[^A-Z0-9]/g, '');
                    if (cleaned) {
                      setAlertAsset(cleaned);
                      setAlertAssetQuery(cleaned);
                    } else {
                      setAlertAssetQuery(alertAsset);
                    }
                  }}
                  onKeyDown={handleAlertSymbolKeyDown}
                  placeholder={t('alertSymbolPlaceholder')}
                  data-ct-alert-symbol-input="true"
                  className="w-full h-9 pl-7 pr-2.5 rounded-lg bg-[var(--ct-surface-2)] border border-[var(--ct-border)] text-xs ct-mono font-semibold text-[var(--ct-text)] placeholder:text-[var(--ct-text-muted)] focus:outline-none focus:border-[var(--ct-focus)]"
                />

                {alertSearchOpen && alertCandidates.length > 0 && (
                  <div
                    data-ct-alert-symbol-dropdown="true"
                    className="absolute left-0 mt-1.5 w-[240px] z-30 rounded-lg border border-[var(--ct-border-strong)] bg-[var(--ct-surface)] shadow-lg overflow-hidden divide-y divide-[var(--ct-border)]/70 max-h-56 overflow-y-auto ct-scroll"
                  >
                    {alertCandidates.map((item, idx) => {
                      const inWatch = watchlistSet.has(item.symbol);
                      const highlighted = idx === alertHighlightIdx;
                      return (
                        <button
                          key={item.pair}
                          type="button"
                          onMouseEnter={() => setAlertHighlightIdx(idx)}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            selectAlertSymbol(item.symbol);
                          }}
                          className={`w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left text-xs cursor-pointer transition-colors ${
                            highlighted
                              ? 'bg-[var(--ct-surface-2)]'
                              : 'hover:bg-[var(--ct-surface-2)]/60'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="ct-mono font-bold text-[var(--ct-text)]">
                              {item.symbol}
                            </span>
                            <span className="ct-mono text-[10px] text-[var(--ct-text-muted)]">
                              /USDT
                            </span>
                            {inWatch && (
                              <span className="text-[9px] px-1 py-px rounded bg-[var(--ct-surface-2)] border border-[var(--ct-border)] text-[var(--ct-text-secondary)]">
                                {t('watchlistTag')}
                              </span>
                            )}
                          </div>
                          {item.lastPrice > 0 && (
                            <span className="ct-mono text-[10.5px] text-[var(--ct-text-secondary)] shrink-0">
                              ${formatCompactPrice(item.lastPrice)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="h-9 flex items-center rounded-lg border border-[var(--ct-border)] bg-[var(--ct-surface-2)] p-0.5 shrink-0">
                {(['above', 'below'] as const).map((cond) => (
                  <button
                    key={cond}
                    type="button"
                    onClick={() => setAlertCondition(cond)}
                    className={`h-full px-2.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                      alertCondition === cond
                        ? 'bg-[var(--ct-surface)] text-[var(--ct-text)]'
                        : 'text-[var(--ct-text-muted)] hover:text-[var(--ct-text)]'
                    }`}
                  >
                    {t(cond)}
                  </button>
                ))}
              </div>

              <input
                type="number"
                step="any"
                min="0"
                disabled={isPriceAlertLimitReached}
                value={alertPriceInput}
                onChange={(e) => setAlertPriceInput(e.target.value)}
                placeholder={t('targetPricePlaceholder')}
                className="flex-1 min-w-[140px] h-9 px-3 rounded-lg bg-[var(--ct-surface-2)] border border-[var(--ct-border)] text-xs ct-mono text-[var(--ct-text)] placeholder:text-[var(--ct-text-muted)] focus:outline-none focus:border-[var(--ct-focus)] disabled:opacity-50"
              />

              <button
                type="submit"
                disabled={isPriceAlertLimitReached}
                className="h-9 px-3.5 rounded-lg text-xs font-semibold bg-[var(--ct-accent)] text-[var(--ct-accent-fg)] hover:opacity-90 flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Plus size={13} weight="bold" />
                <span>{t('addTargetAlert')}</span>
              </button>
            </form>

            {isPriceAlertLimitReached && (
              <p className="text-[11px] text-[var(--ct-amber)]">
                {t('priceAlertLimitReached')}
              </p>
            )}

            {settings.priceAlerts.length === 0 ? (
              <p className="text-xs text-[var(--ct-text-muted)]">{t('noPriceAlerts')}</p>
            ) : (
              <div className="divide-y divide-[var(--ct-border)] rounded-lg border border-[var(--ct-border)] overflow-hidden">
                {settings.priceAlerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 bg-[var(--ct-surface-2)]/40 text-xs ct-mono"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[var(--ct-text)]">{alert.asset}</span>
                      <span className="text-[11px] text-[var(--ct-text-secondary)]">
                        {alert.condition === 'above' ? t('above') : t('below')}
                      </span>
                      <span
                        className={
                          alert.triggered
                            ? 'line-through text-[var(--ct-text-muted)]'
                            : 'font-semibold text-[var(--ct-text)]'
                        }
                      >
                        {formatTerminalPrice(alert.targetPrice)}
                      </span>
                      {alert.triggered && (
                        <span className="px-1.5 py-0.5 text-[10px] rounded bg-[var(--ct-amber-bg)] text-[var(--ct-amber)]">
                          {t('triggered')}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {alert.triggered && (
                        <button
                          type="button"
                          onClick={() => handleRearmAlert(alert.id)}
                          title={t('rearm')}
                          className="p-1 rounded text-[var(--ct-text-secondary)] hover:text-[var(--ct-text)] cursor-pointer"
                        >
                          <ArrowClockwise size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteAlert(alert.id)}
                        aria-label="Delete alert"
                        className="p-1 rounded text-[var(--ct-text-muted)] hover:text-[var(--ct-red)] cursor-pointer"
                      >
                        <Trash size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Track 3: Funding Rate Extreme Alert */}
          <div className="pt-4 border-t border-[var(--ct-border)] space-y-3">
            <ToggleRow
              label={t('fundingAlert')}
              description={t('fundingAlertDesc')}
              checked={settings.fundingAlertEnabled}
              onChange={(checked) => patchSettings({ fundingAlertEnabled: checked })}
            />
            {settings.fundingAlertEnabled && (
              <div className="flex items-center gap-3">
                <label className="text-xs text-[var(--ct-text-secondary)]">
                  {t('fundingThreshold')}
                </label>
                <div className="relative w-28">
                  <input
                    type="number"
                    step="0.01"
                    min="0.005"
                    value={settings.fundingAlertThreshold}
                    onChange={(e) =>
                      patchSettings({
                        fundingAlertThreshold: Math.max(0.005, parseFloat(e.target.value) || 0.05),
                      })
                    }
                    className="w-full h-8 pl-2.5 pr-7 rounded-lg bg-[var(--ct-surface-2)] border border-[var(--ct-border)] text-xs ct-mono text-[var(--ct-text)] focus:outline-none focus:border-[var(--ct-focus)]"
                  />
                  <span className="absolute right-2.5 top-2 text-[11px] text-[var(--ct-text-muted)] ct-mono">
                    %
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Delivery Channels */}
          <div className="pt-4 border-t border-[var(--ct-border)] space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="text-xs font-medium text-[var(--ct-text)]">{t('enableSound')}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => triggerTestSound('rise')}
                    className="px-2 py-0.5 text-[10px] ct-mono rounded border border-[var(--ct-border)] text-[var(--ct-text-secondary)] hover:text-[var(--ct-text)] flex items-center gap-1 cursor-pointer"
                  >
                    <SpeakerHigh size={11} /> ▲
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerTestSound('fall')}
                    className="px-2 py-0.5 text-[10px] ct-mono rounded border border-[var(--ct-border)] text-[var(--ct-text-secondary)] hover:text-[var(--ct-text)] flex items-center gap-1 cursor-pointer"
                  >
                    <SpeakerHigh size={11} /> ▼
                  </button>
                </div>
              </div>
              <Switch
                checked={settings.alertsEnabled.sound}
                onChange={(checked) =>
                  patchSettings({ alertsEnabled: { ...settings.alertsEnabled, sound: checked } })
                }
              />
            </div>

            <ToggleRow
              label={t('desktopNotification')}
              checked={settings.alertsEnabled.notification}
              onChange={(checked) =>
                patchSettings({
                  alertsEnabled: { ...settings.alertsEnabled, notification: checked },
                })
              }
            />
          </div>
        </section>

        {/* Section 3: Boss Key / Stealth Mode */}
        <section className="rounded-xl border border-[var(--ct-border)] bg-[var(--ct-surface)] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <EyeSlash size={15} className="text-[var(--ct-text-secondary)]" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ct-text-secondary)]">
              {t('stealthSection')}
            </h2>
          </div>

          <ToggleRow
            label={t('stealthMode')}
            description={t('stealthModeDesc')}
            checked={settings.stealthMode}
            onChange={(checked) => patchSettings({ stealthMode: checked })}
          />

          <ToggleRow
            label={t('stealthSilenceNotifications')}
            checked={settings.stealthSilenceNotifications}
            onChange={(checked) => patchSettings({ stealthSilenceNotifications: checked })}
          />

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[var(--ct-text-secondary)]">
              {t('stealthStyle')}
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { id: 'neutral', label: t('stealthNeutral') },
                  { id: 'blur', label: t('stealthBlur') },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patchSettings({ stealthStyle: opt.id })}
                  className={`px-3 py-2.5 rounded-lg border text-xs font-medium text-left transition-colors cursor-pointer ${
                    settings.stealthStyle === opt.id
                      ? 'border-[var(--ct-accent)] bg-[var(--ct-surface-2)] text-[var(--ct-text)]'
                      : 'border-[var(--ct-border)] text-[var(--ct-text-secondary)] hover:border-[var(--ct-border-strong)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Section 4: Appearance & Market Direction Colors */}
        <section className="rounded-xl border border-[var(--ct-border)] bg-[var(--ct-surface)] p-5 space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ct-text-secondary)]">
            {t('appearance')}
          </h2>

          {/* Toolbar Display Mode (Classic Badge vs Large Numeric Dia Canvas) */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[var(--ct-text-secondary)]">
              {t('toolbarDisplayMode')}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                data-ct-toolbar-mode="badge"
                aria-pressed={settings.toolbarDisplayMode === 'badge'}
                onClick={() => patchSettings({ toolbarDisplayMode: 'badge' })}
                className={`rounded-lg border p-3.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                  settings.toolbarDisplayMode === 'badge'
                    ? 'border-[var(--ct-accent)] bg-[var(--ct-surface-2)]'
                    : 'border-[var(--ct-border)] hover:border-[var(--ct-border-strong)]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--ct-text)]">
                    {t('toolbarModeBadge')}
                  </div>
                </div>
                <div
                  aria-hidden="true"
                  className="relative w-7 h-7 rounded-md bg-[var(--ct-surface)] border border-[var(--ct-border-strong)] flex items-center justify-center shrink-0"
                >
                  <span className="text-[9px] font-bold ct-mono text-[var(--ct-text-muted)]">
                    CT
                  </span>
                  <span className="absolute -bottom-1 -right-1 px-1 py-px rounded text-[8px] leading-none font-bold ct-mono bg-[#059669] text-white">
                    49k
                  </span>
                </div>
              </button>

              <button
                type="button"
                data-ct-toolbar-mode="icon-canvas"
                aria-pressed={settings.toolbarDisplayMode === 'icon-canvas'}
                onClick={() => patchSettings({ toolbarDisplayMode: 'icon-canvas' })}
                className={`rounded-lg border p-3.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                  settings.toolbarDisplayMode === 'icon-canvas'
                    ? 'border-[var(--ct-accent)] bg-[var(--ct-surface-2)]'
                    : 'border-[var(--ct-border)] hover:border-[var(--ct-border-strong)]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--ct-text)]">
                    {t('toolbarModeCanvas')}
                  </div>
                </div>
                <div
                  aria-hidden="true"
                  className="w-7 h-7 rounded-[6px] bg-[#15803d] text-white flex flex-col items-center justify-center leading-none shrink-0 border border-white/15"
                >
                  <span className="text-[7px] font-bold tracking-tight opacity-90">BTC</span>
                  <span className="text-[10px] font-extrabold ct-mono mt-0.5">49k</span>
                </div>
              </button>
            </div>
            <p className="text-[11px] text-[var(--ct-text-muted)]">
              {t('toolbarDisplayModeDesc')}
            </p>
          </div>

          <div className="pt-3 border-t border-[var(--ct-border)] grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => patchSettings({ colorTheme: 'green-up' })}
              className={`rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
                settings.colorTheme === 'green-up'
                  ? 'border-[var(--ct-accent)] bg-[var(--ct-surface-2)]'
                  : 'border-[var(--ct-border)] hover:border-[var(--ct-border-strong)]'
              }`}
            >
              <div className="text-xs font-bold text-[var(--ct-text)] mb-1.5">
                {t('globalStandard')}
              </div>
              <div className="flex gap-3 ct-mono text-[11px]">
                <span className="text-[var(--ct-green)]">▲ {t('up')}</span>
                <span className="text-[var(--ct-red)]">▼ {t('down')}</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => patchSettings({ colorTheme: 'red-up' })}
              className={`rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
                settings.colorTheme === 'red-up'
                  ? 'border-[var(--ct-accent)] bg-[var(--ct-surface-2)]'
                  : 'border-[var(--ct-border)] hover:border-[var(--ct-border-strong)]'
              }`}
            >
              <div className="text-xs font-bold text-[var(--ct-text)] mb-1.5">{t('eastAsian')}</div>
              <div className="flex gap-3 ct-mono text-[11px]">
                <span className="text-[var(--ct-red)]">▲ {t('up')}</span>
                <span className="text-[var(--ct-green)]">▼ {t('down')}</span>
              </div>
            </button>
          </div>
        </section>

        {/* Section 5: Exchange Perks & Support Development (Compliant Affiliate Card) */}
        {affiliates.length > 0 && (
          <section className="rounded-xl border border-[var(--ct-border)] bg-[var(--ct-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ct-text-secondary)]">
                {t('affiliateTitle')}
              </h2>
              <span className="text-[10px] ct-mono uppercase px-1.5 py-0.5 rounded bg-[var(--ct-surface-2)] border border-[var(--ct-border)] text-[var(--ct-text-muted)]">
                Affiliate
              </span>
            </div>

            {/* CWS-compliant transparent disclosure */}
            <p className="text-[11.5px] leading-relaxed text-[var(--ct-text-secondary)] bg-[var(--ct-surface-2)]/70 border border-[var(--ct-border)] rounded-lg px-3 py-2">
              {t('affiliateDisclosure')}
            </p>

            <div
              data-ct-affiliate-grid="true"
              className={`grid grid-cols-1 gap-3 ${
                affiliates.length >= 3 ? 'md:grid-cols-3' : 'sm:grid-cols-2'
              }`}
            >
              {affiliates.map((item) => {
                const isCopied = copiedKey === `aff_${item.id}`;
                return (
                  <div
                    key={item.id}
                    className="rounded-lg border border-[var(--ct-border)] bg-[var(--ct-surface-2)]/40 p-3.5 flex flex-col justify-between gap-3 h-full"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[var(--ct-text)]">{item.name}</span>
                        <span className="text-[9.5px] ct-mono uppercase px-1.5 py-0.5 rounded bg-[var(--ct-surface)] border border-[var(--ct-border)] text-[var(--ct-text-muted)]">
                          {item.disclosureTag}
                        </span>
                      </div>
                      <p className="text-[11px] leading-snug text-[var(--ct-text-secondary)] mt-1.5">
                        {settings.language === 'zh' ? item.benefitZh : item.benefitEn}
                      </p>
                    </div>

                    <div className="space-y-2">
                      {item.referralCode && (
                        <div className="px-2.5 py-1.5 rounded-md bg-[var(--ct-surface)] border border-[var(--ct-border)] space-y-1">
                          <div className="text-[9.5px] uppercase tracking-wider text-[var(--ct-text-muted)]">
                            {t('inviteCode')}
                          </div>
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="ct-mono text-[11px] font-semibold text-[var(--ct-text)] select-all truncate">
                              {item.referralCode}
                            </span>
                            <button
                              type="button"
                              onClick={() => void copyText(item.referralCode, `aff_${item.id}`)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[var(--ct-surface-2)] hover:bg-[var(--ct-border)] text-[var(--ct-text)] shrink-0 cursor-pointer transition-colors"
                            >
                              {isCopied ? <Check size={10} weight="bold" /> : <Copy size={10} />}
                              <span>{isCopied ? t('copied') : t('copy')}</span>
                            </button>
                          </div>
                        </div>
                      )}

                      <a
                        href={item.referralUrl}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        className="w-full h-8 px-2.5 rounded-md bg-[var(--ct-accent)] text-[var(--ct-accent-fg)] hover:opacity-90 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-opacity"
                      >
                        <span>{t('openExchange')}</span>
                        <ArrowSquareOut size={12} weight="bold" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Section 6: Direct Donations & Open Source */}
        <section className="rounded-xl border border-[var(--ct-border)] bg-[var(--ct-surface)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ct-text-secondary)]">
                {t('buyCoffee')}
              </h2>
              <p className="text-[11px] text-[var(--ct-text-muted)] mt-0.5">{t('buyCoffeeDesc')}</p>
            </div>

            <div className="flex items-center gap-2">
              <PayQrButton
                label="OKX Pay"
                qrImg={okxQr}
                icon={
                  <img
                    src={logoOkx}
                    alt="OKX"
                    className="w-3.5 h-3.5 object-contain dark:invert"
                  />
                }
              />
              <PayQrButton
                label="Binance Pay"
                qrImg={binanceQr}
                icon={
                  <img
                    src={logoBinance}
                    alt="Binance"
                    className="w-3.5 h-3.5 object-contain"
                  />
                }
              />
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-[var(--ct-border)]">
            <CopyRow
              label="USDT (TRC20)"
              value="TWfvtQvcThPR5XwRQpawWi8KXrUpx4o5Ha"
              copied={copiedKey === 'USDT'}
              onCopy={() => void copyText('TWfvtQvcThPR5XwRQpawWi8KXrUpx4o5Ha', 'USDT')}
              t={t}
            />
            <CopyRow
              label="SOL"
              value="AhQWJnxBunp6bvwDgUFFF2xXUZQphowjmu3rcvMwZdwi"
              copied={copiedKey === 'SOL'}
              onCopy={() => void copyText('AhQWJnxBunp6bvwDgUFFF2xXUZQphowjmu3rcvMwZdwi', 'SOL')}
              t={t}
            />
            <CopyRow
              label="ETH"
              value="0x9aa47cdc031f7191abc9c31f8eeeec297e32f955"
              copied={copiedKey === 'ETH'}
              onCopy={() => void copyText('0x9aa47cdc031f7191abc9c31f8eeeec297e32f955', 'ETH')}
              t={t}
            />
          </div>

          <div className="pt-3 border-t border-[var(--ct-border)] flex justify-center">
            <a
              href="https://github.com/realYanming/CryptoTick_Extension"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-[var(--ct-text-secondary)] hover:text-[var(--ct-text)] transition-colors"
            >
              <GithubLogo size={15} weight="regular" />
              <span>Open Source on GitHub</span>
            </a>
          </div>
        </section>
      </div>
    </div>
  );
};

const Switch: React.FC<{ checked: boolean; onChange: (checked: boolean) => void }> = ({
  checked,
  onChange,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className={`w-10 h-5 rounded-full relative transition-colors shrink-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--ct-focus)] ${
      checked ? 'bg-[var(--ct-accent)]' : 'bg-[var(--ct-border-strong)]'
    }`}
  >
    <span
      className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full transition-transform ${
        checked
          ? 'translate-x-5 bg-[var(--ct-accent-fg)]'
          : 'translate-x-0 bg-[var(--ct-surface)]'
      }`}
    />
  </button>
);

const ToggleRow: React.FC<{
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ label, description, checked, onChange }) => (
  <div className="flex items-start justify-between gap-4">
    <div className="space-y-0.5">
      <div className="text-xs font-medium text-[var(--ct-text)]">{label}</div>
      {description && <p className="text-[11px] text-[var(--ct-text-muted)]">{description}</p>}
    </div>
    <Switch checked={checked} onChange={onChange} />
  </div>
);

const CopyRow: React.FC<{
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
  t: (key: string) => string;
}> = ({ label, value, copied, onCopy, t }) => (
  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--ct-surface-2)]/60 border border-[var(--ct-border)] text-xs">
    <span className="text-[var(--ct-text-secondary)] font-semibold w-24 shrink-0">{label}</span>
    <span className="text-[var(--ct-text-muted)] ct-mono truncate select-all flex-1">{value}</span>
    <button
      type="button"
      onClick={onCopy}
      className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[var(--ct-surface)] border border-[var(--ct-border)] hover:border-[var(--ct-border-strong)] text-[var(--ct-text)] shrink-0 cursor-pointer transition-colors"
    >
      {copied ? t('copied') : t('copy')}
    </button>
  </div>
);

const PayQrButton: React.FC<{
  label: string;
  qrImg: string;
  icon: React.ReactNode;
}> = ({ label, qrImg, icon }) => (
  <div className="relative group/pay">
    <button
      type="button"
      className="px-3 py-1.5 rounded-lg border border-[var(--ct-border)] hover:border-[var(--ct-border-strong)] bg-[var(--ct-surface-2)] text-xs font-semibold text-[var(--ct-text)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
    >
      {icon}
      <span>{label}</span>
    </button>
    <div className="absolute bottom-full right-0 mb-2 w-32 p-2 rounded-lg bg-[var(--ct-surface)] border border-[var(--ct-border-strong)] opacity-0 invisible group-hover/pay:opacity-100 group-hover/pay:visible transition-all z-30 pointer-events-none">
      <div className="aspect-square bg-white rounded overflow-hidden">
        <img src={qrImg} alt={`${label} QR`} className="w-full h-full object-contain" />
      </div>
    </div>
  </div>
);

export default Settings;

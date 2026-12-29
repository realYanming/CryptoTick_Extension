import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowSquareOut,
  Bell,
  BookmarkSimple,
  CaretDown,
  CheckCircle,
  Eye,
  EyeSlash,
  GearSix,
  PushPin,
  SidebarSimple,
  SpeakerHigh,
  SpeakerSlash,
} from '@phosphor-icons/react';
import { WebSocketManager } from '../background/wsManager';
import { getAffiliateForExchange } from '../config/affiliates';
import {
  fetchCrossExchangeSpread,
  fetchFundingRate,
  fetchSpotTicker,
  fetchWatchlistData,
} from '../services/marketApi';
import { MAX_ACTIVE_PRICE_ALERTS, TIMEFRAMES } from '../utils/constants';
import {
  formatSignedPct,
  formatTerminalPrice,
  getDirectionColors,
  resolveIsDark,
} from '../utils/format';
import { normalizeSettings, storage } from '../utils/storage';
import { createTranslator } from '../utils/translations';
import type {
  CrossExchangeSpread,
  CryptoTickSettings,
  ExchangeId,
  FundingRateData,
  PriceAlert,
  Timeframe,
  ViewMode,
  WatchlistItemData,
} from '../types/cryptotick';
import ChartComponent from './ChartComponent';
import CoinSearchModal from './CoinSearchModal';
import FuturesRadarBar from './FuturesRadarBar';
import QuickAlertPanel from './QuickAlertPanel';
import WatchlistStrip from './WatchlistStrip';

interface TerminalAppProps {
  mode: ViewMode;
}

const TerminalApp: React.FC<TerminalAppProps> = ({ mode }) => {
  const [settings, setSettings] = useState<CryptoTickSettings | null>(null);
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const [change24h, setChange24h] = useState<number | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  const [tickFlash, setTickFlash] = useState<{ dir: 'up' | 'down'; seq: number } | null>(null);
  const prevPriceRef = useRef<number | null>(null);
  const currentWindowIdRef = useRef<number | null>(null);

  const [funding, setFunding] = useState<FundingRateData | null>(null);
  const [spread, setSpread] = useState<CrossExchangeSpread | null>(null);
  const [watchlistData, setWatchlistData] = useState<WatchlistItemData[]>([]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [quickAlertOpen, setQuickAlertOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 1600);
  }, []);

  // Capture current windowId synchronously before user clicks Side Panel icon
  useEffect(() => {
    let active = true;
    void (async () => {
      if (typeof chrome !== 'undefined' && chrome.windows?.getCurrent) {
        try {
          const win = await chrome.windows.getCurrent();
          if (active && typeof win.id === 'number') {
            currentWindowIdRef.current = win.id;
          }
        } catch {
          // ignore outside extension
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Load settings & subscribe to storage updates
  useEffect(() => {
    let mounted = true;

    void (async () => {
      const initial = await storage.getSettings();
      if (!mounted) return;
      setSettings(initial);

      const stored = await storage.get<{ lastPrice?: number; lastPriceAsset?: string }>([
        'lastPrice',
        'lastPriceAsset',
      ]);
      if (
        mounted &&
        typeof stored.lastPrice === 'number' &&
        stored.lastPriceAsset?.toUpperCase() === initial.asset.toUpperCase()
      ) {
        setLivePrice(stored.lastPrice);
        prevPriceRef.current = stored.lastPrice;
      }
    })();

    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;

    const handleStorageChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string,
    ) => {
      if (area !== 'local') return;
      setSettings((prev) => {
        if (!prev) return prev;
        const patch: Record<string, unknown> = {};
        let hasSettingChange = false;
        for (const [key, change] of Object.entries(changes)) {
          if (key in prev) {
            patch[key] = change.newValue;
            hasSettingChange = true;
          }
        }
        return hasSettingChange ? normalizeSettings({ ...prev, ...patch }) : prev;
      });
    };

    chrome.storage.onChanged.addListener(handleStorageChanged);
    return () => {
      mounted = false;
      chrome.storage.onChanged.removeListener(handleStorageChanged);
    };
  }, []);

  // Apply light/dark theme to root html element (respecting system changes)
  useEffect(() => {
    if (!settings) return;
    const apply = () => {
      const dark = resolveIsDark(settings.theme);
      document.documentElement.classList.toggle('dark', dark);
    };
    apply();

    if (settings.theme === 'system' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [settings?.theme]);

  const updateSettings = useCallback(async (patch: Partial<CryptoTickSettings>) => {
    setSettings((prev) => (prev ? normalizeSettings({ ...prev, ...patch }) : prev));
    await storage.set(patch as Record<string, unknown>);
  }, []);

  const activeAsset = settings?.asset ?? 'BTC';
  const activeExchange = settings?.exchange ?? 'binance';
  const badgeAsset = settings?.badgeAsset ?? activeAsset;
  const watchlist = settings?.watchlist ?? [];
  const t = useMemo(() => createTranslator(settings?.language ?? 'en'), [settings?.language]);
  const dirColors = useMemo(
    () => getDirectionColors(settings?.colorTheme ?? 'green-up'),
    [settings?.colorTheme],
  );

  // Real-time WebSocket stream + 24h ticker seed for active asset
  useEffect(() => {
    if (!settings) return;
    let cancelled = false;
    prevPriceRef.current = null;
    setLivePrice(null);
    setChange24h(null);
    setWsConnected(false);

    void (async () => {
      const ticker = await fetchSpotTicker(activeExchange, activeAsset);
      if (cancelled || !ticker) return;
      setLivePrice(ticker.lastPrice);
      prevPriceRef.current = ticker.lastPrice;
      setChange24h(ticker.change24h);
    })();

    const ws = new WebSocketManager(activeExchange, activeAsset, (nextPrice) => {
      if (cancelled) return;
      setWsConnected(true);
      const prev = prevPriceRef.current;
      if (prev !== null && nextPrice !== prev) {
        setTickFlash((old) => ({
          dir: nextPrice > prev ? 'up' : 'down',
          seq: (old?.seq ?? 0) + 1,
        }));
      }
      prevPriceRef.current = nextPrice;
      setLivePrice(nextPrice);
    });
    ws.connect();

    const tickerPoll = setInterval(() => {
      void (async () => {
        const ticker = await fetchSpotTicker(activeExchange, activeAsset);
        if (!cancelled && ticker) {
          setChange24h(ticker.change24h);
        }
      })();
    }, 20000);

    return () => {
      cancelled = true;
      clearInterval(tickerPoll);
      ws.disconnect();
    };
  }, [activeExchange, activeAsset, Boolean(settings)]);

  // Fetch Funding Rate & Binance/OKX Spread for active asset
  useEffect(() => {
    if (!settings) return;
    let cancelled = false;

    const loadRadar = async () => {
      const [fundingRes, spreadRes] = await Promise.all([
        fetchFundingRate(activeExchange, activeAsset),
        fetchCrossExchangeSpread(activeAsset),
      ]);
      if (cancelled) return;
      setFunding(fundingRes);
      setSpread(spreadRes);
    };

    void loadRadar();
    const spreadTimer = setInterval(() => {
      void (async () => {
        const spreadRes = await fetchCrossExchangeSpread(activeAsset);
        if (!cancelled) setSpread(spreadRes);
      })();
    }, 20000);

    const fundingTimer = setInterval(() => {
      void (async () => {
        const fundingRes = await fetchFundingRate(activeExchange, activeAsset);
        if (!cancelled) setFunding(fundingRes);
      })();
    }, 60000);

    return () => {
      cancelled = true;
      clearInterval(spreadTimer);
      clearInterval(fundingTimer);
    };
  }, [activeExchange, activeAsset, Boolean(settings)]);

  // Fetch Watchlist prices + sparklines
  const watchlistKey = watchlist.join(',');
  useEffect(() => {
    if (!settings) return;
    let cancelled = false;

    const loadWatchlist = async () => {
      const list = await fetchWatchlistData(activeExchange, watchlist);
      if (!cancelled) setWatchlistData(list);
    };

    void loadWatchlist();
    const id = setInterval(() => {
      void loadWatchlist();
    }, 25000);

    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [activeExchange, watchlistKey, Boolean(settings)]);

  // Keyboard shortcuts: / search, 1-6 timeframe, M mute, H stealth
  useEffect(() => {
    if (!settings) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        const nextStealth = !settings.stealthMode;
        void updateSettings({ stealthMode: nextStealth });
        showToast(nextStealth ? t('stealthOnToast') : t('stealthOffToast'));
        return;
      }

      if (settings.stealthMode && settings.stealthStyle === 'neutral') return;
      if (searchOpen) return;

      if (e.key === '/') {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }

      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        const nextSound = !settings.alertsEnabled.sound;
        void updateSettings({
          alertsEnabled: { ...settings.alertsEnabled, sound: nextSound },
        });
        showToast(nextSound ? t('soundOn') : t('soundMuted'));
        return;
      }

      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= TIMEFRAMES.length) {
        e.preventDefault();
        const nextTf: Timeframe = TIMEFRAMES[num - 1];
        void updateSettings({ timeframe: nextTf });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [settings, searchOpen, updateSettings, showToast, t]);

  const handleOpenSidePanel = () => {
    if (
      typeof chrome !== 'undefined' &&
      chrome.sidePanel?.open &&
      currentWindowIdRef.current !== null
    ) {
      void chrome.sidePanel.open({ windowId: currentWindowIdRef.current });
      if (mode === 'popup') window.close();
    }
  };

  const handleOpenPinWindow = () => {
    if (typeof chrome !== 'undefined' && chrome.windows?.create) {
      void chrome.windows.create({
        url: 'popup.html?mode=pin',
        type: 'panel',
        width: 400,
        height: 600,
      });
      if (mode === 'popup') window.close();
    }
  };

  const handleOpenOptions = () => {
    if (typeof chrome !== 'undefined' && chrome.runtime?.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
      window.open(chrome.runtime.getURL('options.html'), '_blank', 'noopener,noreferrer');
    } else {
      window.open('options.html', '_blank', 'noopener,noreferrer');
    }
  };

  const handleSelectAsset = (symbol: string) => {
    const sym = symbol.toUpperCase();
    // Preserve badgeAsset explicitly so viewing another coin never alters the toolbar badge
    void updateSettings({ asset: sym, badgeAsset });
  };

  const handleToggleWatchlist = (symbol: string) => {
    if (!settings) return;
    const sym = symbol.toUpperCase();
    const exists = settings.watchlist.includes(sym);
    const next = exists
      ? settings.watchlist.filter((s) => s !== sym)
      : [...settings.watchlist, sym];
    const safeNext = next.length > 0 ? next : [sym];
    void updateSettings({ watchlist: safeNext });
  };

  const handleSetBadgeAsset = (symbol: string) => {
    const sym = symbol.toUpperCase();
    void updateSettings({ badgeAsset: sym });
    showToast(`${sym} → ${t('badgeLabel')}`);
  };

  const handleExchangeChange = (ex: ExchangeId) => {
    if (ex === activeExchange) return;
    void updateSettings({ exchange: ex });
  };

  const handleAddPriceAlert = (condition: 'above' | 'below', targetPrice: number) => {
    if (!settings) return;
    const activeCount = settings.priceAlerts.filter((a) => a.enabled && !a.triggered).length;
    if (activeCount >= MAX_ACTIVE_PRICE_ALERTS) {
      showToast(t('priceAlertLimitReached'));
      return;
    }
    const nextAlert: PriceAlert = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      asset: activeAsset,
      exchange: 'any',
      targetPrice,
      condition,
      enabled: true,
      triggered: false,
      createdAt: Date.now(),
    };
    void updateSettings({ priceAlerts: [nextAlert, ...settings.priceAlerts] });
  };

  const handleDeletePriceAlert = (id: string) => {
    if (!settings) return;
    void updateSettings({
      priceAlerts: settings.priceAlerts.filter((a) => a.id !== id),
    });
  };

  const handleRearmPriceAlert = (id: string) => {
    if (!settings) return;
    const activeCount = settings.priceAlerts.filter((a) => a.enabled && !a.triggered).length;
    if (activeCount >= MAX_ACTIVE_PRICE_ALERTS) {
      showToast(t('priceAlertLimitReached'));
      return;
    }
    void updateSettings({
      priceAlerts: settings.priceAlerts.map((a) =>
        a.id === id ? { ...a, enabled: true, triggered: false, triggeredAt: undefined } : a,
      ),
    });
  };

  if (!settings) {
    return (
      <div
        className={`${
          mode === 'popup' ? 'w-[384px] h-[540px]' : 'w-full min-h-[100dvh]'
        } bg-[var(--ct-canvas)] p-3 flex flex-col gap-3`}
      >
        <div className="h-8 rounded-lg bg-[var(--ct-surface)] border border-[var(--ct-border)] animate-pulse" />
        <div className="h-12 rounded-lg bg-[var(--ct-surface)] border border-[var(--ct-border)] animate-pulse" />
        <div className="flex-1 rounded-lg bg-[var(--ct-surface)] border border-[var(--ct-border)] animate-pulse" />
      </div>
    );
  }

  const isStealthNeutral = settings.stealthMode && settings.stealthStyle === 'neutral';
  const isStealthBlur = settings.stealthMode && settings.stealthStyle === 'blur';
  const affiliate = getAffiliateForExchange(activeExchange);
  const activeCoinAlertCount = settings.priceAlerts.filter(
    (a) => a.enabled && !a.triggered && a.asset.toUpperCase() === activeAsset.toUpperCase(),
  ).length;

  const containerSizeClass =
    mode === 'popup'
      ? 'w-[384px] min-h-[540px] max-h-[600px] overflow-y-auto ct-scroll'
      : 'w-full h-[100dvh] min-h-[480px] overflow-hidden';

  // Neutral Boss-Key view: hides all financial UI completely
  if (isStealthNeutral) {
    return (
      <div
        onClick={() => void updateSettings({ stealthMode: false })}
        className={`${containerSizeClass} bg-[var(--ct-canvas)] text-[var(--ct-text)] flex flex-col items-center justify-center p-6 select-none cursor-pointer`}
      >
        <div className="w-full max-w-[280px] rounded-xl border border-[var(--ct-border)] bg-[var(--ct-surface)] p-5 text-center space-y-3">
          <div className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[var(--ct-surface-2)] text-[var(--ct-text-secondary)]">
            <CheckCircle size={18} weight="regular" />
          </div>
          <div>
            <div className="text-xs font-semibold text-[var(--ct-text)]">{t('stealthTitle')}</div>
            <div className="text-[11px] text-[var(--ct-text-muted)] mt-1">{t('stealthSubtitle')}</div>
          </div>
          <div className="pt-2 border-t border-[var(--ct-border)] text-[10px] ct-mono text-[var(--ct-text-muted)]">
            {t('stealthResumeHint')}
          </div>
        </div>
      </div>
    );
  }

  const flashClass =
    tickFlash?.dir === 'up'
      ? dirColors.upFlashClass
      : tickFlash?.dir === 'down'
        ? dirColors.downFlashClass
        : '';

  return (
    <div
      className={`${containerSizeClass} bg-[var(--ct-canvas)] text-[var(--ct-text)] flex flex-col relative`}
    >
      {/* Top Bar: Compact Hardware Header */}
      <header className="px-2.5 pt-2 pb-2 border-b border-[var(--ct-border)] bg-[var(--ct-surface)] flex items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1 min-w-0">
          {/* Coin selector capsule */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            title={`${t('searchTitle')} (/)`}
            data-ct-asset-trigger="true"
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--ct-surface-2)] hover:bg-[var(--ct-border)]/70 border border-[var(--ct-border)] transition-colors cursor-pointer shrink-0"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                wsConnected ? 'bg-[var(--ct-green)]' : 'bg-[var(--ct-text-muted)]'
              }`}
              title={wsConnected ? t('live') : t('reconnecting')}
            />
            <span className="text-xs font-bold tracking-tight text-[var(--ct-text)] whitespace-nowrap">
              {activeAsset}
            </span>
            <span className="text-[9.5px] text-[var(--ct-text-muted)] ct-mono whitespace-nowrap">
              /USDT
            </span>
            <CaretDown size={9} weight="bold" className="text-[var(--ct-text-muted)] shrink-0" />
          </button>

          {/* Exchange Switcher Pill */}
          <div className="flex items-center p-0.5 rounded-md bg-[var(--ct-surface-2)] border border-[var(--ct-border)] shrink-0">
            {(['binance', 'okx'] as const).map((ex) => {
              const selected = activeExchange === ex;
              return (
                <button
                  key={ex}
                  type="button"
                  onClick={() => handleExchangeChange(ex)}
                  className={`px-1.5 py-0.5 text-[9.5px] font-semibold uppercase rounded transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[var(--ct-accent)] text-[var(--ct-accent-fg)]'
                      : 'text-[var(--ct-text-muted)] hover:text-[var(--ct-text)]'
                  }`}
                >
                  {ex === 'binance' ? 'BN' : 'OKX'}
                </button>
              );
            })}
          </div>
        </div>

        {/* Utility Icon Actions */}
        <div className="flex items-center gap-0.5 shrink-0">
          {mode === 'popup' && (
            <button
              type="button"
              onClick={handleOpenSidePanel}
              title={t('openSidePanel')}
              aria-label={t('openSidePanel')}
              className="p-1 rounded-md text-[var(--ct-text-secondary)] hover:text-[var(--ct-text)] hover:bg-[var(--ct-surface-2)] transition-colors cursor-pointer"
            >
              <SidebarSimple size={14} weight="regular" />
            </button>
          )}

          {mode !== 'pin' && (
            <button
              type="button"
              onClick={handleOpenPinWindow}
              title={t('pinWindow')}
              aria-label={t('pinWindow')}
              className="p-1 rounded-md text-[var(--ct-text-secondary)] hover:text-[var(--ct-text)] hover:bg-[var(--ct-surface-2)] transition-colors cursor-pointer"
            >
              <PushPin size={14} weight="regular" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setQuickAlertOpen((v) => !v)}
            title={t('quickAlert')}
            aria-label={t('quickAlert')}
            className={`relative p-1 rounded-md transition-colors cursor-pointer ${
              quickAlertOpen
                ? 'bg-[var(--ct-surface-2)] text-[var(--ct-text)]'
                : 'text-[var(--ct-text-secondary)] hover:text-[var(--ct-text)] hover:bg-[var(--ct-surface-2)]'
            }`}
          >
            <Bell size={14} weight={activeCoinAlertCount > 0 ? 'fill' : 'regular'} />
            {activeCoinAlertCount > 0 && (
              <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-[var(--ct-focus)]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !settings.alertsEnabled.sound;
              void updateSettings({
                alertsEnabled: { ...settings.alertsEnabled, sound: next },
              });
              showToast(next ? t('soundOn') : t('soundMuted'));
            }}
            title={t('toggleMute')}
            aria-label={t('toggleMute')}
            className={`p-1 rounded-md transition-colors cursor-pointer ${
              !settings.alertsEnabled.sound
                ? 'text-[var(--ct-red)] bg-[var(--ct-red-bg)]'
                : 'text-[var(--ct-text-secondary)] hover:text-[var(--ct-text)] hover:bg-[var(--ct-surface-2)]'
            }`}
          >
            {settings.alertsEnabled.sound ? (
              <SpeakerHigh size={14} weight="regular" />
            ) : (
              <SpeakerSlash size={14} weight="regular" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !settings.stealthMode;
              void updateSettings({ stealthMode: next });
              showToast(next ? t('stealthOnToast') : t('stealthOffToast'));
            }}
            title={t('toggleStealth')}
            aria-label={t('toggleStealth')}
            className={`p-1 rounded-md transition-colors cursor-pointer ${
              settings.stealthMode
                ? 'bg-[var(--ct-accent)] text-[var(--ct-accent-fg)]'
                : 'text-[var(--ct-text-secondary)] hover:text-[var(--ct-text)] hover:bg-[var(--ct-surface-2)]'
            }`}
          >
            {settings.stealthMode ? (
              <EyeSlash size={14} weight="regular" />
            ) : (
              <Eye size={14} weight="regular" />
            )}
          </button>

          <button
            type="button"
            onClick={handleOpenOptions}
            title={t('openSettings')}
            aria-label={t('openSettings')}
            className="p-1 rounded-md text-[var(--ct-text-secondary)] hover:text-[var(--ct-text)] hover:bg-[var(--ct-surface-2)] transition-colors cursor-pointer"
          >
            <GearSix size={14} weight="regular" />
          </button>
        </div>
      </header>

      {/* Main Terminal Body */}
      <main className="flex-1 flex flex-col gap-2.5 p-3 min-h-0">
        {/* Price Hero Row */}
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <div
              key={tickFlash?.seq ?? 0}
              className={`text-[28px] leading-none font-bold tracking-tight ct-mono px-1 -mx-1 py-0.5 rounded transition-all ${flashClass} ${
                isStealthBlur ? 'blur-[8px] select-none' : ''
              }`}
            >
              {formatTerminalPrice(livePrice)}
            </div>

            {change24h !== null && (
              <span
                className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ct-mono transition-all ${
                  change24h >= 0 ? dirColors.upBgClass : dirColors.downBgClass
                } ${isStealthBlur ? 'blur-[6px] select-none' : ''}`}
              >
                {formatSignedPct(change24h)}
              </span>
            )}
          </div>

          {/* Badge Assignment Indicator / Quick Pin */}
          <button
            type="button"
            onClick={() => handleSetBadgeAsset(activeAsset)}
            title={t('setAsBadge')}
            className={`shrink-0 flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium transition-colors cursor-pointer ${
              activeAsset.toUpperCase() === badgeAsset.toUpperCase()
                ? 'border-[var(--ct-border-strong)] bg-[var(--ct-surface-2)] text-[var(--ct-text)]'
                : 'border-[var(--ct-border)] text-[var(--ct-text-muted)] hover:text-[var(--ct-text)] hover:border-[var(--ct-border-strong)]'
            }`}
          >
            <BookmarkSimple
              size={11}
              weight={activeAsset.toUpperCase() === badgeAsset.toUpperCase() ? 'fill' : 'regular'}
            />
            <span className="ct-mono">
              {activeAsset.toUpperCase() === badgeAsset.toUpperCase()
                ? t('badgeLabel')
                : `${t('badgeLabel')}: ${badgeAsset}`}
            </span>
          </button>
        </div>

        {/* Collapsible Quick Alert Panel */}
        {quickAlertOpen && (
          <QuickAlertPanel
            asset={activeAsset}
            exchange={activeExchange}
            livePrice={livePrice}
            volatilityThreshold={settings.volatilityThreshold}
            timeWindow={settings.timeWindow}
            priceAlerts={settings.priceAlerts}
            onUpdateVolatility={(threshold) => void updateSettings({ volatilityThreshold: threshold })}
            onAddPriceAlert={handleAddPriceAlert}
            onDeletePriceAlert={handleDeletePriceAlert}
            onRearmPriceAlert={handleRearmPriceAlert}
            onClose={() => setQuickAlertOpen(false)}
            t={t}
          />
        )}

        {/* Candlestick Chart */}
        <ChartComponent
          exchange={activeExchange}
          asset={activeAsset}
          timeframe={settings.timeframe}
          onTimeframeChange={(tf) => void updateSettings({ timeframe: tf })}
          theme={settings.theme}
          colorTheme={settings.colorTheme}
          livePrice={livePrice}
          priceAlerts={settings.priceAlerts}
          stealthBlur={isStealthBlur}
          fluidHeight={mode !== 'popup'}
        />

        {/* Futures Sentiment & Cross-Exchange Spread Capsule */}
        <FuturesRadarBar
          expanded={settings.futuresRadarExpanded}
          onToggle={() =>
            void updateSettings({ futuresRadarExpanded: !settings.futuresRadarExpanded })
          }
          funding={funding}
          spread={spread}
          fundingAlertThreshold={settings.fundingAlertThreshold}
          colorTheme={settings.colorTheme}
          stealthBlur={isStealthBlur}
          t={t}
        />

        {/* Watchlist Strip with Mini Sparklines */}
        <WatchlistStrip
          items={
            watchlistData.length > 0
              ? watchlistData
              : watchlist.map((symbol) => ({
                  symbol,
                  price: null,
                  change24h: null,
                  sparkline: [],
                }))
          }
          activeAsset={activeAsset}
          badgeAsset={badgeAsset}
          colorTheme={settings.colorTheme}
          stealthBlur={isStealthBlur}
          onSelectAsset={handleSelectAsset}
          onSetBadgeAsset={handleSetBadgeAsset}
          onOpenSearch={() => setSearchOpen(true)}
          t={t}
        />
      </main>

      {/* Bottom Action Bar: Keyboard Shortcuts + Compliant Affiliate CTA */}
      <footer className="px-2.5 py-2 border-t border-[var(--ct-border)] bg-[var(--ct-surface)] flex items-center justify-between gap-1.5 shrink-0">
        <span
          data-ct-shortcuts="true"
          className="text-[9.5px] ct-mono tracking-tight text-[var(--ct-text-muted)] whitespace-nowrap"
        >
          {t('shortcutsHint')}
        </span>

        {affiliate && (
          <a
            href={affiliate.referralUrl}
            target="_blank"
            rel="noopener noreferrer sponsored"
            title={t('affiliateTooltip')}
            className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--ct-border)] hover:border-[var(--ct-border-strong)] bg-[var(--ct-surface-2)] hover:bg-[var(--ct-border)]/60 text-[10px] font-semibold text-[var(--ct-text)] transition-colors whitespace-nowrap"
          >
            <span>{affiliate.name}</span>
            <ArrowSquareOut size={10} weight="bold" />
            <span className="text-[8.5px] uppercase tracking-wider text-[var(--ct-text-muted)] font-normal">
              {t('affiliateShortTag')}
            </span>
          </a>
        )}
      </footer>

      {/* Transient Micro Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-11 left-1/2 -translate-x-1/2 z-40 px-2.5 py-1 rounded-md bg-[var(--ct-accent)] text-[var(--ct-accent-fg)] text-[11px] font-medium ct-mono pointer-events-none"
        >
          {toast}
        </div>
      )}

      {/* Quick Coin Search Modal (/) */}
      <CoinSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        exchange={activeExchange}
        activeAsset={activeAsset}
        badgeAsset={badgeAsset}
        watchlist={watchlist}
        colorTheme={settings.colorTheme}
        onSelectAsset={handleSelectAsset}
        onToggleWatchlist={handleToggleWatchlist}
        onSetBadgeAsset={handleSetBadgeAsset}
        t={t}
      />
    </div>
  );
};

export default TerminalApp;

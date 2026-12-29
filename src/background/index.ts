import { WebSocketManager } from './wsManager';
import { BadgeManager } from './badge';
import { AlertManager } from './alertManager';
import { storage } from '../utils/storage';
import { FUNDING_ALARM, POLLING_ALARM } from '../utils/constants';
import {
  fetchBatchSpotPrices,
  fetchFundingRate,
  fetchLatestSpotPrice,
} from '../services/marketApi';
import type { CryptoTickSettings, ExchangeId } from '../types/cryptotick';

let wsManager: WebSocketManager | null = null;
let connectionGeneration = 0;
const badgeManager = new BadgeManager();
const alertManager = new AlertManager();
let lastStorageUpdate = 0;

async function getCurrentSettings(): Promise<CryptoTickSettings> {
  return storage.getSettings();
}

async function ensureBadgeAssetPersisted(): Promise<CryptoTickSettings> {
  const raw = await storage.get<Partial<CryptoTickSettings>>(null);
  const normalized = await getCurrentSettings();
  // Decouple badgeAsset permanently from chart-viewing `asset` for V1-migrated storage
  if (!raw.badgeAsset) {
    await storage.set({ badgeAsset: normalized.badgeAsset });
  }
  return normalized;
}

async function setupConnection(settings?: CryptoTickSettings): Promise<void> {
  // Increment generation & tear down previous socket synchronously BEFORE any await
  // so concurrent setupConnection() calls can never leak an orphaned WebSocket.
  const gen = ++connectionGeneration;
  if (wsManager) {
    wsManager.disconnect();
    wsManager = null;
  }

  const activeSettings = settings ?? (await ensureBadgeAssetPersisted());
  if (gen !== connectionGeneration) return;

  const targetAsset = activeSettings.badgeAsset.toUpperCase();
  const targetExchange = activeSettings.exchange;

  await badgeManager.restoreStaticIcon();
  if (gen !== connectionGeneration) return;

  await alertManager.resetHistoryForAsset(targetAsset);
  if (gen !== connectionGeneration) return;

  if (activeSettings.stealthMode) {
    await badgeManager.applyStealth();
  }
  if (gen !== connectionGeneration) return;

  const nextWs = new WebSocketManager(targetExchange, targetAsset, (price, symbol) => {
    void handleBadgePriceUpdate({
      symbol,
      exchange: targetExchange,
      price,
      generation: gen,
    });
  });
  wsManager = nextWs;
  nextWs.connect();

  await chrome.alarms.create(POLLING_ALARM, { periodInMinutes: 1 });
  await chrome.alarms.create(FUNDING_ALARM, { periodInMinutes: 5 });
  if (gen !== connectionGeneration) return;

  // Seed initial badge price immediately via REST so badge isn't blank while WS connects
  const initialPrice = await fetchLatestSpotPrice(targetExchange, targetAsset);
  if (gen !== connectionGeneration) return;

  if (initialPrice !== null) {
    await handleBadgePriceUpdate({
      symbol: targetAsset,
      exchange: targetExchange,
      price: initialPrice,
      generation: gen,
      force: true,
    });
  }
}

async function handleBadgePriceUpdate(params: {
  symbol: string;
  exchange: ExchangeId;
  price: number;
  generation?: number;
  force?: boolean;
}): Promise<void> {
  const { symbol, exchange, price, generation, force = false } = params;

  // Drop stale callbacks from previous connection generations immediately
  if (generation !== undefined && generation !== connectionGeneration) return;

  const now = Date.now();
  if (!force && now - lastStorageUpdate < 1000) return;

  const settings = await getCurrentSettings();

  // Re-check generation & strict symbol/exchange match after async storage read
  if (generation !== undefined && generation !== connectionGeneration) return;
  const expectedAsset = settings.badgeAsset.toUpperCase();
  const incomingAsset = symbol.trim().toUpperCase();
  if (incomingAsset !== expectedAsset || exchange !== settings.exchange) return;

  lastStorageUpdate = now;

  await storage.set({
    lastPrice: price,
    lastPriceAsset: expectedAsset,
    lastPriceExchange: settings.exchange,
    lastPriceTime: now,
  });

  await badgeManager.update(incomingAsset, price, settings);
  await alertManager.addPrice(expectedAsset, price);
  await alertManager.checkVolatility(expectedAsset, price, settings);
  await alertManager.checkTargetPriceAlerts(expectedAsset, price, settings);
}

async function pollNonBadgePriceAlerts(settings: CryptoTickSettings): Promise<void> {
  const uniqueSymbols = Array.from(
    new Set(
      settings.priceAlerts
        .filter(
          (a) =>
            a.enabled &&
            !a.triggered &&
            a.asset.toUpperCase() !== settings.badgeAsset.toUpperCase(),
        )
        .map((a) => a.asset.toUpperCase()),
    ),
  );

  // Strict zero-request guard when no non-badge alerts are active
  if (uniqueSymbols.length === 0) return;

  // Single deduplicated batch request for all active non-badge alert symbols
  const pricesByAsset = await fetchBatchSpotPrices(settings.exchange, uniqueSymbols);
  if (Object.keys(pricesByAsset).length === 0) return;

  await alertManager.checkBatchTargetPriceAlerts(pricesByAsset, settings);
}

async function runFundingCheck(): Promise<void> {
  const settings = await getCurrentSettings();
  if (!settings.fundingAlertEnabled) return;
  const funding = await fetchFundingRate(settings.exchange, settings.badgeAsset);
  await alertManager.checkFundingRateAlert(funding, settings);
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  void (async () => {
    const settings = await getCurrentSettings();

    if (changes.badgeAsset || changes.exchange) {
      await setupConnection(settings);
      return;
    }

    if (changes.stealthMode) {
      if (settings.stealthMode) {
        await badgeManager.applyStealth();
      } else {
        const stored = await storage.get<{ lastPrice?: number; lastPriceAsset?: string }>([
          'lastPrice',
          'lastPriceAsset',
        ]);
        if (
          typeof stored.lastPrice === 'number' &&
          stored.lastPriceAsset?.toUpperCase() === settings.badgeAsset.toUpperCase()
        ) {
          await badgeManager.update(settings.badgeAsset, stored.lastPrice, settings, {
            preserveDirection: true,
          });
        }
      }
    }

    if (changes.colorTheme && !settings.stealthMode) {
      const stored = await storage.get<{ lastPrice?: number; lastPriceAsset?: string }>([
        'lastPrice',
        'lastPriceAsset',
      ]);
      if (
        typeof stored.lastPrice === 'number' &&
        stored.lastPriceAsset?.toUpperCase() === settings.badgeAsset.toUpperCase()
      ) {
        await badgeManager.update(settings.badgeAsset, stored.lastPrice, settings, {
          preserveDirection: true,
        });
      }
    }
  })();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  void (async () => {
    const settings = await getCurrentSettings();

    if (alarm.name === POLLING_ALARM) {
      if (!wsManager || !wsManager.isConnected) {
        const gen = connectionGeneration;
        const targetAsset = settings.badgeAsset.toUpperCase();
        const targetExchange = settings.exchange;
        const price = await fetchLatestSpotPrice(targetExchange, targetAsset);
        if (price !== null && gen === connectionGeneration) {
          await handleBadgePriceUpdate({
            symbol: targetAsset,
            exchange: targetExchange,
            price,
            generation: gen,
            force: true,
          });
        }
        // Attempt WS reconnect if service worker woke fresh
        if (!wsManager) {
          await setupConnection(settings);
        }
      }
      await pollNonBadgePriceAlerts(settings);
    } else if (alarm.name === FUNDING_ALARM) {
      await runFundingCheck();
    }
  })();
});

chrome.runtime.onInstalled.addListener(() => {
  void setupConnection();
});

chrome.runtime.onStartup.addListener(() => {
  void setupConnection();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'PING_BG') {
    sendResponse({ ok: true, connected: Boolean(wsManager?.isConnected) });
    return false;
  }

  if (message?.type === 'TEST_SOUND') {
    void (async () => {
      await alertManager.playAudio(message.sound === 'fall' ? 'fall' : 'rise');
      sendResponse({ ok: true });
    })();
    return true;
  }

  return false;
});

void setupConnection();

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
import type { CryptoTickSettings } from '../types/cryptotick';

let wsManager: WebSocketManager | null = null;
const badgeManager = new BadgeManager();
const alertManager = new AlertManager();
let lastStorageUpdate = 0;

async function getCurrentSettings(): Promise<CryptoTickSettings> {
  return storage.getSettings();
}

async function setupConnection(settings?: CryptoTickSettings): Promise<void> {
  const activeSettings = settings ?? (await getCurrentSettings());

  if (wsManager) {
    wsManager.disconnect();
    wsManager = null;
  }

  await alertManager.resetHistoryForAsset(activeSettings.badgeAsset);

  if (activeSettings.stealthMode) {
    await badgeManager.applyStealth();
  } else {
    await badgeManager.renderLoadingState(activeSettings);
  }

  wsManager = new WebSocketManager(activeSettings.exchange, activeSettings.badgeAsset, (price) => {
    void handleBadgePriceUpdate(price);
  });
  wsManager.connect();

  await chrome.alarms.create(POLLING_ALARM, { periodInMinutes: 1 });
  await chrome.alarms.create(FUNDING_ALARM, { periodInMinutes: 5 });

  // Seed initial badge price immediately via REST so badge isn't blank while WS connects
  const initialPrice = await fetchLatestSpotPrice(activeSettings.exchange, activeSettings.badgeAsset);
  if (initialPrice !== null) {
    await handleBadgePriceUpdate(initialPrice, true);
  }
}

async function handleBadgePriceUpdate(price: number, force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastStorageUpdate < 1000) return;
  lastStorageUpdate = now;

  const settings = await getCurrentSettings();

  await storage.set({
    lastPrice: price,
    lastPriceAsset: settings.badgeAsset,
    lastPriceExchange: settings.exchange,
    lastPriceTime: now,
  });

  await badgeManager.update(price, settings);
  await alertManager.addPrice(settings.badgeAsset, price);
  await alertManager.checkVolatility(settings.badgeAsset, price, settings);
  await alertManager.checkTargetPriceAlerts(settings.badgeAsset, price, settings);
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

    if (changes.stealthMode) {
      if (settings.stealthMode) {
        await badgeManager.applyStealth();
      } else {
        const stored = await storage.get<{ lastPrice?: number }>(['lastPrice']);
        if (typeof stored.lastPrice === 'number') {
          await badgeManager.update(stored.lastPrice, settings, {
            forceIconRestore: settings.toolbarDisplayMode === 'badge',
            preserveDirection: true,
          });
        } else {
          await badgeManager.renderLoadingState(settings);
        }
      }
    }

    if ((changes.colorTheme || changes.toolbarDisplayMode) && !settings.stealthMode) {
      const stored = await storage.get<{ lastPrice?: number }>(['lastPrice']);
      if (typeof stored.lastPrice === 'number') {
        await badgeManager.update(stored.lastPrice, settings, {
          forceIconRestore: settings.toolbarDisplayMode === 'badge',
          preserveDirection: true,
        });
      } else {
        await badgeManager.renderLoadingState(settings);
      }
    }

    if (changes.badgeAsset || changes.exchange) {
      await setupConnection(settings);
    }
  })();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  void (async () => {
    const settings = await getCurrentSettings();

    if (alarm.name === POLLING_ALARM) {
      if (!wsManager || !wsManager.isConnected) {
        const price = await fetchLatestSpotPrice(settings.exchange, settings.badgeAsset);
        if (price !== null) {
          await handleBadgePriceUpdate(price, true);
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

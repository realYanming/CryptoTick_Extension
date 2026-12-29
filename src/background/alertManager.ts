import { storage } from '../utils/storage';
import { formatTerminalPrice } from '../utils/format';
import type { CryptoTickSettings, FundingRateData, PriceAlert } from '../types/cryptotick';

interface HistoryPoint {
  t: number;
  p: number;
}

interface PersistedAlertState {
  priceHistory?: HistoryPoint[];
  priceHistoryAsset?: string;
  lastAlertTime?: number;
  alertActive?: boolean;
  lastFundingAlertTime?: Record<string, number>;
}

let creatingOffscreen: Promise<void> | null = null;

export class AlertManager {
  private history: HistoryPoint[] = [];
  private historyAsset = '';
  private lastAlertTime = 0;
  private alertActive = false;
  private lastFundingAlertTime: Record<string, number> = {};
  private lastPersistTime = 0;
  private loaded = false;

  async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    try {
      const stored = await storage.get<PersistedAlertState>([
        'priceHistory',
        'priceHistoryAsset',
        'lastAlertTime',
        'alertActive',
        'lastFundingAlertTime',
      ]);
      if (Array.isArray(stored.priceHistory)) this.history = stored.priceHistory;
      if (typeof stored.priceHistoryAsset === 'string') this.historyAsset = stored.priceHistoryAsset;
      if (typeof stored.lastAlertTime === 'number') this.lastAlertTime = stored.lastAlertTime;
      if (typeof stored.alertActive === 'boolean') this.alertActive = stored.alertActive;
      if (stored.lastFundingAlertTime && typeof stored.lastFundingAlertTime === 'object') {
        this.lastFundingAlertTime = stored.lastFundingAlertTime;
      }
    } catch (e) {
      console.error('[AlertManager] Failed to load state:', e);
    }
    this.loaded = true;
  }

  async resetHistoryForAsset(asset: string): Promise<void> {
    await this.ensureLoaded();
    const sym = asset.toUpperCase();
    if (this.historyAsset !== sym) {
      this.history = [];
      this.historyAsset = sym;
      this.alertActive = false;
      await storage.set({
        priceHistory: [],
        priceHistoryAsset: sym,
        alertActive: false,
      });
    }
  }

  async addPrice(asset: string, price: number): Promise<void> {
    await this.ensureLoaded();
    const sym = asset.toUpperCase();
    if (this.historyAsset !== sym) {
      await this.resetHistoryForAsset(sym);
    }

    const now = Date.now();
    this.history.push({ t: now, p: price });
    this.history = this.history.filter((h) => now - h.t < 60 * 60 * 1000);

    if (now - this.lastPersistTime > 10000) {
      this.lastPersistTime = now;
      await storage.set({
        priceHistory: this.history,
        priceHistoryAsset: this.historyAsset,
      });
    }
  }

  async checkVolatility(asset: string, currentPrice: number, settings: CryptoTickSettings): Promise<void> {
    await this.ensureLoaded();
    const now = Date.now();
    const timeWindowMs = Math.max(1, settings.timeWindow) * 60 * 1000;
    const targetTime = now - timeWindowMs;
    const olderPoint = this.history.find((h) => h.t >= targetTime);
    if (!olderPoint || olderPoint.p <= 0) return;

    const priceChange = ((currentPrice - olderPoint.p) / olderPoint.p) * 100;
    const absChange = Math.abs(priceChange);

    if (absChange >= settings.volatilityThreshold) {
      if (!this.alertActive || now - this.lastAlertTime > timeWindowMs) {
        const isUp = priceChange > 0;
        const fired = await this.dispatchAlert({
          title: `${asset} Volatility Alert`,
          message: `${asset} moved ${isUp ? 'UP' : 'DOWN'} ${absChange.toFixed(2)}% in ${settings.timeWindow}m (${formatTerminalPrice(currentPrice)})`,
          sound: isUp ? 'rise' : 'fall',
          settings,
          enforceCooldown: true,
        });
        if (fired) {
          this.alertActive = true;
          await storage.set({ alertActive: true });
        }
      }
    } else if (this.alertActive) {
      this.alertActive = false;
      await storage.set({ alertActive: false });
    }
  }

  async checkTargetPriceAlerts(
    asset: string,
    currentPrice: number,
    settings: CryptoTickSettings,
  ): Promise<void> {
    await this.checkBatchTargetPriceAlerts({ [asset.toUpperCase()]: currentPrice }, settings);
  }

  async checkBatchTargetPriceAlerts(
    pricesByAsset: Record<string, number>,
    settings: CryptoTickSettings,
  ): Promise<void> {
    await this.ensureLoaded();
    const alerts = settings.priceAlerts;
    if (!Array.isArray(alerts) || alerts.length === 0) return;
    if (Object.keys(pricesByAsset).length === 0) return;

    let mutated = false;
    const updatedAlerts: PriceAlert[] = [];
    const triggeredList: Array<{ alert: PriceAlert; currentPrice: number }> = [];

    for (const alert of alerts) {
      const sym = alert.asset.toUpperCase();
      const currentPrice = pricesByAsset[sym];
      const matchesExchange = alert.exchange === 'any' || alert.exchange === settings.exchange;

      if (
        alert.enabled &&
        !alert.triggered &&
        matchesExchange &&
        typeof currentPrice === 'number' &&
        Number.isFinite(currentPrice)
      ) {
        const crossed =
          (alert.condition === 'above' && currentPrice >= alert.targetPrice) ||
          (alert.condition === 'below' && currentPrice <= alert.targetPrice);

        if (crossed) {
          mutated = true;
          const nextAlert: PriceAlert = {
            ...alert,
            enabled: false,
            triggered: true,
            triggeredAt: Date.now(),
          };
          updatedAlerts.push(nextAlert);
          triggeredList.push({ alert: nextAlert, currentPrice });
          continue;
        }
      }
      updatedAlerts.push(alert);
    }

    if (!mutated) return;

    await storage.set({ priceAlerts: updatedAlerts });

    for (const { alert, currentPrice } of triggeredList) {
      const sym = alert.asset.toUpperCase();
      const isAbove = alert.condition === 'above';
      await this.dispatchAlert({
        title: `${sym} Target Price Reached`,
        message: `${sym} crossed ${isAbove ? 'above' : 'below'} ${formatTerminalPrice(alert.targetPrice)} (Now ${formatTerminalPrice(currentPrice)})`,
        sound: isAbove ? 'rise' : 'fall',
        settings,
        enforceCooldown: false,
      });
    }
  }

  async checkFundingRateAlert(funding: FundingRateData, settings: CryptoTickSettings): Promise<void> {
    await this.ensureLoaded();
    if (!settings.fundingAlertEnabled || !funding.available) return;

    const absPct = Math.abs(funding.fundingRatePct);
    const threshold = Math.max(0.005, settings.fundingAlertThreshold);
    if (absPct < threshold) return;

    const direction = funding.fundingRatePct >= 0 ? 'pos' : 'neg';
    const key = `${funding.asset}_${direction}`;
    const now = Date.now();
    const lastFired = this.lastFundingAlertTime[key] ?? 0;

    // 1-hour cooldown per asset + polarity
    if (now - lastFired < 60 * 60 * 1000) return;

    this.lastFundingAlertTime[key] = now;
    await storage.set({ lastFundingAlertTime: this.lastFundingAlertTime });

    const sign = funding.fundingRatePct >= 0 ? '+' : '';
    await this.dispatchAlert({
      title: `${funding.asset} Extreme Funding Rate`,
      message: `${funding.exchange.toUpperCase()} perp funding at ${sign}${funding.fundingRatePct.toFixed(4)}% (threshold ±${threshold.toFixed(3)}%)`,
      sound: funding.fundingRatePct >= 0 ? 'rise' : 'fall',
      settings,
      enforceCooldown: false,
    });
  }

  private async dispatchAlert(params: {
    title: string;
    message: string;
    sound: 'rise' | 'fall';
    settings: CryptoTickSettings;
    enforceCooldown: boolean;
  }): Promise<boolean> {
    const { title, message, sound, settings, enforceCooldown } = params;
    const now = Date.now();

    if (enforceCooldown && now - this.lastAlertTime < 60 * 1000) {
      return false;
    }

    if (enforceCooldown) {
      this.lastAlertTime = now;
      await storage.set({ lastAlertTime: now });
    }

    const allowNotification =
      settings.alertsEnabled.notification &&
      !(settings.stealthMode && settings.stealthSilenceNotifications);

    const allowSound = settings.alertsEnabled.sound && !settings.stealthMode;

    if (allowNotification) {
      try {
        await chrome.notifications.create({
          type: 'basic',
          iconUrl: chrome.runtime.getURL('icons/icon128.png'),
          title,
          message,
          priority: 2,
        });
      } catch (err) {
        console.error('[AlertManager] notification failed:', err);
      }
    }

    if (allowSound) {
      await this.playAudio(sound);
    }

    return true;
  }

  async playAudio(sound: 'rise' | 'fall'): Promise<void> {
    try {
      const hasOffscreen = await chrome.offscreen.hasDocument();
      if (!hasOffscreen) {
        if (!creatingOffscreen) {
          creatingOffscreen = chrome.offscreen
            .createDocument({
              url: 'offscreen.html',
              reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK],
              justification: 'Play alert audio cue on price or funding alert',
            })
            .finally(() => {
              creatingOffscreen = null;
            });
        }
        await creatingOffscreen;
      }
      await chrome.runtime.sendMessage({ type: 'PLAY_SOUND', sound });
    } catch (err) {
      console.error('[AlertManager] playAudio failed:', err);
    }
  }
}

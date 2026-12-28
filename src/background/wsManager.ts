import { EXCHANGE_URLS } from '../utils/constants';
import type { ExchangeId } from '../types/cryptotick';

export class WebSocketManager {
  exchange: ExchangeId;
  asset: string;
  onPriceUpdate: (price: number) => void;
  ws: WebSocket | null = null;
  reconnectAttempts = 0;
  isConnected = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private manuallyClosed = false;

  constructor(exchange: ExchangeId, asset: string, onPriceUpdate: (price: number) => void) {
    this.exchange = exchange;
    this.asset = asset.toUpperCase();
    this.onPriceUpdate = onPriceUpdate;
  }

  connect(): void {
    this.manuallyClosed = false;
    this.clearTimers();

    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }

    const url = EXCHANGE_URLS[this.exchange]?.ws;
    if (!url) return;

    try {
      this.ws = new WebSocket(url);
    } catch (err) {
      console.error(`[WS] Failed to create WebSocket (${this.exchange}):`, err);
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.isConnected = true;
      this.reconnectAttempts = 0;
      this.subscribe();

      // OKX expects periodic 'ping' frames to keep connection alive
      if (this.exchange === 'okx') {
        this.pingTimer = setInterval(() => {
          if (this.ws?.readyState === WebSocket.OPEN) {
            this.ws.send('ping');
          }
        }, 20000);
      }
    };

    this.ws.onmessage = (event) => {
      if (event.data === 'pong') return;
      try {
        const price = this.parseMessage(String(event.data));
        if (price !== null && Number.isFinite(price)) {
          this.onPriceUpdate(price);
        }
      } catch {
        // ignore malformed heartbeat/ack frames
      }
    };

    this.ws.onclose = () => {
      this.isConnected = false;
      this.clearTimers();
      if (!this.manuallyClosed) {
        this.scheduleReconnect();
      }
    };

    this.ws.onerror = () => {
      this.isConnected = false;
    };
  }

  private subscribe(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const symbol = this.getFormatSymbol();

    if (this.exchange === 'binance') {
      this.ws.send(
        JSON.stringify({
          method: 'SUBSCRIBE',
          params: [`${symbol.toLowerCase()}@trade`],
          id: 1,
        }),
      );
    } else if (this.exchange === 'okx') {
      this.ws.send(
        JSON.stringify({
          op: 'subscribe',
          args: [{ channel: 'tickers', instId: symbol }],
        }),
      );
    }
  }

  private getFormatSymbol(): string {
    if (this.exchange === 'binance') return `${this.asset}USDT`;
    if (this.exchange === 'okx') return `${this.asset}-USDT`;
    return this.asset;
  }

  private parseMessage(raw: string): number | null {
    const msg = JSON.parse(raw) as {
      e?: string;
      p?: string;
      data?: Array<{ last?: string }>;
    };

    if (this.exchange === 'binance' && msg.e === 'trade' && msg.p) {
      return parseFloat(msg.p);
    }
    if (this.exchange === 'okx' && msg.data?.[0]?.last) {
      return parseFloat(msg.data[0].last);
    }
    return null;
  }

  private scheduleReconnect(): void {
    this.clearTimers();
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);
    this.reconnectAttempts++;
    this.reconnectTimer = setTimeout(() => {
      if (!this.manuallyClosed) {
        this.connect();
      }
    }, delay);
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  disconnect(): void {
    this.manuallyClosed = true;
    this.isConnected = false;
    this.clearTimers();
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.close();
      this.ws = null;
    }
  }
}

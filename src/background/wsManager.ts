import { EXCHANGE_URLS } from '../utils/constants';
import type { ExchangeId } from '../types/cryptotick';

export class WebSocketManager {
  exchange: ExchangeId;
  asset: string;
  onPriceUpdate: (price: number, symbol: string) => void;
  ws: WebSocket | null = null;
  reconnectAttempts = 0;
  isConnected = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private manuallyClosed = false;
  private socketGeneration = 0;

  constructor(
    exchange: ExchangeId,
    asset: string,
    onPriceUpdate: (price: number, symbol: string) => void,
  ) {
    this.exchange = exchange;
    this.asset = asset.toUpperCase();
    this.onPriceUpdate = onPriceUpdate;
  }

  connect(): void {
    this.manuallyClosed = false;
    this.clearTimers();
    this.closeSocketOnly();

    const gen = ++this.socketGeneration;
    const url = EXCHANGE_URLS[this.exchange]?.ws;
    if (!url) return;

    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch (err) {
      console.error(`[WS] Failed to create WebSocket (${this.exchange}):`, err);
      this.scheduleReconnect(gen);
      return;
    }

    this.ws = socket;

    socket.onopen = () => {
      if (gen !== this.socketGeneration || this.manuallyClosed || this.ws !== socket) {
        try {
          socket.close();
        } catch {
          // ignore stale close error
        }
        return;
      }

      this.isConnected = true;
      this.reconnectAttempts = 0;
      this.subscribe(socket);

      // OKX expects periodic 'ping' frames to keep connection alive
      if (this.exchange === 'okx') {
        this.pingTimer = setInterval(() => {
          if (gen !== this.socketGeneration || this.manuallyClosed || this.ws !== socket) {
            this.clearTimers();
            return;
          }
          if (socket.readyState === WebSocket.OPEN) {
            socket.send('ping');
          }
        }, 20000);
      }
    };

    socket.onmessage = (event) => {
      if (gen !== this.socketGeneration || this.manuallyClosed || this.ws !== socket) return;
      if (event.data === 'pong') return;
      try {
        const price = this.parseMessage(String(event.data));
        if (price !== null && Number.isFinite(price)) {
          this.onPriceUpdate(price, this.asset);
        }
      } catch {
        // ignore malformed heartbeat/ack frames
      }
    };

    socket.onclose = () => {
      if (gen !== this.socketGeneration || this.ws !== socket) return;
      this.isConnected = false;
      this.clearTimers();
      if (!this.manuallyClosed) {
        this.scheduleReconnect(gen);
      }
    };

    socket.onerror = () => {
      if (gen !== this.socketGeneration || this.ws !== socket) return;
      this.isConnected = false;
    };
  }

  private subscribe(socket: WebSocket): void {
    if (socket.readyState !== WebSocket.OPEN) return;
    const symbol = this.getFormatSymbol();

    if (this.exchange === 'binance') {
      socket.send(
        JSON.stringify({
          method: 'SUBSCRIBE',
          params: [`${symbol.toLowerCase()}@trade`],
          id: 1,
        }),
      );
    } else if (this.exchange === 'okx') {
      socket.send(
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
      s?: string;
      p?: string;
      data?: Array<{ instId?: string; last?: string }>;
    };

    const expectedSymbol = this.getFormatSymbol().toUpperCase();

    if (this.exchange === 'binance' && msg.e === 'trade' && msg.p) {
      if (msg.s && msg.s.toUpperCase() !== expectedSymbol) return null;
      return parseFloat(msg.p);
    }
    if (this.exchange === 'okx' && msg.data?.[0]?.last) {
      const instId = msg.data[0].instId;
      if (instId && instId.toUpperCase() !== expectedSymbol) return null;
      return parseFloat(msg.data[0].last);
    }
    return null;
  }

  private scheduleReconnect(gen: number): void {
    this.clearTimers();
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);
    this.reconnectAttempts++;
    this.reconnectTimer = setTimeout(() => {
      if (!this.manuallyClosed && gen === this.socketGeneration) {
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

  private closeSocketOnly(): void {
    const socket = this.ws;
    if (!socket) return;
    this.ws = null;
    socket.onopen = null;
    socket.onclose = null;
    socket.onmessage = null;
    socket.onerror = null;

    // Best-effort OKX unsubscribe before closing to avoid residual frames
    if (this.exchange === 'okx' && socket.readyState === WebSocket.OPEN) {
      try {
        socket.send(
          JSON.stringify({
            op: 'unsubscribe',
            args: [{ channel: 'tickers', instId: this.getFormatSymbol() }],
          }),
        );
      } catch {
        // ignore close race
      }
    }

    try {
      socket.close();
    } catch {
      // ignore already closed
    }
  }

  disconnect(): void {
    this.manuallyClosed = true;
    this.isConnected = false;
    this.socketGeneration++;
    this.clearTimers();
    this.closeSocketOnly();
  }
}

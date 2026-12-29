# CryptoTick & Alert V2 — Precision Micro Crypto Terminal

**English** | [中文](./README_ZH.md)

![CryptoTick V2 Terminal Popup & Live Toolbar Badge](docs/screenshots/en/01-terminal-popup.png)

**Real-time crypto prices on your browser toolbar badge, Chrome Side Panel terminal, dual-track alerts, perpetual futures funding radar, and Boss Key stealth mode.**
Designed as a high-contrast, low-noise financial instrument for traders who monitor markets without switching tabs.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Chrome Web Store](https://img.shields.io/badge/Chrome-Web%20Store-blue)](https://chromewebstore.google.com/detail/cryptotick-alert/hbbecbhfmhhmhimaaamgljmhokaihkpo)

---

## What's New in V2

### Three-Form Terminal (Popup · Side Panel · Pin Window)
- **Toolbar Popup**: Fast 384px precision terminal with oversized tabular-nums price and 300ms tick flash feedback.
- **Chrome Side Panel**: Persistent dockable side panel (`chrome.sidePanel`) that stays open alongside any webpage and adapts smoothly to narrow or wide panel widths.
- **Pin Floating Window**: Detachable standalone panel window for dedicated screen placement.

### All-Symbol Search & Custom Watchlist
- Cached live spot USDT symbol lists from **Binance** and **OKX** with fast `/` quick search.
- Custom watchlist strip below the chart showing live price, 24h change, and 24-hour mini sparkline — click to switch chart instantly or pin any symbol to the browser toolbar Badge.

### Clean Candlestick Chart & Dual-Track Alerts
- Distraction-free Lightweight Charts candlestick canvas with single-line top-left OHLC crosshair readout and live candle ticking.
- **Short-Term Volatility Alerts**: Rolling-window % alerts (`±1%` / `±2%` / `±5%` quick presets) with distinct rise/fall audio cues.
- **Target Price Breakthrough Alerts**: Trigger once when price crosses above or below your target price, rendered directly as **dashed reference lines** on the chart.
- **Perpetual Funding Rate Extreme Alerts**: Optional alert when perpetual funding rate exceeds your absolute threshold.

### Futures Sentiment & Cross-Exchange Spread Radar
- Collapsible capsule bar displaying **Perpetual Funding Rate** + live next settlement countdown (gracefully hidden for spot-only assets).
- Live **Binance vs OKX Spot Spread** percentage and side-by-side prices.

### Boss Key / Stealth Mode (`H`)
- One click or press `H` to immediately clear the toolbar price badge, silence alert audio (and optionally desktop notifications), and mask the terminal into a minimal neutral status panel or blurred view. Press `H` again to resume instantly.

### Keyboard-First Shortcuts
- `/` — Open Quick Symbol Search
- `1`–`6` — Switch chart timeframe (`1m`, `5m`, `15m`, `1h`, `4h`, `1d`)
- `M` — Toggle alert audio mute
- `H` — Toggle Boss Key / Stealth Mode

---

## V2 Interface Gallery

| Chrome Side Panel & Futures Radar | Dual-Track Alerts & Instant Search |
| :---: | :---: |
| ![Side Panel & Futures Radar](docs/screenshots/en/02-sidepanel-radar.png) | ![Dual-Track Alerts & Coin Search](docs/screenshots/en/03-dual-alerts-search.png) |

![Boss Key Stealth Mode & Unified Settings](docs/screenshots/en/04-stealth-settings.png)

---

## Installation

### From Chrome Web Store
[Download from Chrome Web Store](https://chromewebstore.google.com/detail/cryptotick-alert/hbbecbhfmhhmhimaaamgljmhokaihkpo)

### Local / Developer Mode
1. Clone or download this repository.
2. Run `npm install && npm run build`.
3. Open Chrome and go to `chrome://extensions/`.
4. Enable **Developer mode** (top right).
5. Click **Load unpacked** and select the generated `dist/` folder.

---

## Affiliate Disclosure (Chrome Web Store Compliance)

CryptoTick & Alert is free and open-source. The extension includes optional **exchange affiliate referral links** for **Binance**, **OKX**, and **Bybit** (for example, the footer trade shortcut button and the Exchange Perks card in Settings).

- **User-Click Only**: Referral links open **only when you explicitly click** them. CryptoTick never injects cookies in the background, never intercepts or rewrites browser URLs, and never redirects your tabs.
- **No Extra Cost**: Registering through these links helps support ongoing free maintenance of this open-source extension at no additional cost to you.

---

## Privacy Policy

- **No Personal Data Collection**: No analytics, no tracking pixels, no user accounts.
- **Local Storage Only**: Settings, watchlist, alerts, and symbol cache remain locally in `chrome.storage.local`.
- **Direct Exchange API Connections**: Connects directly from your browser to public Binance and OKX endpoints with no intermediary server.

See the full [Privacy Policy](PRIVACY.md).

---

## License

Distributed under the MIT License. See `LICENSE` for details.

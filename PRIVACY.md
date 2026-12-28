# Privacy Policy for CryptoTick & Alert

**Last Updated: December 29, 2026**

This Privacy Policy describes how CryptoTick & Alert ("we", "us", or "our") handles information when you use the extension.

## 1. Information Collection and Use

**We do NOT collect, store, or transmit any personal data.**

* **No Analytics or Tracking**: We do not use Google Analytics, telemetry SDKs, or third-party trackers.
* **No User Accounts**: The extension operates without registration, sign-in, or personal credentials.
* **Local Storage Only**: User preferences (selected assets, watchlist, alert thresholds, target price alerts, stealth mode preferences, and cached public spot symbol lists) are stored locally in `chrome.storage.local` on your device and never leave your browser.

## 2. Permissions

We request only the minimum Chrome Extension Manifest V3 permissions required for core features:

* **`storage`**: Saves your local preferences, watchlist, price alerts, and cached public trading pair list.
* **`alarms`**: Runs lightweight periodic fallback checks when WebSocket connections pause, monitors non-active target price alerts, and checks optional perpetual funding rate alert thresholds.
* **`notifications`**: Displays desktop notifications when your configured volatility, target price, or funding rate alerts trigger.
* **`offscreen`**: Plays local synthesized audio alert cues ("Rise" / "Fall") in the background when enabled.
* **`sidePanel`**: Enables the optional persistent Chrome Side Panel terminal view alongside your browser tabs.
* **Host Permissions (`api.binance.com`, `fapi.binance.com`, `www.okx.com`)**: Strictly scoped to public market data endpoints of Binance and OKX. We never request `<all_urls>` or read any webpage content.

## 3. Direct Market Data Connections

The extension connects directly from your browser to public cryptocurrency exchange APIs:

* **Binance Spot & USD-M Futures**: `wss://stream.binance.com:9443`, `https://api.binance.com`, `https://fapi.binance.com`
* **OKX Spot & Perpetual Swap**: `wss://ws.okx.com:8443`, `https://www.okx.com`

No proxy or intermediary server is used.

## 4. Affiliate Links Disclosure

CryptoTick & Alert includes optional exchange affiliate referral links (such as the `Trade on Binance` / `Trade on OKX` button in the terminal footer and the Exchange Perks card in Settings) to help support ongoing free maintenance of this open-source extension at no extra cost to users.

* **Explicit User Action Only**: Affiliate links are opened strictly when you actively click them.
* **No Background Modification**: The extension never injects affiliate cookies, never intercepts network requests, and never modifies or redirects URLs on websites you visit.

## 5. Remote Code

This extension does **not** execute any remote code. All JavaScript and assets are bundled inside the installed extension package.

## 6. Contact Us

If you have any questions about this Privacy Policy, please contact us via GitHub:
[https://github.com/realYanming/CryptoTick_Extension](https://github.com/realYanming/CryptoTick_Extension)

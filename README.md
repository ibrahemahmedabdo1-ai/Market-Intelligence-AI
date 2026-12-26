# Market Intelligence AI

Next.js market dashboard plus Android WebView app. Live crypto prices are read from Binance and Bybit public market-data streams without exchange API keys. Binance uses its official market-data-only stream host. Public historical candles power the analysis engine.

## Run locally
```bash
npm install
npm run dev
```

## Data sources
- Binance Spot public market-data-only WebSocket and public historical candles.
- Bybit Spot public WebSocket and public historical candles.
- Thndr official MCP server (`https://mcp.thndr.app/mcp`) using OAuth. The user signs in on Thndr and approves read-only tools in the Thndr app. The app calls only `get_market_watch`; no trade/write tools are called. Thndr warns that market data may be delayed.
- Global gold is shown through a public TradingView XAU/USD chart. Local Egyptian gold and EGX data are shown only from an authorized Thndr/EGX source; do not treat a global XAU/USD chart as an Egyptian 24K retail quote.

## Persistence and analysis
- Apply `database/schema.sql` to the dedicated Neon project.
- Set `DATABASE_URL` and `THNDR_TOKEN_ENCRYPTION_KEY` in Vercel. Thndr OAuth tokens, PKCE verifier, client registration and discovery state are encrypted with AES-256-GCM before storage.
- Market quotes are upserted to Neon. Paper trades are isolated by secure browser session and close when the selected horizon expires and a fresh matching quote is available while the dashboard/market feed is active.
- Analysis combines technical indicators with a logistic-regression model trained on the earlier 70% of historical candles and evaluated on a chronological 30% holdout. It also stores forecasts for later forward scoring. Probabilities are not calibrated and historical results do not guarantee future returns.
- No real exchange orders are submitted.

## Android
GitHub Actions workflow `.github/workflows/android-apk.yml` builds a branded release APK and uploads it as an artifact. The APK wraps the production dashboard; it requires network access.

## Important limitations
- EGX/Thndr data is not guaranteed tick-by-tick live; Thndr documents that market data may be delayed. Verify the live quote in Thndr before any real-world decision.
- Background paper-trade settlement when nobody has the dashboard open still requires a scheduled worker; the current client poller settles due trades while the app/dashboard is active.
- Never represent the historical holdout score as a guaranteed prediction accuracy.

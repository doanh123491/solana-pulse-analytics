# Solana Pulse Analytics — Launchpad Survival Study, Narrative Capital Rotation & Daily Data Briefs

> **Track:** Analytics, Data & Media — Superteam × CoinGecko Long Tail Hackathon  
> **Track Lens:** *"The bar is insight. Show what the numbers mean, not just the numbers."*

**Solana Pulse Analytics** turns live CoinGecko / GeckoTerminal onchain Solana market data and Solana Mainnet RPC telemetry into original, shareable research:
1. **Live Launchpad Survival Funnel:** Samples newly created Solana pools (`/networks/solana/new_pools`) and measures what percentage sustain `$5k`, `$25k`, and `$100k` liquidity depth plus balanced organic buy/sell orderflow (`30%–75%` buys).
2. **Narrative Capital Rotation Tracker:** Tracks volume-weighted 24h momentum and capital share across curated Solana sector baskets (**DeFi & DEX Infra**, **AI & DePIN**, **Solana Memecoins**, **LST & Stablecoin / RWA**).
3. **1-Click Daily Research Brief & X Thread Generator:** Auto-synthesizes every live metric into a 4-post research thread and Markdown newsletter brief with zero invented numbers.
4. **Embeddable Writer Chart Widget:** Ready-to-copy `<iframe>` snippet for Substack, Ghost, Medium, and Notion writers.

---

## How CoinGecko API Is Used
- `GET /networks/solana/new_pools?include=dex&page=1` — fresh launchpad cohort survival study
- `GET /networks/solana/trending_pools?include=dex&page=1` — trending Solana liquidity leaders
- `GET /networks/solana/tokens/multi/{mints}?include=top_pools` — multi-sector narrative basket volume & price momentum
- Supports `COINGECKO_API_KEY` (`pro-api.coingecko.com/api/v3/onchain`) with TTL caching and a 429-resilient hybrid browser-assisted fallback.

## How Solana Is Used
- Live **Solana Mainnet JSON-RPC** (`getEpochInfo` + `getRecentPerformanceSamples`) computes real-time Mainnet TPS and Epoch progress alongside market flows.
- Exposes spec-compliant **Solana Actions / Blinks** metadata at `/actions.json` and `/api/actions/recap`.

---

## Live Screenshots

### 1. Launchpad Survival Funnel & Narrative Capital Rotation
![Launchpad Survival Funnel and Narrative Capital Rotation](docs/screenshots/01-insights-charts.png)

### 2. Live New-Pool Cohort Survival Table
![Live New-Pool Cohort Survival Table](docs/screenshots/02-survival-cohorts.png)

### 3. Auto-Synthesized X Thread, Embeddable Writer Widget & Markdown Brief
![Daily Research Recap Thread and Embeddable Widget](docs/screenshots/03-recap-embed.png)

---

## Quick Setup
Zero external npm dependencies (requires **Node.js >= 18**):
```bash
git clone https://github.com/doanh123491/solana-pulse-analytics.git
cd solana-pulse-analytics
cp .env.example .env
npm test
npm start
# Open http://localhost:3092
```

*Market data powered by [CoinGecko / GeckoTerminal Onchain API](https://www.coingecko.com/en/api).*

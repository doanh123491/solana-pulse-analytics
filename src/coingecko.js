'use strict';

const GECKO_BASE = 'https://api.geckoterminal.com/api/v2';
const CG_PRO_BASE = 'https://pro-api.coingecko.com/api/v3/onchain';
const SOLANA_RPC = (process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com').trim();
const { SECTOR_BASKETS } = require('./analyticsEngine');

const CACHE = new Map();

function getCached(key) {
  const hit = CACHE.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    CACHE.delete(key);
    return null;
  }
  return hit.data;
}

function setCached(key, data, ttlMs) {
  CACHE.set(key, { data, expiresAt: Date.now() + ttlMs });
}

function getApiConfig() {
  const key = (process.env.COINGECKO_API_KEY || '').trim();
  if (key && key.startsWith('CG-')) {
    return { base: CG_PRO_BASE, headers: { Accept: 'application/json', 'x-cg-pro-api-key': key } };
  }
  return { base: GECKO_BASE, headers: { Accept: 'application/json;version=20230302' } };
}

async function fetchGecko(path, cacheKey, ttlMs = 90_000) {
  const hit = getCached(cacheKey);
  if (hit) return { ok: true, data: hit, cached: true };

  const { base, headers } = getApiConfig();
  try {
    const r = await fetch(`${base}${path}`, { headers, signal: AbortSignal.timeout(12_000) });
    if (!r.ok) {
      return { ok: false, status: r.status, rateLimited: r.status === 429, fallbackClientUrl: `${GECKO_BASE}${path}` };
    }
    const json = await r.json();
    setCached(cacheKey, json, ttlMs);
    return { ok: true, data: json, cached: false };
  } catch (err) {
    return { ok: false, error: err.message, fallbackClientUrl: `${GECKO_BASE}${path}` };
  }
}

function formatDex(dexId) {
  const d = String(dexId || '').toLowerCase();
  if (d.includes('raydium-clmm')) return 'Raydium CLMM';
  if (d.includes('raydium')) return 'Raydium';
  if (d.includes('orca')) return 'Orca';
  if (d.includes('meteora')) return 'Meteora';
  if (d.includes('pump')) return 'PumpSwap';
  return dexId || 'Solana DEX';
}

function parsePools(payload) {
  const items = Array.isArray(payload?.data) ? payload.data : [];
  return items.map((it) => {
    const a = it?.attributes || {};
    const dexId = it?.relationships?.dex?.data?.id || '';
    const tx24 = a?.transactions?.h24 || {};
    return {
      poolAddress: a.address || String(it.id || '').replace(/^solana_/, ''),
      name: a.name || 'Solana Pool',
      dexLabel: formatDex(dexId),
      priceUsd: Number(a.base_token_price_usd) || 0,
      reserveUsd: Number(a.reserve_in_usd) || 0,
      volume24hUsd: Number(a?.volume_usd?.h24) || 0,
      priceChange24hPct: Number(a?.price_change_percentage?.h24) || 0,
      buys24h: Number(tx24.buys) || 0,
      sells24h: Number(tx24.sells) || 0,
      poolCreatedAt: a.pool_created_at || null
    };
  });
}

function parseMultiTokens(payload) {
  const includedPools = new Map();
  for (const inc of payload?.included || []) {
    if (inc?.id) includedPools.set(inc.id, inc.attributes || {});
  }
  const map = {};
  for (const it of payload?.data || []) {
    const a = it?.attributes || {};
    const mint = a.address || String(it.id || '').replace(/^solana_/, '');
    const topPoolId = it?.relationships?.top_pools?.data?.[0]?.id;
    const topPool = topPoolId ? includedPools.get(topPoolId) || {} : {};
    map[mint] = {
      symbol: a.symbol,
      priceUsd: Number(a.price_usd) || Number(topPool.base_token_price_usd) || 0,
      volume24hUsd: Number(a?.volume_usd?.h24) || Number(topPool?.volume_usd?.h24) || 0,
      reserveUsd: Number(a.total_reserve_in_usd) || Number(topPool.reserve_in_usd) || 0,
      priceChange24hPct: Number(topPool?.price_change_percentage?.h24) || 0
    };
  }
  return map;
}

function getAllSectorMintsPath() {
  const mints = SECTOR_BASKETS.flatMap((b) => b.tokens.map((t) => t.mint));
  return `/networks/solana/tokens/multi/${mints.join(',')}?include=top_pools`;
}

async function fetchSolanaMainnetTelemetry() {
  const hit = getCached('solana:rpc_telemetry');
  if (hit) return hit;

  const rpc = (method, params = []) =>
    fetch(SOLANA_RPC, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(7_000)
    }).then((r) => r.json());

  try {
    const [epochRes, perfRes] = await Promise.all([
      rpc('getEpochInfo'),
      rpc('getRecentPerformanceSamples', [3])
    ]);
    const ep = epochRes?.result || {};
    const samples = Array.isArray(perfRes?.result) ? perfRes.result : [];
    const avgTps =
      samples.length > 0
        ? samples.reduce((acc, s) => acc + (s.numTransactions || 0) / Math.max(1, s.samplePeriodSecs || 60), 0) /
          samples.length
        : null;

    const data = {
      verified: true,
      epoch: ep.epoch || null,
      slotIndex: ep.slotIndex || null,
      slotsInEpoch: ep.slotsInEpoch || null,
      epochProgressPct:
        ep.slotsInEpoch > 0 ? Number(((ep.slotIndex / ep.slotsInEpoch) * 100).toFixed(1)) : null,
      absoluteSlot: ep.absoluteSlot || null,
      tps: avgTps ? Math.round(avgTps) : null
    };
    setCached('solana:rpc_telemetry', data, 60_000);
    return data;
  } catch (err) {
    return { verified: false, error: err.message };
  }
}

async function fetchDashboardInputs() {
  const newPath = '/networks/solana/new_pools?include=dex&page=1';
  const trendPath = '/networks/solana/trending_pools?include=dex&page=1';
  const multiPath = getAllSectorMintsPath();

  const [newRes, trendRes, multiRes, rpc] = await Promise.all([
    fetchGecko(newPath, 'solana:new_pools', 90_000),
    fetchGecko(trendPath, 'solana:trending_pools', 90_000),
    fetchGecko(multiPath, 'solana:sector_multi', 120_000),
    fetchSolanaMainnetTelemetry()
  ]);

  const needsFallback = !newRes.ok || !trendRes.ok || !multiRes.ok;
  return {
    needsFallback,
    clientUrls: {
      newPools: !newRes.ok ? newRes.fallbackClientUrl : null,
      trendingPools: !trendRes.ok ? trendRes.fallbackClientUrl : null,
      sectorTokens: !multiRes.ok ? multiRes.fallbackClientUrl : null
    },
    newPools: newRes.ok ? parsePools(newRes.data) : [],
    trendingPools: trendRes.ok ? parsePools(trendRes.data) : [],
    tokenMetricsMap: multiRes.ok ? parseMultiTokens(multiRes.data) : {},
    rpc
  };
}

module.exports = {
  parsePools,
  parseMultiTokens,
  fetchDashboardInputs,
  fetchSolanaMainnetTelemetry
};

'use strict';

/**
 * Pure analytics engine for Solana Pulse Analytics (Track 3: Analytics, Data & Media).
 * Turns raw CoinGecko / GeckoTerminal Solana pool & sector data into original,
 * verifiable insights: Launchpad Survival Funnels, Narrative Capital Rotation,
 * and publication-ready Daily Market Recaps.
 */

const SECTOR_BASKETS = [
  {
    id: 'defi',
    name: 'DeFi & DEX Infra',
    color: '#00d9ff',
    tokens: [
      { symbol: 'JUP', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
      { symbol: 'RAY', mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R' },
      { symbol: 'ORCA', mint: 'orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE' }
    ]
  },
  {
    id: 'ai_depin',
    name: 'AI & DePIN',
    color: '#9945ff',
    tokens: [
      { symbol: 'RENDER', mint: 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof' },
      { symbol: 'PYTH', mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3' },
      { symbol: 'HNT', mint: 'hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux' }
    ]
  },
  {
    id: 'memes',
    name: 'Solana Memecoins',
    color: '#ff5c77',
    tokens: [
      { symbol: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
      { symbol: 'WIF', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' },
      { symbol: 'PNUT', mint: '2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump' }
    ]
  },
  {
    id: 'lst_rwa',
    name: 'LST & Stablecoin / RWA',
    color: '#14f195',
    tokens: [
      { symbol: 'JTO', mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL' },
      { symbol: 'MSOL', mint: 'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So' },
      { symbol: 'PYUSD', mint: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo' }
    ]
  }
];

function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

/**
 * Compute launchpad / new-pool survival funnel metrics from live Solana new_pools.
 */
function computeSurvivalStudy(newPools, nowMs = Date.now()) {
  const valid = (Array.isArray(newPools) ? newPools : []).filter((p) => p && p.poolAddress);
  const total = valid.length;
  if (total === 0) {
    return {
      sampleSize: 0,
      funnel: [],
      dexBreakdown: [],
      medianReserveUsd: 0,
      medianVolume24hUsd: 0,
      healthyOrderflowPct: 0,
      insightHeadline: 'Awaiting live Solana new_pools sample from CoinGecko / GeckoTerminal.'
    };
  }

  let over5k = 0;
  let over25k = 0;
  let over100k = 0;
  let activeVolOver10k = 0;
  let balancedFlow = 0;

  const reserves = [];
  const volumes = [];
  const dexMap = new Map();
  const cohorts = [];

  for (const p of valid) {
    const tvl = Number(p.reserveUsd) || 0;
    const vol = Number(p.volume24hUsd) || 0;
    const buys = Number(p.buys24h) || 0;
    const sells = Number(p.sells24h) || 0;
    const totalTx = buys + sells;
    const buyShare = totalTx > 0 ? buys / totalTx : 0.5;
    const isBalanced = totalTx >= 20 && buyShare >= 0.3 && buyShare <= 0.75;

    reserves.push(tvl);
    volumes.push(vol);
    if (tvl >= 5_000) over5k += 1;
    if (tvl >= 25_000) over25k += 1;
    if (tvl >= 100_000) over100k += 1;
    if (vol >= 10_000) activeVolOver10k += 1;
    if (isBalanced) balancedFlow += 1;

    const dex = p.dexLabel || 'Solana DEX';
    const dEntry = dexMap.get(dex) || { dex, count: 0, totalTvlUsd: 0, totalVolUsd: 0 };
    dEntry.count += 1;
    dEntry.totalTvlUsd += tvl;
    dEntry.totalVolUsd += vol;
    dexMap.set(dex, dEntry);

    const createdMs = p.poolCreatedAt ? Date.parse(p.poolCreatedAt) : NaN;
    const ageHours = Number.isFinite(createdMs) ? Math.max(0.1, (nowMs - createdMs) / 3_600_000) : null;

    cohorts.push({
      name: p.name,
      poolAddress: p.poolAddress,
      dexLabel: dex,
      reserveUsd: tvl,
      volume24hUsd: vol,
      priceChange24hPct: Number(p.priceChange24hPct) || 0,
      buys24h: buys,
      sells24h: sells,
      ageHours,
      survivalTier:
        tvl >= 100_000 && isBalanced
          ? 'Institutional'
          : tvl >= 25_000 && vol >= 10_000
            ? 'Surviving'
            : tvl >= 5_000
              ? 'Fragile'
              : 'Micro / At-Risk'
    });
  }

  const pct = (n) => Number(((n / total) * 100).toFixed(1));
  const funnel = [
    { stage: 'Launched (Sampled New Pools)', count: total, pct: 100 },
    { stage: 'Liquidity >= $5k TVL', count: over5k, pct: pct(over5k) },
    { stage: 'Active Volume >= $10k (24h)', count: activeVolOver10k, pct: pct(activeVolOver10k) },
    { stage: 'Sustained Depth >= $25k TVL', count: over25k, pct: pct(over25k) },
    { stage: 'Balanced Organic Flow (30-75% Buys)', count: balancedFlow, pct: pct(balancedFlow) },
    { stage: 'Deep Breakout >= $100k TVL', count: over100k, pct: pct(over100k) }
  ];

  const dexBreakdown = [...dexMap.values()].sort((a, b) => b.count - a.count);
  const medTvl = median(reserves);
  const medVol = median(volumes);
  const topDex = dexBreakdown[0];

  const insightHeadline = `Only ${pct(over25k)}% of ${total} newly launched Solana pools sustain >= $25k liquidity (median TVL $${Math.round(medTvl).toLocaleString('en-US')}), with ${topDex ? topDex.dex : 'DEXs'} capturing ${topDex ? pct(topDex.count) : 0}% of new launches.`;

  return {
    sampleSize: total,
    funnel,
    dexBreakdown,
    cohorts: cohorts.sort((a, b) => b.reserveUsd - a.reserveUsd),
    medianReserveUsd: medTvl,
    medianVolume24hUsd: medVol,
    healthyOrderflowPct: pct(balancedFlow),
    insightHeadline
  };
}

/**
 * Compute Narrative Capital Rotation across curated Solana sector baskets
 * from multi-token CoinGecko / GeckoTerminal price, volume, and reserve telemetry.
 */
function computeNarrativeRotation(tokenMetricsMap) {
  const sectors = [];
  let grandTotalVol = 0;

  for (const basket of SECTOR_BASKETS) {
    let sectorVol = 0;
    let sectorTvl = 0;
    let weightedChgNum = 0;
    const members = [];

    for (const t of basket.tokens) {
      const m = tokenMetricsMap[t.mint];
      if (!m) continue;
      const vol = Math.max(0, Number(m.volume24hUsd) || 0);
      const tvl = Math.max(0, Number(m.reserveUsd) || 0);
      const chg = Number(m.priceChange24hPct) || 0;
      sectorVol += vol;
      sectorTvl += tvl;
      weightedChgNum += chg * Math.max(vol, 1);
      members.push({
        symbol: t.symbol,
        mint: t.mint,
        priceUsd: Number(m.priceUsd) || 0,
        volume24hUsd: vol,
        reserveUsd: tvl,
        priceChange24hPct: chg
      });
    }

    const weightedChange24hPct = sectorVol > 0 ? weightedChgNum / sectorVol : 0;
    grandTotalVol += sectorVol;
    sectors.push({
      id: basket.id,
      name: basket.name,
      color: basket.color,
      volume24hUsd: sectorVol,
      reserveUsd: sectorTvl,
      turnoverRatio: sectorTvl > 0 ? sectorVol / sectorTvl : 0,
      weightedChange24hPct,
      members
    });
  }

  for (const s of sectors) {
    s.volumeSharePct = grandTotalVol > 0 ? (s.volume24hUsd / grandTotalVol) * 100 : 0;
  }

  sectors.sort((a, b) => b.weightedChange24hPct - a.weightedChange24hPct);
  const leader = sectors[0];
  const laggard = sectors[sectors.length - 1];
  const mostActive = [...sectors].sort((a, b) => b.volume24hUsd - a.volume24hUsd)[0];

  const rotationInsight =
    leader && laggard
      ? `${leader.name} leads Solana narrative momentum (${leader.weightedChange24hPct >= 0 ? '+' : ''}${leader.weightedChange24hPct.toFixed(2)}% vol-weighted 24h), while ${mostActive.name} commands ${mostActive.volumeSharePct.toFixed(1)}% of tracked sector volume.`
      : 'Awaiting sector market data.';

  return {
    totalTrackedVolume24hUsd: grandTotalVol,
    sectors,
    leader,
    laggard,
    mostActive,
    rotationInsight
  };
}

/**
 * Synthesize a shareable Daily Solana Market Recap (Markdown + 4-Post X Research Thread)
 */
function buildDailyRecap({ survival, rotation, trendingPools, solanaRpc }) {
  const dateStr = new Date().toISOString().slice(0, 10);
  const topTrending = (trendingPools || []).slice(0, 3);
  const tpsText = solanaRpc?.tps ? `${Math.round(solanaRpc.tps).toLocaleString('en-US')} TPS` : 'Live Mainnet';
  const epochText = solanaRpc?.epoch ? `Epoch ${solanaRpc.epoch} (${solanaRpc.epochProgressPct?.toFixed(1)}%)` : 'Solana Mainnet';

  const topListText = topTrending
    .map(
      (p, i) =>
        `${i + 1}. ${p.name} (${p.dexLabel}) — Vol $${Math.round(p.volume24hUsd).toLocaleString('en-US')} | TVL $${Math.round(p.reserveUsd).toLocaleString('en-US')} (${p.priceChange24hPct >= 0 ? '+' : ''}${Number(p.priceChange24hPct || 0).toFixed(1)}%)`
    )
    .join('\n');

  const thread = [
    `Solana Onchain Pulse (${dateStr}) — What the numbers actually mean today:\n\n• Network: ${tpsText} · ${epochText}\n• Launchpad Survival: ${survival.insightHeadline}\n\nData via CoinGecko / GeckoTerminal Onchain API (1/4)`,
    `Narrative Capital Rotation (24h Vol-Weighted):\n\n${rotation.sectors
      .map(
        (s) =>
          `• ${s.name}: ${s.weightedChange24hPct >= 0 ? '+' : ''}${s.weightedChange24hPct.toFixed(2)}% (${s.volumeSharePct.toFixed(1)}% vol share)`
      )
      .join('\n')}\n\n${rotation.rotationInsight} (2/4)`,
    `Top 3 Trending Solana Liquidity Pools by Activity:\n\n${topListText || 'Live pools updating...'}\n\nMedian new-pool liquidity today sits at $${Math.round(survival.medianReserveUsd).toLocaleString('en-US')} with ${survival.healthyOrderflowPct}% showing balanced buy/sell flow. (3/4)`,
    `Explore live survival funnels, sector rotation charts, and embeddable data cards on Solana Pulse Analytics.\n\nPowered by CoinGecko / GeckoTerminal Onchain API + Solana Mainnet RPC. (4/4)`
  ];

  const markdown = [
    `# Solana Onchain Data Brief — ${dateStr}`,
    '',
    `- **Solana Mainnet Telemetry:** ${tpsText} | ${epochText}`,
    `- **Launchpad Survival Finding:** ${survival.insightHeadline}`,
    `- **Narrative Rotation Finding:** ${rotation.rotationInsight}`,
    '',
    '## Top Trending Pools',
    topListText || '_No trending pools loaded yet._',
    '',
    '_Data powered by CoinGecko / GeckoTerminal Onchain API & Solana Mainnet RPC._'
  ].join('\n');

  return { dateStr, thread, markdown };
}

module.exports = {
  SECTOR_BASKETS,
  computeSurvivalStudy,
  computeNarrativeRotation,
  buildDailyRecap
};

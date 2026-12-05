'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  computeSurvivalStudy,
  computeNarrativeRotation,
  buildDailyRecap
} = require('../src/analyticsEngine');

test('Survival study computes accurate retention funnel, median TVL, and DEX breakdown', () => {
  const now = Date.now();
  const sample = [
    { poolAddress: 'P1', name: 'ALPHA / SOL', dexLabel: 'Raydium CLMM', reserveUsd: 250_000, volume24hUsd: 500_000, buys24h: 120, sells24h: 100, poolCreatedAt: new Date(now - 3_600_000).toISOString() },
    { poolAddress: 'P2', name: 'BETA / SOL', dexLabel: 'PumpSwap', reserveUsd: 40_000, volume24hUsd: 20_000, buys24h: 30, sells24h: 25, poolCreatedAt: new Date(now - 7_200_000).toISOString() },
    { poolAddress: 'P3', name: 'GAMMA / SOL', dexLabel: 'PumpSwap', reserveUsd: 8_000, volume24hUsd: 2_000, buys24h: 5, sells24h: 1, poolCreatedAt: new Date(now - 1_800_000).toISOString() },
    { poolAddress: 'P4', name: 'DUST / SOL', dexLabel: 'Orca', reserveUsd: 1_200, volume24hUsd: 300, buys24h: 2, sells24h: 8, poolCreatedAt: new Date(now - 900_000).toISOString() }
  ];

  const study = computeSurvivalStudy(sample, now);
  assert.equal(study.sampleSize, 4);
  assert.equal(study.funnel.find((f) => f.stage.includes('$5k')).count, 3);
  assert.equal(study.funnel.find((f) => f.stage.includes('$25k')).count, 2);
  assert.equal(study.funnel.find((f) => f.stage.includes('$100k')).count, 1);
  assert.equal(study.healthyOrderflowPct, 50);
  assert.equal(study.dexBreakdown[0].dex, 'PumpSwap');
  assert.equal(study.cohorts[0].survivalTier, 'Institutional');
});

test('Narrative rotation computes volume-weighted momentum and sector share summing to 100%', () => {
  const tokenMap = {
    JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: { priceUsd: 0.9, volume24hUsd: 40_000_000, reserveUsd: 10_000_000, priceChange24hPct: 8.5 },
    rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof: { priceUsd: 6.2, volume24hUsd: 30_000_000, reserveUsd: 8_000_000, priceChange24hPct: 14.2 },
    DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: { priceUsd: 0.00003, volume24hUsd: 20_000_000, reserveUsd: 12_000_000, priceChange24hPct: -4.1 },
    jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL: { priceUsd: 2.5, volume24hUsd: 10_000_000, reserveUsd: 9_000_000, priceChange24hPct: 3.0 }
  };

  const rot = computeNarrativeRotation(tokenMap);
  assert.equal(rot.leader.id, 'ai_depin');
  assert.equal(rot.laggard.id, 'memes');
  const shareSum = rot.sectors.reduce((acc, s) => acc + s.volumeSharePct, 0);
  assert.ok(Math.abs(shareSum - 100) < 1e-6);
});

test('Daily recap generator outputs 4-post thread and markdown brief', () => {
  const survival = computeSurvivalStudy([
    { poolAddress: 'P1', name: 'A / SOL', dexLabel: 'Orca', reserveUsd: 50_000, volume24hUsd: 80_000, buys24h: 40, sells24h: 35 }
  ]);
  const rotation = computeNarrativeRotation({
    JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: { priceUsd: 1, volume24hUsd: 10_000_000, reserveUsd: 5_000_000, priceChange24hPct: 5 }
  });
  const recap = buildDailyRecap({
    survival,
    rotation,
    trendingPools: [{ name: 'SOL / USDC', dexLabel: 'Orca', reserveUsd: 13_000_000, volume24hUsd: 40_000_000, priceChange24hPct: 2.3 }],
    solanaRpc: { tps: 3850, epoch: 742, epochProgressPct: 62.5 }
  });

  assert.equal(recap.thread.length, 4);
  assert.match(recap.markdown, /3,850 TPS/);
  assert.match(recap.markdown, /CoinGecko/);
});

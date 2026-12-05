'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const {
  computeSurvivalStudy,
  computeNarrativeRotation,
  buildDailyRecap
} = require('./analyticsEngine');
const {
  parsePools,
  parseMultiTokens,
  fetchDashboardInputs,
  fetchSolanaMainnetTelemetry
} = require('./coingecko');

const PORT = Number(process.env.PORT) || 3092;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 2_000_000) {
        reject(new Error('Body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw.trim() ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(reqPath, res) {
  const safe = reqPath === '/' ? '/index.html' : reqPath;
  const full = path.normalize(path.join(PUBLIC_DIR, safe));
  if (!full.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.readFile(full, (err, content) => {
    if (err) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(content);
  });
}

async function handleRequest(req, res) {
  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = u.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    return res.end();
  }

  if (p === '/api/health') {
    return sendJson(res, 200, { ok: true, service: 'solana-pulse-analytics', timestamp: new Date().toISOString() });
  }

  if (p === '/actions.json') {
    return sendJson(res, 200, {
      rules: [{ pathPattern: '/api/actions/*', apiPath: '/api/actions/*' }]
    });
  }

  if (p === '/api/actions/recap') {
    const rpc = await fetchSolanaMainnetTelemetry();
    return sendJson(res, 200, {
      type: 'action',
      title: 'Solana Pulse Analytics — Daily Onchain Survival & Narrative Brief',
      icon: 'https://raw.githubusercontent.com/solana-labs/token-list/main/assets/mainnet/So11111111111111111111111111111111111111112/logo.png',
      description: `Live Solana Mainnet (${rpc.tps || 'Active'} TPS · Epoch ${rpc.epoch || 'Live'}) launchpad liquidity survival funnel, AI/DePIN/DeFi/Meme capital rotation, and embeddable chart widgets powered by CoinGecko Onchain API.`,
      label: 'Open Live Research Dashboard'
    });
  }

  if (p === '/api/dashboard' && req.method === 'GET') {
    const inputs = await fetchDashboardInputs();
    if (inputs.needsFallback) {
      return sendJson(res, 200, {
        ok: true,
        fallbackClientFetch: true,
        clientUrls: inputs.clientUrls,
        partial: {
          newPools: inputs.newPools,
          trendingPools: inputs.trendingPools,
          tokenMetricsMap: inputs.tokenMetricsMap,
          rpc: inputs.rpc
        }
      });
    }

    const survival = computeSurvivalStudy(inputs.newPools);
    const rotation = computeNarrativeRotation(inputs.tokenMetricsMap);
    const recap = buildDailyRecap({
      survival,
      rotation,
      trendingPools: inputs.trendingPools,
      solanaRpc: inputs.rpc
    });

    return sendJson(res, 200, {
      ok: true,
      fallbackClientFetch: false,
      rpc: inputs.rpc,
      survival,
      rotation,
      trendingPools: inputs.trendingPools.slice(0, 6),
      recap
    });
  }

  if (p === '/api/dashboard/compute' && req.method === 'POST') {
    try {
      const body = await readJson(req);
      const newPools = body.newPoolsRaw ? parsePools(body.newPoolsRaw) : body.newPools || [];
      const trendingPools = body.trendingPoolsRaw ? parsePools(body.trendingPoolsRaw) : body.trendingPools || [];
      const tokenMetricsMap = body.sectorTokensRaw ? parseMultiTokens(body.sectorTokensRaw) : body.tokenMetricsMap || {};
      const rpc = body.rpc || (await fetchSolanaMainnetTelemetry());

      const survival = computeSurvivalStudy(newPools);
      const rotation = computeNarrativeRotation(tokenMetricsMap);
      const recap = buildDailyRecap({ survival, rotation, trendingPools, solanaRpc: rpc });

      return sendJson(res, 200, {
        ok: true,
        rpc,
        survival,
        rotation,
        trendingPools: trendingPools.slice(0, 6),
        recap
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  return serveStatic(p, res);
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error(err);
    sendJson(res, 500, { ok: false, error: 'Internal server error' });
  });
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Solana Pulse Analytics listening on http://localhost:${PORT}`);
  });
}

module.exports = { server, handleRequest };

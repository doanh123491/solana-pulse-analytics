(() => {
  'use strict';

  const els = {
    rpcBadge: document.getElementById('rpcBadge'),
    refreshBtn: document.getElementById('refreshBtn'),
    statusBanner: document.getElementById('statusBanner'),
    survivalHeadline: document.getElementById('survivalHeadline'),
    rotationHeadline: document.getElementById('rotationHeadline'),
    kpiTps: document.getElementById('kpiTps'),
    kpiEpoch: document.getElementById('kpiEpoch'),
    kpiMedTvl: document.getElementById('kpiMedTvl'),
    kpiHealthy: document.getElementById('kpiHealthy'),
    kpiSectorVol: document.getElementById('kpiSectorVol'),
    sampleBadge: document.getElementById('sampleBadge'),
    funnelChart: document.getElementById('funnelChart'),
    dexShareStrip: document.getElementById('dexShareStrip'),
    rotationChart: document.getElementById('rotationChart'),
    sectorCards: document.getElementById('sectorCards'),
    cohortTableBody: document.getElementById('cohortTableBody'),
    threadContainer: document.getElementById('threadContainer'),
    embedCodeBox: document.getElementById('embedCodeBox'),
    markdownBox: document.getElementById('markdownBox'),
    copyThreadBtn: document.getElementById('copyThreadBtn'),
    copyEmbedBtn: document.getElementById('copyEmbedBtn'),
    copyMdBtn: document.getElementById('copyMdBtn')
  };

  let latestData = null;

  function fmtUsd(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return '—';
    if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
    if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
    if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}k`;
    return `$${v.toFixed(0)}`;
  }

  async function clientFetch(url) {
    if (!url) return null;
    const r = await fetch(url, { headers: { Accept: 'application/json;version=20230302' } });
    if (!r.ok) return null;
    return r.json();
  }

  async function loadDashboard() {
    els.statusBanner.textContent = 'Querying CoinGecko Onchain API (Solana new_pools, trending_pools, multi-sector tokens) + Solana Mainnet RPC...';
    els.statusBanner.classList.remove('hidden');

    try {
      const r = await fetch('/api/dashboard');
      let data = await r.json();

      if (data.fallbackClientFetch && data.clientUrls) {
        const [newRaw, trendRaw, sectorRaw] = await Promise.all([
          clientFetch(data.clientUrls.newPools),
          clientFetch(data.clientUrls.trendingPools),
          clientFetch(data.clientUrls.sectorTokens)
        ]);
        const postRes = await fetch('/api/dashboard/compute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            newPoolsRaw: newRaw,
            trendingPoolsRaw: trendRaw,
            sectorTokensRaw: sectorRaw,
            newPools: data.partial?.newPools || [],
            trendingPools: data.partial?.trendingPools || [],
            tokenMetricsMap: data.partial?.tokenMetricsMap || {},
            rpc: data.partial?.rpc || null
          })
        });
        data = await postRes.json();
      }

      latestData = data;
      renderAll(data);
      els.statusBanner.classList.add('hidden');
    } catch (err) {
      els.statusBanner.textContent = `Data error: ${err.message}`;
    }
  }

  function renderAll(d) {
    const { rpc, survival, rotation, recap } = d;

    els.rpcBadge.textContent = rpc?.tps
      ? `Solana Mainnet · ${rpc.tps.toLocaleString('en-US')} TPS · Epoch ${rpc.epoch}`
      : 'Solana Mainnet RPC Connected';
    els.kpiTps.textContent = rpc?.tps ? `${rpc.tps.toLocaleString('en-US')}` : 'Live';
    els.kpiEpoch.textContent = rpc?.epoch ? `Ep ${rpc.epoch} (${rpc.epochProgressPct}%)` : '—';
    els.kpiMedTvl.textContent = fmtUsd(survival.medianReserveUsd);
    els.kpiHealthy.textContent = `${survival.healthyOrderflowPct}%`;
    els.kpiSectorVol.textContent = fmtUsd(rotation.totalTrackedVolume24hUsd);

    els.survivalHeadline.textContent = survival.insightHeadline;
    els.rotationHeadline.textContent = rotation.rotationInsight;
    els.sampleBadge.textContent = `Sample: ${survival.sampleSize} new pools`;

    renderFunnelSvg(survival.funnel || []);
    els.dexShareStrip.innerHTML = (survival.dexBreakdown || [])
      .slice(0, 5)
      .map((x) => `<span class="badge">${x.dex}: ${x.count} pools (${fmtUsd(x.totalTvlUsd)} TVL)</span>`)
      .join('');

    renderRotationSvg(rotation.sectors || []);
    els.sectorCards.innerHTML = (rotation.sectors || [])
      .map((s) => {
        const cls = s.weightedChange24hPct >= 0 ? 'mint' : 'coral';
        return `<div class="sector-card">
          <div style="display:flex;justify-content:space-between;font-weight:700">
            <span style="color:${s.color}">${s.name}</span>
            <span class="${cls}">${s.weightedChange24hPct >= 0 ? '+' : ''}${s.weightedChange24hPct.toFixed(2)}%</span>
          </div>
          <div class="muted" style="margin-top:3px">24h Vol: ${fmtUsd(s.volume24hUsd)} (${s.volumeSharePct.toFixed(1)}% share)</div>
        </div>`;
      })
      .join('');

    els.cohortTableBody.innerHTML = (survival.cohorts || [])
      .slice(0, 10)
      .map((c) => {
        const chgCls = c.priceChange24hPct >= 0 ? 'mint' : 'coral';
        const tierCls =
          c.survivalTier === 'Institutional'
            ? 'badge-mint'
            : c.survivalTier === 'Surviving'
              ? 'badge-violet'
              : c.survivalTier === 'Fragile'
                ? 'badge-amber'
                : 'badge-coral';
        return `<tr>
          <td><a href="https://www.geckoterminal.com/solana/pools/${c.poolAddress}" target="_blank" rel="noopener"><strong>${c.name}</strong></a></td>
          <td>${c.dexLabel}</td>
          <td>${fmtUsd(c.reserveUsd)}</td>
          <td>${fmtUsd(c.volume24hUsd)}</td>
          <td class="${chgCls}">${c.priceChange24hPct >= 0 ? '+' : ''}${c.priceChange24hPct.toFixed(1)}%</td>
          <td>${c.buys24h} / ${c.sells24h}</td>
          <td><span class="badge ${tierCls}">${c.survivalTier}</span></td>
        </tr>`;
      })
      .join('');

    els.threadContainer.innerHTML = (recap?.thread || [])
      .map((post) => `<div class="thread-post">${post.replace(/</g, '&lt;')}</div>`)
      .join('');

    const origin = window.location.origin;
    els.embedCodeBox.textContent = `<iframe src="${origin}/?embed=1" width="100%" height="520" style="border:1px solid #1e2f50;border-radius:14px;background:#070b14" title="Solana Pulse Analytics — Live Narrative Rotation"></iframe>`;
    els.markdownBox.textContent = recap?.markdown || '';
  }

  function renderFunnelSvg(funnel) {
    const W = 680;
    const H = 260;
    const padL = 225;
    const padR = 86;
    const rowH = 38;
    const maxW = W - padL - padR;

    const colors = ['#00d9ff', '#38bdf8', '#818cf8', '#9945ff', '#14f195', '#10b981'];
    els.funnelChart.innerHTML = funnel
      .map((f, i) => {
        const y = 16 + i * rowH;
        const barW = Math.max(6, (f.pct / 100) * maxW);
        return `
          <text x="${padL - 10}" y="${y + 18}" fill="#cbd8f0" font-size="11.5" text-anchor="end">${f.stage}</text>
          <rect x="${padL}" y="${y + 4}" width="${maxW}" height="22" rx="6" fill="#121d33"/>
          <rect x="${padL}" y="${y + 4}" width="${barW.toFixed(1)}" height="22" rx="6" fill="${colors[i % colors.length]}" opacity="0.9"/>
          <text x="${(padL + maxW + 8).toFixed(1)}" y="${y + 19}" fill="#ffffff" font-size="11.5" font-weight="700">${f.pct}% (${f.count})</text>
        `;
      })
      .join('');
  }

  function renderRotationSvg(sectors) {
    const W = 680;
    const H = 260;
    const padL = 190;
    const padR = 76;
    const maxAbs = Math.max(5, ...sectors.map((s) => Math.abs(s.weightedChange24hPct || 0)));
    const midX = padL + (W - padL - padR) / 2;
    const halfW = (W - padL - padR) / 2;
    const maxBarW = Math.max(24, halfW - 72);

    const rows = sectors
      .map((s, i) => {
        const y = 26 + i * 56;
        const val = s.weightedChange24hPct || 0;
        const w = Math.max(4, (Math.abs(val) / maxAbs) * maxBarW);
        const x = val >= 0 ? midX : midX - w;
        const fill = val >= 0 ? '#14f195' : '#ff5c77';
        return `
          <text x="${padL - 14}" y="${y + 20}" fill="#e6eefc" font-size="12.5" font-weight="700" text-anchor="end">${s.name}</text>
          <rect x="${x.toFixed(1)}" y="${y + 4}" width="${w.toFixed(1)}" height="26" rx="6" fill="${fill}" opacity="0.88"/>
          <text x="${(val >= 0 ? x + w + 8 : x - 8).toFixed(1)}" y="${y + 21}" fill="${fill}" font-size="12" font-weight="700" text-anchor="${val >= 0 ? 'start' : 'end'}">${val >= 0 ? '+' : ''}${val.toFixed(2)}%</text>
        `;
      })
      .join('');

    els.rotationChart.innerHTML = `
      <line x1="${midX.toFixed(1)}" y1="12" x2="${midX.toFixed(1)}" y2="${H - 20}" stroke="#334a74" stroke-dasharray="4,4"/>
      <text x="${midX.toFixed(1)}" y="${H - 5}" fill="#8ea3c6" font-size="11" text-anchor="middle">0% (24h Vol-Weighted Return)</text>
      ${rows}
    `;
  }

  function copyWithFeedback(btn, text) {
    navigator.clipboard?.writeText(text).then(() => {
      const orig = btn.textContent;
      btn.textContent = 'Copied ✓';
      setTimeout(() => (btn.textContent = orig), 1500);
    });
  }

  els.refreshBtn.addEventListener('click', loadDashboard);
  els.copyThreadBtn.addEventListener('click', () => {
    if (latestData?.recap?.thread) copyWithFeedback(els.copyThreadBtn, latestData.recap.thread.join('\n\n---\n\n'));
  });
  els.copyEmbedBtn.addEventListener('click', () => copyWithFeedback(els.copyEmbedBtn, els.embedCodeBox.textContent));
  els.copyMdBtn.addEventListener('click', () => copyWithFeedback(els.copyMdBtn, els.markdownBox.textContent));

  loadDashboard();
})();

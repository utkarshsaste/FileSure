/* Main UI Controller for FileSure · Company Story */
(function () {
  'use strict';

  const P = window.FileSurePipeline;
  const C = window.FileSureCharts;
  const S = window.FileSureSamples;
  const esc = P.escapeHtml;

  const state = {
    rawInput: S.SAMPLE_FILINGS,
    analysis: null,
    unitMode: 'auto', // 'auto' | 'lakhs' | 'crores'
    applyUnitCorrection: true,
    chartMode: 'revenue-profit', // 'revenue-profit' | 'margin'
    timelineFilter: 'all', // 'all' | 'issues' | 'governance'
    timelineSort: 'asc', // 'asc' | 'desc'
    timelineExpanded: new Set(),
    timelineShowAll: false,
    issueFilter: 'all', // 'all' | 'critical' | 'warning' | 'resolved' | 'info'
    ledgerSearch: '',
    ledgerCategory: 'all',
    ledgerStatus: 'all',
    ledgerSortKey: 'date',
    ledgerSortDir: 'asc',
    ledgerPage: 1,
    ledgerPageSize: 20
  };

  let toastTimer = null;
  function showToast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  function runAnalysis() {
    state.analysis = P.analyzeCompany(state.rawInput, {
      applyUnitCorrection: state.applyUnitCorrection
    });
    state.ledgerPage = 1;
    renderApp();
  }

  function updateHeader() {
    const a = state.analysis;
    const compEl = document.getElementById('header-company-name');
    const healthBtn = document.getElementById('btn-jump-issues');
    const countEl = document.getElementById('header-issues-count');
    const footerNote = document.getElementById('footer-source-note');

    document.querySelectorAll('[data-unit-mode]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.unitMode === state.unitMode);
    });

    if (!a || a.status !== 'ok') {
      compEl.textContent = a && a.company ? a.company : 'No company loaded';
      countEl.textContent = a && a.status === 'error' ? 'Invalid input' : 'No data';
      healthBtn.className = 'btn-health ' + (a && a.status === 'error' ? 'is-critical' : 'is-clean');
      footerNote.textContent = 'Ready to analyze any company filings JSON.';
      return;
    }

    compEl.textContent = a.company;
    const total = a.issueCounts.total;
    countEl.textContent = total === 0 ? 'Clean data' : `${total} finding${total === 1 ? '' : 's'}`;
    healthBtn.className = 'btn-health ' + (
      total === 0 ? 'is-clean' : (a.issueCounts.critical > 0 ? 'is-critical' : '')
    );
    footerNote.textContent = a.note
      ? `Dataset note: ${a.note}`
      : `Analyzed ${a.counts.raw} raw filings (${a.counts.unique} unique canonical records).`;
  }

  function renderEmptyOrError(a) {
    const isError = a.status === 'error';
    return `
      <div class="state-card">
        <div class="state-icon ${isError ? 'is-error' : 'is-empty'}">
          ${isError
            ? `<svg width="28" height="28" viewBox="0 0 24 24" fill="none"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`
            : `<svg width="28" height="28" viewBox="0 0 24 24" fill="none"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 2v6h6M9 15h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`
          }
        </div>
        <h1>${esc(a.errorTitle || (isError ? 'Invalid input' : 'Nothing to show yet'))}</h1>
        <p>${esc(a.errorDetail || 'Please upload a valid company filings JSON file.')}</p>
        ${isError ? `<div class="state-error-box">${esc(a.errorDetail)}</div>` : ''}
        <div class="state-actions">
          <button type="button" class="btn btn-primary" id="state-restore-sample">Load Tarangini sample</button>
          <button type="button" class="btn btn-secondary" id="state-open-modal">Edit / upload JSON</button>
        </div>
      </div>
    `;
  }

  function renderHero(a) {
    const k = a.kpis;
    const latest = k.latestAcc;
    const u = state.unitMode;

    const latestRevVal = latest ? P.formatINR(latest.revenueInr, u) : '—';
    let latestRevSub = 'No Accounts filing';
    if (latest) {
      if (latest.suspectedUnit && !a.applyUnitCorrection) {
        latestRevSub = `<span class="delta-warn">⚠ Flagged unit (${latest.rawUnit})</span>`;
      } else if (latest.yoyPct !== null) {
        const up = latest.yoyPct >= 0;
        latestRevSub = `<span class="${up ? 'delta-up' : 'delta-down'}">${up ? '▲' : '▼'} ${Math.abs(latest.yoyPct).toFixed(1)}% YoY</span> · FY ${esc(latest.fy)}`;
      } else {
        latestRevSub = `FY ${esc(latest.fy)}`;
      }
    }

    const latestProfVal = latest ? P.formatINR(latest.profitInr, u) : '—';
    const latestProfSub = latest
      ? `${latest.isLoss ? '<span class="delta-down">Net loss</span>' : '<span class="delta-up">Profitable</span>'} · ${latest.marginPct !== null ? latest.marginPct.toFixed(1) + '% margin' : ''}`
      : '—';

    const growthVal = k.revMultiple !== null
      ? (k.revMultiple >= 10 ? `${k.revMultiple.toFixed(0)}×` : `${k.revMultiple.toFixed(1)}×`)
      : '—';
    const growthSub = k.cagrPct !== null
      ? `${k.cagrPct.toFixed(1)}% CAGR over ${k.spanYears} yrs`
      : 'Needs 2+ years of Accounts';

    const activeDirs = a.directors.filter(d => d.status === 'active').length;

    const alertItems = [];
    if (a.hasUnitAnomalies) alertItems.push('a likely unit-label error (lakhs vs crores)');
    if (a.issueCounts.critical > (a.hasUnitAnomalies ? 1 : 0)) alertItems.push('a chronology conflict');
    if (a.issues.some(i => i.category === 'Missing filing')) alertItems.push('a missing financial year');
    if (a.counts.duplicates > 0) alertItems.push(`${a.counts.duplicates} duplicate removed`);
    if (a.counts.superseded > 0) alertItems.push(`${a.counts.superseded} revised filing`);

    return `
      <section class="hero-card" id="top">
        <div class="hero-eyebrow">
          ${a.note ? `<span class="meta-pill is-indigo">Demo dataset</span>` : ''}
          <span class="meta-pill is-blue">${esc(a.counts.fySpan)}</span>
          <span class="meta-pill">${a.counts.unique} unique filings${a.counts.duplicates ? ` (${a.counts.raw} raw)` : ''}</span>
          ${activeDirs ? `<span class="meta-pill is-emerald">${activeDirs} active director${activeDirs === 1 ? '' : 's'}</span>` : ''}
        </div>

        <h1 class="hero-title">${esc(a.company)}</h1>
        <p class="hero-summary">${a.summaryHtml}</p>

        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label"><span>Latest Revenue</span><span>${latest ? esc(latest.id) : ''}</span></div>
            <div class="kpi-value tabular">${latestRevVal}</div>
            <div class="kpi-sub">${latestRevSub}</div>
          </div>

          <div class="kpi-card ${latest && latest.isLoss ? 'is-danger' : ''}">
            <div class="kpi-label"><span>Latest Profit</span><span>${latest ? 'FY ' + esc(latest.fy) : ''}</span></div>
            <div class="kpi-value tabular">${latestProfVal}</div>
            <div class="kpi-sub">${latestProfSub}</div>
          </div>

          <div class="kpi-card">
            <div class="kpi-label"><span>Revenue Multiple</span><span>${k.firstAcc ? 'Since ' + esc(k.firstAcc.fy) : ''}</span></div>
            <div class="kpi-value tabular">${growthVal}</div>
            <div class="kpi-sub">${growthSub}</div>
          </div>

          <div class="kpi-card ${a.issueCounts.critical > 0 ? 'is-warning' : ''}">
            <div class="kpi-label"><span>Data Health</span><span>Audit</span></div>
            <div class="kpi-value tabular">${a.issueCounts.total} finding${a.issueCounts.total === 1 ? '' : 's'}</div>
            <div class="kpi-sub">
              ${a.issueCounts.critical ? `<span class="delta-down">${a.issueCounts.critical} critical</span>` : ''}
              ${a.issueCounts.warning ? ` · <span class="delta-warn">${a.issueCounts.warning} gap</span>` : ''}
              ${a.issueCounts.resolved ? ` · ${a.issueCounts.resolved} auto-fixed` : ''}
              ${!a.issueCounts.total ? '<span class="delta-up">No anomalies detected</span>' : ''}
            </div>
          </div>
        </div>

        ${a.issueCounts.total > 0 ? `
          <div class="alert-banner">
            <div class="alert-banner-text">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              <div>
                <strong>Data audit ran automatically:</strong>
                We found ${esc(alertItems.length ? alertItems.join(', ') : `${a.issueCounts.total} items to note`)}.
                Raw source filings are preserved untouched.
              </div>
            </div>
            <div class="alert-banner-actions">
              ${a.hasUnitAnomalies ? `
                <label class="switch-row" title="Toggle between likely-corrected crores and raw as-filed lakhs">
                  <span class="switch">
                    <input type="checkbox" id="toggle-unit-correction" ${a.applyUnitCorrection ? 'checked' : ''} />
                    <span class="switch-track"></span>
                  </span>
                  <span>Fix flagged unit${a.chartSeries.filter(c => c.suspectedUnit).length === 1 ? ' (FY ' + esc(a.chartSeries.find(c => c.suspectedUnit).fy) + ')*' : 's*'}</span>
                </label>
              ` : ''}
              <a href="#data-quality" class="link-btn">Inspect all findings →</a>
            </div>
          </div>
        ` : ''}
      </section>

      <div class="mobile-unit-bar">
        <span>Display units</span>
        <div class="segmented segmented-sm" role="group" aria-label="Display currency unit mobile">
          <button type="button" class="seg-btn ${state.unitMode === 'auto' ? 'is-active' : ''}" data-unit-mode="auto">Auto</button>
          <button type="button" class="seg-btn ${state.unitMode === 'lakhs' ? 'is-active' : ''}" data-unit-mode="lakhs">₹ L</button>
          <button type="button" class="seg-btn ${state.unitMode === 'crores' ? 'is-active' : ''}" data-unit-mode="crores">₹ Cr</button>
        </div>
      </div>
    `;
  }

  function renderChartsSection(a) {
    if (!a.chartSeries.length) return '';
    const k = a.kpis;
    const u = state.unitMode;

    return `
      <section class="section" id="financials">
        <div class="section-header">
          <div>
            <h2 class="section-title">How revenue &amp; profit changed</h2>
            <p class="section-desc">All figures normalized to one scale from mixed source units. Hover or tap any year for exact filing details.</p>
          </div>
          <div class="section-controls">
            <div class="segmented" role="tablist" aria-label="Chart view">
              <button type="button" class="seg-btn ${state.chartMode === 'revenue-profit' ? 'is-active' : ''}" data-chart-mode="revenue-profit" role="tab">Revenue &amp; Profit</button>
              <button type="button" class="seg-btn ${state.chartMode === 'margin' ? 'is-active' : ''}" data-chart-mode="margin" role="tab">Profit Margin %</button>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="chart-header">
            <div class="chart-legend">
              ${state.chartMode === 'revenue-profit' ? `
                <span class="legend-item"><span class="legend-swatch is-rev"></span>Revenue</span>
                <span class="legend-item"><span class="legend-swatch is-profit"></span>Net profit</span>
                <span class="legend-item"><span class="legend-swatch is-loss"></span>Net loss</span>
                ${a.hasUnitAnomalies ? `<span class="legend-item"><span class="legend-swatch is-flagged"></span>${a.applyUnitCorrection ? 'Est. unit fix*' : 'Flagged unit*'}</span>` : ''}
                ${a.chartSeries.some(s => s.missing) ? `<span class="legend-item"><span class="legend-swatch is-gap"></span>Missing filing</span>` : ''}
              ` : `
                <span class="legend-item"><span class="legend-swatch is-profit"></span>Profitable margin</span>
                <span class="legend-item"><span class="legend-swatch is-loss"></span>Negative margin</span>
                ${a.hasUnitAnomalies ? `<span class="legend-item"><span class="legend-swatch" style="background:#f59e0b;border-radius:999px;"></span>Unit-flagged year</span>` : ''}
              `}
            </div>
            ${a.hasUnitAnomalies ? `
              <button type="button" class="btn btn-secondary btn-sm" id="btn-chart-toggle-fix">
                ${a.applyUnitCorrection ? 'Show raw as-filed' : 'Apply unit correction*'}
              </button>
            ` : ''}
          </div>

          <div class="chart-stage" id="main-chart-container"></div>
          <p class="mobile-chart-hint">Swipe sideways if needed · Tap any bar to inspect the filing.</p>

          <div class="chart-footer-grid">
            <div class="insight-mini">
              <div class="insight-mini-label">Peak Profit Year</div>
              <div class="insight-mini-val tabular">${k.peakProfitYear ? `FY ${esc(k.peakProfitYear.fy)} · ${P.formatINR(k.peakProfitYear.profitInr, u)}` : '—'}</div>
              <div class="insight-mini-note">${k.peakProfitYear && k.peakProfitYear.marginPct !== null ? `${k.peakProfitYear.marginPct.toFixed(1)}% net margin on ${P.formatINR(k.peakProfitYear.revenueInr, u)} revenue` : 'No profit years recorded'}</div>
            </div>
            <div class="insight-mini">
              <div class="insight-mini-label">Loss-Making Years</div>
              <div class="insight-mini-val">${k.lossYears.length ? k.lossYears.map(l => 'FY ' + esc(l.fy)).join(', ') : 'None'}</div>
              <div class="insight-mini-note">${k.lossYears.length ? `Largest loss: ${P.formatINR(Math.min(...k.lossYears.map(l => l.profitInr)), u)}` : 'Profitable across all filed years'}</div>
            </div>
            <div class="insight-mini">
              <div class="insight-mini-label">Typical Profit Margin</div>
              <div class="insight-mini-val tabular">${k.medianMargin !== null ? `${k.medianMargin.toFixed(1)}%` : '—'}</div>
              <div class="insight-mini-note">${k.medianMargin !== null ? 'Median across profitable years' : 'Insufficient positive years'}</div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderSnapshotStrip(a) {
    const inc = a.incorporation;
    const totalRaised = a.shareAllotments.reduce((acc, s) => acc + s.raisedInr, 0);
    const shFirst = a.annualReturns[0];
    const shLatest = a.annualReturns[a.annualReturns.length - 1];

    return `
      <section class="section" id="overview">
        <div class="section-header">
          <div>
            <h2 class="section-title">People, capital &amp; borrowing</h2>
            <p class="section-desc">Key non-financial events extracted from incorporation, director, share, and loan filings.</p>
          </div>
        </div>

        <div class="snapshot-grid">
          <div class="snapshot-card">
            <div class="snapshot-head">
              <span class="snapshot-icon is-blue" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </span>
              <div>
                <h3>Leadership &amp; Board</h3>
                <span>${a.directors.filter(d => d.status === 'active').length} active · ${a.directors.filter(d => d.status === 'former').length} former</span>
              </div>
            </div>
            <ul class="snapshot-list">
              ${a.directors.length ? a.directors.slice(0, 6).map(d => `
                <li>
                  <div>
                    <span class="snap-main">${esc(d.name)}</span>
                    <span class="snap-sub">
                      ${d.isFounder ? 'Co-founder · ' : ''}Joined ${d.joined ? esc(P.formatDateDisplay(d.joined)) : '—'}${d.left ? ` · Left ${esc(P.formatDateDisplay(d.left))}` : ''}
                    </span>
                  </div>
                  <span class="status-pill ${d.status === 'active' ? 'is-resolved' : 'is-neutral'}">${d.status === 'active' ? 'Active' : 'Former'}</span>
                </li>
              `).join('') : `<li style="color:var(--ink-muted)">No director records found.</li>`}
            </ul>
          </div>

          <div class="snapshot-card">
            <div class="snapshot-head">
              <span class="snapshot-icon is-emerald" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </span>
              <div>
                <h3>Capital &amp; Ownership</h3>
                <span>${a.shareAllotments.length} equity allotment${a.shareAllotments.length === 1 ? '' : 's'}</span>
              </div>
            </div>
            <ul class="snapshot-list">
              ${inc && inc.raw.capital_inr ? `
                <li>
                  <div>
                    <span class="snap-main">Initial Capital</span>
                    <span class="snap-sub">${esc(inc.id)} · ${esc(P.formatDateDisplay(inc.date.iso))}</span>
                  </div>
                  <span class="tabular" style="font-weight:700">${P.formatINR(Number(inc.raw.capital_inr), state.unitMode)}</span>
                </li>
              ` : ''}
              ${a.shareAllotments.slice(0, 3).map(sa => `
                <li>
                  <div>
                    <span class="snap-main">Share Allotment (${sa.shares.toLocaleString('en-IN')} shares)</span>
                    <span class="snap-sub">${esc(sa.id)} · ${esc(P.formatDateDisplay(sa.date))}${sa.pricePerShare ? ` · ₹${Math.round(sa.pricePerShare)}/share` : ''}</span>
                  </div>
                  <span class="tabular" style="font-weight:700">${P.formatINR(sa.raisedInr, state.unitMode)}</span>
                </li>
              `).join('')}
              ${a.shareAllotments.length > 3 ? `
                <li><span class="snap-sub">+${a.shareAllotments.length - 3} more allotments totaling ${P.formatINR(totalRaised, state.unitMode)}</span></li>
              ` : ''}
              ${shLatest ? `
                <li>
                  <div>
                    <span class="snap-main">Shareholders</span>
                    <span class="snap-sub">${shFirst && shFirst !== shLatest ? `Grew from ${shFirst.shareholders} (${shFirst.fy}) to ${shLatest.shareholders} (${shLatest.fy})` : `Latest annual return (${shLatest.fy})`}</span>
                  </div>
                  <span class="status-pill is-info">${shLatest.shareholders}</span>
                </li>
              ` : ''}
              ${!inc && !a.shareAllotments.length && !shLatest ? `<li style="color:var(--ink-muted)">No capital or shareholder records found.</li>` : ''}
            </ul>
          </div>

          <div class="snapshot-card">
            <div class="snapshot-head">
              <span class="snapshot-icon is-amber" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </span>
              <div>
                <h3>Loans &amp; Charges</h3>
                <span>${a.loans.length} registered charge${a.loans.length === 1 ? '' : 's'}</span>
              </div>
            </div>
            <ul class="snapshot-list">
              ${a.loans.length ? a.loans.slice(0, 4).map(ln => `
                <li>
                  <div>
                    <span class="snap-main">${esc(ln.lender)} · ${P.formatINR(ln.amountInr, state.unitMode)}</span>
                    <span class="snap-sub">
                      Registered ${ln.registeredDate ? esc(P.formatDateDisplay(ln.registeredDate)) : '—'} (${esc(ln.registeredId)})
                      ${ln.repaidDate ? `<br/>Repaid recorded ${esc(P.formatDateDisplay(ln.repaidDate))} (${esc(ln.repaidId)})` : ''}
                    </span>
                  </div>
                  <span class="status-pill ${ln.chronologyConflict ? 'is-critical' : (ln.repaidDate ? 'is-resolved' : 'is-warning')}">
                    ${ln.chronologyConflict ? 'Date conflict' : (ln.repaidDate ? 'Repaid' : 'Active')}
                  </span>
                </li>
              `).join('') : `<li style="color:var(--ink-muted)">No registered loans on file.</li>`}
            </ul>
          </div>
        </div>
      </section>
    `;
  }

  function renderTimelineSection(a) {
    const counts = {
      all: a.timeline.length,
      issues: a.timeline.filter(t => t.hasDataIssue).length,
      governance: a.timeline.filter(t => t.hasBoardEvent || t.hasFundingEvent).length
    };

    let items = a.timeline.filter(t => {
      if (state.timelineFilter === 'issues') return t.hasDataIssue;
      if (state.timelineFilter === 'governance') return t.hasBoardEvent || t.hasFundingEvent;
      return true;
    });
    if (state.timelineSort === 'desc') items = items.slice().reverse();

    const maxVisible = state.timelineShowAll ? items.length : 12;
    const shown = items.slice(0, maxVisible);
    const hasMore = items.length > maxVisible;

    return `
      <section class="section" id="timeline">
        <div class="section-header">
          <div>
            <h2 class="section-title">The company’s story, year by year</h2>
            <p class="section-desc">Each Indian financial year (Apr–Mar) groups its accounts, board changes, funding, and audit flags.</p>
          </div>
          <div class="section-controls">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-timeline-sort">
              ${state.timelineSort === 'asc' ? 'Oldest → Newest' : 'Newest → Oldest'}
            </button>
          </div>
        </div>

        <div class="filter-bar" role="group" aria-label="Filter timeline">
          <button type="button" class="chip-btn ${state.timelineFilter === 'all' ? 'is-active' : ''}" data-tl-filter="all">All years <span class="chip-count">${counts.all}</span></button>
          <button type="button" class="chip-btn ${state.timelineFilter === 'issues' ? 'is-active' : ''}" data-tl-filter="issues">With data flags <span class="chip-count">${counts.issues}</span></button>
          <button type="button" class="chip-btn ${state.timelineFilter === 'governance' ? 'is-active' : ''}" data-tl-filter="governance">Board &amp; funding <span class="chip-count">${counts.governance}</span></button>
        </div>

        <div class="timeline">
          ${shown.length ? shown.map(t => {
            const isOpen = state.timelineExpanded.has(t.fy);
            const cls = [
              'year-card',
              t.tone === 'missing' ? 'is-missing' : '',
              t.tone === 'warning' ? 'is-warning' : '',
              t.tone === 'loss' ? 'is-loss' : '',
              isOpen ? 'is-open' : ''
            ].filter(Boolean).join(' ');

            return `
              <article class="${cls}" data-fy="${esc(t.fy)}">
                <div class="year-card-head">
                  <div class="year-head-left">
                    <div class="year-badge-row">
                      <span class="year-badge">FY ${esc(t.fy)}</span>
                      ${t.badges.map(b => `<span class="status-pill is-${b.tone}">${esc(b.text)}</span>`).join('')}
                    </div>
                    <h3 class="year-headline">${esc(t.headline)}</h3>
                    <p class="year-story">${esc(t.story)}</p>
                  </div>

                  ${t.metrics ? `
                    <div class="year-metrics">
                      <div class="metric-box">
                        <div class="metric-box-label">Revenue</div>
                        <div class="metric-box-val ${t.metrics.isUnitFlagged ? 'is-warn' : ''}">${P.formatINR(t.metrics.revenueInr, state.unitMode)}${t.metrics.isUnitFlagged ? '*' : ''}</div>
                      </div>
                      <div class="metric-box">
                        <div class="metric-box-label">${t.metrics.isLoss ? 'Net loss' : 'Profit'}</div>
                        <div class="metric-box-val ${t.metrics.isLoss ? 'is-loss' : 'is-profit'}">${P.formatINR(t.metrics.profitInr, state.unitMode)}</div>
                      </div>
                      <div class="metric-box">
                        <div class="metric-box-label">Margin</div>
                        <div class="metric-box-val">${t.metrics.marginPct !== null ? t.metrics.marginPct.toFixed(1) + '%' : '—'}</div>
                      </div>
                    </div>
                  ` : `
                    <div class="year-metrics">
                      <div class="metric-box" style="border-style:dashed;">
                        <div class="metric-box-label">Accounts</div>
                        <div class="metric-box-val" style="color:var(--ink-muted)">Missing</div>
                      </div>
                    </div>
                  `}
                </div>

                <div class="year-card-footer">
                  <button type="button" class="year-toggle-btn" data-toggle-fy="${esc(t.fy)}" aria-expanded="${isOpen}">
                    <span>${isOpen ? 'Hide' : 'View'} ${t.filings.length} filing${t.filings.length === 1 ? '' : 's'} for FY ${esc(t.fy)}</span>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                  </button>
                  <span style="font-size:12px;color:var(--ink-muted);">${t.filings.map(f => esc(f.id)).filter((v, i, arr) => arr.indexOf(v) === i).slice(0, 4).join(', ')}${t.filings.length > 4 ? '…' : ''}</span>
                </div>

                <div class="year-filings-drawer">
                  <div class="mini-filing-list">
                    ${t.filings.length ? t.filings.map(f => `
                      <div class="mini-filing-row ${f.status !== 'active' ? 'is-superseded' : ''}" data-open-filing="${esc(f.uid)}" role="button" tabindex="0">
                        <div>
                          <span class="mini-filing-id">${esc(f.id)}</span>
                          <strong style="margin-left:6px;">${esc(f.form)}</strong>
                          <span style="color:var(--ink-muted);margin-left:6px;">${f.date.valid ? esc(P.formatDateDisplay(f.date.iso)) : esc(String(f.date.raw || 'Invalid date'))}</span>
                          ${f.fyWasInferred ? `<span style="color:var(--ink-subtle);font-size:11.5px;margin-left:4px;">(FY from date)</span>` : ''}
                        </div>
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                          ${f.category === 'Accounts' && f.revenueInr !== null ? `<span class="tabular" style="font-family:var(--font-mono);font-size:12px;">${esc(P.formatRawAmount(f.raw.revenue, f.unitNormalized))} rev</span>` : ''}
                          ${f.status !== 'active' ? `<span class="status-pill is-neutral">${esc(f.status)}</span>` : ''}
                          ${f.flags.map(fl => `<span class="status-pill ${/conflict|error|invalid/i.test(fl) ? 'is-critical' : 'is-warning'}">${esc(fl)}</span>`).join('')}
                        </div>
                      </div>
                    `).join('') : `<p style="font-size:13px;color:var(--ink-muted);">No filings of any kind recorded in FY ${esc(t.fy)}.</p>`}
                  </div>
                </div>
              </article>
            `;
          }).join('') : `<div class="card" style="text-align:center;color:var(--ink-muted);">No years match this filter.</div>`}
        </div>

        ${hasMore || (state.timelineShowAll && items.length > 12) ? `
          <div style="text-align:center;margin-top:4px;">
            <button type="button" class="btn btn-secondary" id="btn-toggle-all-years">
              ${state.timelineShowAll ? 'Show fewer years' : `Show all ${items.length} financial years`}
            </button>
          </div>
        ` : ''}
      </section>
    `;
  }

  function renderDataQualitySection(a) {
    const ic = a.issueCounts;
    const filtered = a.issues.filter(i => state.issueFilter === 'all' || i.severity === state.issueFilter);

    const sevLabel = {
      critical: 'Needs review',
      warning: 'Missing / gap',
      resolved: 'Auto-handled',
      info: 'Note'
    };

    return `
      <section class="section" id="data-quality">
        <div class="section-header">
          <div>
            <h2 class="section-title">Data problems found &amp; how we handled them</h2>
            <p class="section-desc">Every raw anomaly is surfaced honestly with evidence from the source JSON and a transparent rule.</p>
          </div>
        </div>

        <div class="issues-summary-strip">
          <div class="dq-stat">
            <div class="dq-stat-num is-critical">${ic.critical}</div>
            <div class="dq-stat-label">Critical / needs review</div>
          </div>
          <div class="dq-stat">
            <div class="dq-stat-num is-warning">${ic.warning}</div>
            <div class="dq-stat-label">Missing data / gaps</div>
          </div>
          <div class="dq-stat">
            <div class="dq-stat-num is-resolved">${ic.resolved}</div>
            <div class="dq-stat-label">Auto-normalized / fixed</div>
          </div>
          <div class="dq-stat">
            <div class="dq-stat-num is-info">${ic.info}</div>
            <div class="dq-stat-label">Completeness &amp; timing notes</div>
          </div>
        </div>

        <div class="filter-bar" role="group" aria-label="Filter data issues">
          <button type="button" class="chip-btn ${state.issueFilter === 'all' ? 'is-active' : ''}" data-dq-filter="all">All <span class="chip-count">${ic.total}</span></button>
          <button type="button" class="chip-btn ${state.issueFilter === 'critical' ? 'is-active' : ''}" data-dq-filter="critical">Needs review <span class="chip-count">${ic.critical}</span></button>
          <button type="button" class="chip-btn ${state.issueFilter === 'warning' ? 'is-active' : ''}" data-dq-filter="warning">Gaps <span class="chip-count">${ic.warning}</span></button>
          <button type="button" class="chip-btn ${state.issueFilter === 'resolved' ? 'is-active' : ''}" data-dq-filter="resolved">Auto-handled <span class="chip-count">${ic.resolved}</span></button>
          <button type="button" class="chip-btn ${state.issueFilter === 'info' ? 'is-active' : ''}" data-dq-filter="info">Notes <span class="chip-count">${ic.info}</span></button>
        </div>

        ${filtered.length ? `
          <div class="issues-grid">
            ${filtered.map(issue => `
              <article class="issue-card is-${issue.severity}">
                <div class="issue-top">
                  <div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                      <span class="status-pill is-${issue.severity}">${sevLabel[issue.severity] || issue.severity}</span>
                      <span class="status-pill is-neutral">${esc(issue.category)}</span>
                    </div>
                    <h3 class="issue-title">${esc(issue.title)}</h3>
                  </div>
                </div>

                <p class="issue-desc">${esc(issue.description)}</p>

                ${issue.evidence ? `
                  <div class="issue-evidence">
                    <div class="issue-evidence-label">Source evidence</div>
                    <div style="overflow-x:auto;">
                      <table class="evidence-table">
                        <thead>
                          <tr>${issue.evidence.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr>
                        </thead>
                        <tbody>
                          ${issue.evidence.rows.map(row => `
                            <tr>${row.map(cell => `<td>${esc(cell)}</td>`).join('')}</tr>
                          `).join('')}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ` : ''}

                <div class="issue-action">
                  <strong>How we handled it:</strong> ${esc(issue.action)}
                </div>

                ${issue.hasUnitToggle || (issue.relatedIds && issue.relatedIds.length) ? `
                  <div class="issue-card-footer">
                    <span style="font-family:var(--font-mono);font-size:11.5px;color:var(--ink-muted);">
                      ${issue.relatedIds && issue.relatedIds.length ? 'Refs: ' + issue.relatedIds.slice(0, 4).map(esc).join(', ') : ''}
                    </span>
                    ${issue.hasUnitToggle ? `
                      <button type="button" class="btn btn-secondary btn-sm" data-toggle-fix-inline>
                        ${a.applyUnitCorrection ? 'View raw as-filed' : 'Apply unit fix*'}
                      </button>
                    ` : ''}
                  </div>
                ` : ''}
              </article>
            `).join('')}
          </div>
        ` : `
          <div class="card" style="text-align:center;color:var(--ink-muted);">
            ${a.issueCounts.total === 0 ? 'No data quality issues detected in this dataset.' : 'No findings match the selected filter.'}
          </div>
        `}
      </section>
    `;
  }

  function getFilteredLedger(a) {
    const q = state.ledgerSearch.trim().toLowerCase();
    let rows = a.records.filter(r => {
      if (state.ledgerCategory !== 'all' && r.category !== state.ledgerCategory) return false;
      if (state.ledgerStatus === 'active' && r.status !== 'active') return false;
      if (state.ledgerStatus === 'flagged' && !r.flags.length && r.status === 'active') return false;
      if (state.ledgerStatus === 'excluded' && r.status === 'active') return false;
      if (q) {
        const hay = [
          r.id, r.form, r.fy, r.date.raw, r.date.iso,
          r.raw.lender, r.raw.name, r.note, r.flags.join(' ')
        ].filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const dir = state.ledgerSortDir === 'asc' ? 1 : -1;
    rows.sort((x, y) => {
      let aVal, bVal;
      switch (state.ledgerSortKey) {
        case 'id': aVal = x.numericId ?? 0; bVal = y.numericId ?? 0; break;
        case 'form': aVal = x.form; bVal = y.form; break;
        case 'fy': aVal = x.fy || ''; bVal = y.fy || ''; break;
        case 'revenue': aVal = x.revenueInrEffective ?? -1; bVal = y.revenueInrEffective ?? -1; break;
        case 'date':
        default: aVal = x.date.timestamp ?? 0; bVal = y.date.timestamp ?? 0; break;
      }
      if (aVal < bVal) return -1 * dir;
      if (aVal > bVal) return 1 * dir;
      return x.rawIndex - y.rawIndex;
    });

    return rows;
  }

  function renderLedgerSummary(r) {
    if (r.category === 'Accounts' && r.revenueInr !== null) {
      return `Rev ${P.formatINR(r.revenueInrEffective, state.unitMode)} · Profit ${P.formatINR(r.profitInrEffective, state.unitMode)}`;
    }
    if (r.raw.directors) return `Directors: ${r.raw.directors.join(', ')} · Cap ${P.formatINR(Number(r.raw.capital_inr), state.unitMode)}`;
    if (r.raw.name) return `${r.raw.name}`;
    if (r.raw.lender) return `${r.raw.lender} · ${P.formatINR(Number(r.raw.amount_inr), state.unitMode)}`;
    if (r.raw.shares) return `${Number(r.raw.shares).toLocaleString('en-IN')} shares · ${P.formatINR(Number(r.raw.raised_inr), state.unitMode)}`;
    if (r.raw.shareholders !== undefined) return `${r.raw.shareholders} shareholders`;
    return r.note || '—';
  }

  function renderLedgerSection(a) {
    const filtered = getFilteredLedger(a);
    const totalPages = Math.max(1, Math.ceil(filtered.length / state.ledgerPageSize));
    if (state.ledgerPage > totalPages) state.ledgerPage = totalPages;
    const startIdx = (state.ledgerPage - 1) * state.ledgerPageSize;
    const pageRows = filtered.slice(startIdx, startIdx + state.ledgerPageSize);
    const arrow = k => state.ledgerSortKey === k ? (state.ledgerSortDir === 'asc' ? ' ↑' : ' ↓') : '';

    return `
      <section class="section" id="ledger">
        <div class="section-header">
          <div>
            <h2 class="section-title">Complete filings ledger (raw vs cleaned)</h2>
            <p class="section-desc">Click any row to compare the exact raw JSON against normalized values. Includes duplicates and superseded versions.</p>
          </div>
          <div class="section-controls">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-export-csv">Export CSV</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-export-json">Export cleaned JSON</button>
          </div>
        </div>

        <div class="card">
          <div class="ledger-toolbar">
            <div class="search-box">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none"><circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2"/><path d="m20 20-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
              <input type="search" id="ledger-search" class="search-input" placeholder="Search ID, form, FY, director, bank…" value="${esc(state.ledgerSearch)}" />
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <select id="ledger-category" class="select-input" aria-label="Filter by form category">
                <option value="all" ${state.ledgerCategory === 'all' ? 'selected' : ''}>All categories</option>
                <option value="Accounts" ${state.ledgerCategory === 'Accounts' ? 'selected' : ''}>Accounts</option>
                <option value="Annual Return" ${state.ledgerCategory === 'Annual Return' ? 'selected' : ''}>Annual Return</option>
                <option value="Governance" ${state.ledgerCategory === 'Governance' ? 'selected' : ''}>Governance</option>
                <option value="Funding & Loans" ${state.ledgerCategory === 'Funding & Loans' ? 'selected' : ''}>Funding &amp; Loans</option>
                <option value="Other" ${state.ledgerCategory === 'Other' ? 'selected' : ''}>Other</option>
              </select>
              <select id="ledger-status" class="select-input" aria-label="Filter by record status">
                <option value="all" ${state.ledgerStatus === 'all' ? 'selected' : ''}>All rows (${a.counts.raw})</option>
                <option value="active" ${state.ledgerStatus === 'active' ? 'selected' : ''}>Canonical only (${a.counts.unique})</option>
                <option value="flagged" ${state.ledgerStatus === 'flagged' ? 'selected' : ''}>Flagged / modified</option>
                <option value="excluded" ${state.ledgerStatus === 'excluded' ? 'selected' : ''}>Excluded (dup / superseded)</option>
              </select>
            </div>
          </div>

          <div class="table-wrap desktop-table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="is-sortable" data-sort="id">ID${arrow('id')}</th>
                  <th class="is-sortable" data-sort="form">Form${arrow('form')}</th>
                  <th class="is-sortable" data-sort="fy">FY${arrow('fy')}</th>
                  <th class="is-sortable" data-sort="date">Filed Date${arrow('date')}</th>
                  <th>Key Figures / Event</th>
                  <th>Status &amp; Flags</th>
                </tr>
              </thead>
              <tbody>
                ${pageRows.length ? pageRows.map(r => `
                  <tr class="${r.status !== 'active' ? 'is-excluded' : ''}" data-open-filing="${esc(r.uid)}">
                    <td><span class="mini-filing-id">${esc(r.id)}</span></td>
                    <td><strong>${esc(r.form)}</strong></td>
                    <td class="tabular">${r.fy ? esc(r.fy) : '—'}${r.fyWasInferred ? `<span style="color:var(--ink-subtle);font-size:11px;"> *</span>` : ''}</td>
                    <td class="tabular">
                      ${r.date.valid ? esc(P.formatDateDisplay(r.date.iso)) : esc(String(r.date.raw || 'Invalid'))}
                      ${r.date.valid && r.date.format !== 'ISO' ? `<div style="font-size:11px;color:var(--amber);">raw: ${esc(r.date.raw)}</div>` : ''}
                    </td>
                    <td style="font-size:13px;">${esc(renderLedgerSummary(r))}</td>
                    <td>
                      <div style="display:flex;gap:5px;flex-wrap:wrap;">
                        ${r.status !== 'active' ? `<span class="status-pill is-neutral">${esc(r.status)}</span>` : ''}
                        ${r.flags.length ? r.flags.map(fl => `<span class="status-pill ${/conflict|error|invalid/i.test(fl) ? 'is-critical' : (/duplicate|superseded|revised/i.test(fl) ? 'is-resolved' : 'is-warning')}">${esc(fl)}</span>`).join('') : (r.status === 'active' ? `<span class="status-pill is-resolved">Clean</span>` : '')}
                      </div>
                    </td>
                  </tr>
                `).join('') : `<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:24px;">No filings match your search or filter.</td></tr>`}
              </tbody>
            </table>
          </div>

          <div class="mobile-ledger-list">
            ${pageRows.length ? pageRows.map(r => `
              <div class="ledger-mobile-card ${r.status !== 'active' ? 'is-excluded' : ''}" data-open-filing="${esc(r.uid)}">
                <div class="ledger-mobile-top">
                  <div>
                    <span class="mini-filing-id">${esc(r.id)}</span>
                    <strong style="margin-left:5px;font-size:13.5px;">${esc(r.form)}</strong>
                  </div>
                  <span style="font-size:12px;color:var(--ink-muted);">${r.fy ? 'FY ' + esc(r.fy) : ''}</span>
                </div>
                <div style="font-size:12px;color:var(--ink-muted);">${r.date.valid ? esc(P.formatDateDisplay(r.date.iso)) : esc(String(r.date.raw || 'Invalid'))}</div>
                <div class="ledger-mobile-detail">${esc(renderLedgerSummary(r))}</div>
                <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:7px;">
                  ${r.status !== 'active' ? `<span class="status-pill is-neutral">${esc(r.status)}</span>` : ''}
                  ${r.flags.map(fl => `<span class="status-pill ${/conflict|error|invalid/i.test(fl) ? 'is-critical' : 'is-warning'}">${esc(fl)}</span>`).join('')}
                </div>
              </div>
            `).join('') : `<p style="text-align:center;color:var(--ink-muted);padding:18px 0;">No filings match your search.</p>`}
          </div>

          <div class="pagination-bar">
            <span>Showing ${filtered.length ? startIdx + 1 : 0}–${Math.min(filtered.length, startIdx + state.ledgerPageSize)} of ${filtered.length} rows</span>
            <div class="pagination-btns">
              <button type="button" class="btn btn-secondary btn-sm" id="pg-prev" ${state.ledgerPage <= 1 ? 'disabled' : ''}>Prev</button>
              <span style="padding:0 6px;">Page ${state.ledgerPage} / ${totalPages}</span>
              <button type="button" class="btn btn-secondary btn-sm" id="pg-next" ${state.ledgerPage >= totalPages ? 'disabled' : ''}>Next</button>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderApp() {
    updateHeader();
    const root = document.getElementById('app-root');
    const a = state.analysis;

    if (!a || a.status !== 'ok') {
      root.innerHTML = renderEmptyOrError(a || { status: 'empty', errorTitle: 'No data loaded' });
      const restoreBtn = document.getElementById('state-restore-sample');
      if (restoreBtn) restoreBtn.addEventListener('click', loadSamplePreset);
      const modalBtn = document.getElementById('state-open-modal');
      if (modalBtn) modalBtn.addEventListener('click', () => openModal('input-modal'));
      return;
    }

    const longBanner = a.isLongDataset ? `
      <div class="long-banner">
        <span><strong>Large dataset mode:</strong> Loaded ${a.counts.raw.toLocaleString('en-IN')} filings. Charts scroll horizontally and tables/timelines are paginated to keep scrolling smooth.</span>
        <button type="button" class="link-btn" style="color:var(--indigo);" id="btn-back-sample">Back to Tarangini sample</button>
      </div>
    ` : '';

    root.innerHTML =
      longBanner
      + renderHero(a)
      + renderChartsSection(a)
      + renderSnapshotStrip(a)
      + renderTimelineSection(a)
      + renderDataQualitySection(a)
      + renderLedgerSection(a);

    // Draw SVG chart after DOM mount
    const chartContainer = document.getElementById('main-chart-container');
    if (chartContainer) {
      C.renderFinancialChart(chartContainer, a.chartSeries, {
        chartMode: state.chartMode,
        unitMode: state.unitMode
      });
    }

    bindDynamicEvents();
  }

  function bindDynamicEvents() {
    const backSample = document.getElementById('btn-back-sample');
    if (backSample) backSample.addEventListener('click', loadSamplePreset);

    const toggleUnitFix = document.getElementById('toggle-unit-correction');
    if (toggleUnitFix) {
      toggleUnitFix.addEventListener('change', e => {
        state.applyUnitCorrection = e.target.checked;
        runAnalysis();
        showToast(state.applyUnitCorrection ? 'Showing likely-corrected units (FY23–24 in crores)' : 'Showing raw as-filed units');
      });
    }

    const chartToggleFix = document.getElementById('btn-chart-toggle-fix');
    if (chartToggleFix) {
      chartToggleFix.addEventListener('click', () => {
        state.applyUnitCorrection = !state.applyUnitCorrection;
        runAnalysis();
        showToast(state.applyUnitCorrection ? 'Applied assumed crores fix*' : 'Showing raw as-filed numbers');
      });
    }

    document.querySelectorAll('[data-toggle-fix-inline]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.applyUnitCorrection = !state.applyUnitCorrection;
        runAnalysis();
      });
    });

    document.querySelectorAll('[data-chart-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.chartMode = btn.dataset.chartMode;
        renderApp();
      });
    });

    document.querySelectorAll('[data-unit-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.unitMode = btn.dataset.unitMode;
        renderApp();
      });
    });

    const tlSort = document.getElementById('btn-timeline-sort');
    if (tlSort) {
      tlSort.addEventListener('click', () => {
        state.timelineSort = state.timelineSort === 'asc' ? 'desc' : 'asc';
        renderApp();
      });
    }

    document.querySelectorAll('[data-tl-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.timelineFilter = btn.dataset.tlFilter;
        state.timelineShowAll = false;
        renderApp();
      });
    });

    document.querySelectorAll('[data-toggle-fy]').forEach(btn => {
      btn.addEventListener('click', () => {
        const fy = btn.dataset.toggleFy;
        if (state.timelineExpanded.has(fy)) state.timelineExpanded.delete(fy);
        else state.timelineExpanded.add(fy);
        const card = btn.closest('.year-card');
        if (card) {
          const open = state.timelineExpanded.has(fy);
          card.classList.toggle('is-open', open);
          btn.setAttribute('aria-expanded', String(open));
          const span = btn.querySelector('span');
          if (span) span.textContent = span.textContent.replace(/^(View|Hide)/, open ? 'Hide' : 'View');
        }
      });
    });

    const toggleAllYrs = document.getElementById('btn-toggle-all-years');
    if (toggleAllYrs) {
      toggleAllYrs.addEventListener('click', () => {
        state.timelineShowAll = !state.timelineShowAll;
        renderApp();
      });
    }

    document.querySelectorAll('[data-dq-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.issueFilter = btn.dataset.dqFilter;
        renderApp();
      });
    });

    // Ledger controls
    const search = document.getElementById('ledger-search');
    if (search) {
      search.addEventListener('input', e => {
        const pos = e.target.selectionStart;
        state.ledgerSearch = e.target.value;
        state.ledgerPage = 1;
        renderApp();
        const nextSearch = document.getElementById('ledger-search');
        if (nextSearch) {
          nextSearch.focus();
          nextSearch.setSelectionRange(pos, pos);
        }
      });
    }

    const catSel = document.getElementById('ledger-category');
    if (catSel) {
      catSel.addEventListener('change', e => {
        state.ledgerCategory = e.target.value;
        state.ledgerPage = 1;
        renderApp();
      });
    }

    const stSel = document.getElementById('ledger-status');
    if (stSel) {
      stSel.addEventListener('change', e => {
        state.ledgerStatus = e.target.value;
        state.ledgerPage = 1;
        renderApp();
      });
    }

    document.querySelectorAll('[data-sort]').forEach(th => {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        if (state.ledgerSortKey === key) state.ledgerSortDir = state.ledgerSortDir === 'asc' ? 'desc' : 'asc';
        else { state.ledgerSortKey = key; state.ledgerSortDir = 'asc'; }
        renderApp();
      });
    });

    const prev = document.getElementById('pg-prev');
    if (prev) prev.addEventListener('click', () => { state.ledgerPage = Math.max(1, state.ledgerPage - 1); renderApp(); });
    const next = document.getElementById('pg-next');
    if (next) next.addEventListener('click', () => { state.ledgerPage++; renderApp(); });

    // Open filing detail modal
    document.querySelectorAll('[data-open-filing]').forEach(row => {
      row.addEventListener('click', () => openFilingDetail(row.dataset.openFiling));
      row.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openFilingDetail(row.dataset.openFiling);
        }
      });
    });

    // Exports
    const csvBtn = document.getElementById('btn-export-csv');
    if (csvBtn) csvBtn.addEventListener('click', () => downloadFile(`${slug(state.analysis.company)}-filings-audit.csv`, P.buildCsvExport(state.analysis), 'text/csv;charset=utf-8;'));
    const jsonBtn = document.getElementById('btn-export-json');
    if (jsonBtn) jsonBtn.addEventListener('click', () => downloadFile(`${slug(state.analysis.company)}-cleaned.json`, JSON.stringify(P.buildCleanExport(state.analysis), null, 2), 'application/json'));
  }

  function slug(name) {
    return String(name || 'company').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'company';
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Downloaded ${filename}`);
  }

  function openFilingDetail(uid) {
    if (!state.analysis || !state.analysis.records) return;
    const rec = state.analysis.records.find(r => r.uid === uid);
    if (!rec) return;

    document.getElementById('detail-modal-title').textContent = `${rec.id} · ${rec.form}`;
    document.getElementById('detail-modal-subtitle').textContent = `Status: ${rec.status.toUpperCase()} · FY ${rec.fy || 'Unknown'}${rec.fyWasInferred ? ' (inferred from date)' : ''}`;

    const normalizedView = {
      id: rec.id,
      form: rec.form,
      status: rec.status,
      financial_year: rec.fy,
      filed_iso: rec.date.iso,
      date_format_detected: rec.date.format,
      flags: rec.flags,
      ...(rec.category === 'Accounts' ? {
        unit_normalized: rec.unitNormalized,
        revenue_inr_raw: rec.revenueInr,
        profit_inr_raw: rec.profitInr,
        suspected_unit: rec.suspectedUnit,
        revenue_inr_effective: rec.revenueInrEffective,
        profit_inr_effective: rec.profitInrEffective
      } : {}),
      ...(rec.duplicateOf ? { duplicate_of: rec.duplicateOf } : {}),
      ...(rec.supersededBy ? { superseded_by: rec.supersededBy } : {}),
      ...(rec.conflictNote ? { conflict_note: rec.conflictNote } : {})
    };

    const body = document.getElementById('detail-modal-body');
    body.innerHTML = `
      ${rec.flags.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;">${rec.flags.map(f => `<span class="status-pill ${/conflict|error|invalid/i.test(f) ? 'is-critical' : 'is-warning'}">${esc(f)}</span>`).join('')}</div>` : ''}
      ${rec.unitAnomalyNote ? `<div class="issue-action"><strong>Unit audit note:</strong> ${esc(rec.unitAnomalyNote)}</div>` : ''}
      ${rec.conflictNote ? `<div class="issue-action" style="background:var(--rose-soft);border-color:var(--rose-border);color:var(--rose);"><strong>Chronology note:</strong> ${esc(rec.conflictNote)}</div>` : ''}
      <div class="compare-grid">
        <div>
          <div class="compare-title">Raw source JSON</div>
          <pre class="json-box">${esc(JSON.stringify(rec.raw, null, 2))}</pre>
        </div>
        <div>
          <div class="compare-title">Normalized pipeline output</div>
          <pre class="json-box">${esc(JSON.stringify(normalizedView, null, 2))}</pre>
        </div>
      </div>
    `;
    openModal('detail-modal');
  }

  function openModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    m.hidden = false;
    document.body.style.overflow = 'hidden';
    if (id === 'input-modal') {
      const ta = document.getElementById('json-textarea');
      if (ta && !ta.value.trim()) {
        ta.value = JSON.stringify(typeof state.rawInput === 'string' ? S.SAMPLE_FILINGS : state.rawInput, null, 2);
      }
    }
  }

  function closeModal(id) {
    const m = document.getElementById(id);
    if (!m) return;
    m.hidden = true;
    document.body.style.overflow = '';
  }

  function loadSamplePreset() {
    state.rawInput = S.SAMPLE_FILINGS;
    state.applyUnitCorrection = true;
    state.timelineFilter = 'all';
    state.issueFilter = 'all';
    state.timelineShowAll = false;
    state.timelineExpanded.clear();
    state.ledgerSearch = '';
    state.ledgerCategory = 'all';
    state.ledgerStatus = 'all';
    runAnalysis();
    showToast('Loaded Tarangini Packaging sample');
  }

  // Global static listeners
  document.getElementById('btn-open-input').addEventListener('click', () => {
    const ta = document.getElementById('json-textarea');
    ta.value = typeof state.rawInput === 'string' ? state.rawInput : JSON.stringify(state.rawInput, null, 2);
    openModal('input-modal');
  });

  document.getElementById('btn-open-pipeline').addEventListener('click', () => openModal('pipeline-modal'));
  document.getElementById('btn-reset-sample').addEventListener('click', loadSamplePreset);

  document.getElementById('btn-jump-issues').addEventListener('click', () => {
    const el = document.getElementById('data-quality');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
    else openModal('input-modal');
  });

  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });

  document.querySelectorAll('.modal-backdrop').forEach(bd => {
    bd.addEventListener('click', e => {
      if (e.target === bd) closeModal(bd.id);
    });
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop:not([hidden])').forEach(m => closeModal(m.id));
    }
  });

  // Preset buttons inside input modal
  document.querySelectorAll('[data-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const ta = document.getElementById('json-textarea');
      const preset = btn.dataset.preset;
      if (preset === 'sample') ta.value = JSON.stringify(S.SAMPLE_FILINGS, null, 2);
      else if (preset === 'empty') ta.value = JSON.stringify(S.EMPTY_INPUT, null, 2);
      else if (preset === 'invalid-json') ta.value = S.INVALID_JSON_TEXT;
      else if (preset === 'wrong-schema') ta.value = JSON.stringify(S.WRONG_SCHEMA, null, 2);
      else if (preset === 'long') ta.value = JSON.stringify(S.generateLongDataset(), null, 2);
      showToast(`Loaded "${btn.textContent}" into editor — click Analyze`);
    });
  });

  document.getElementById('btn-format-json').addEventListener('click', () => {
    const ta = document.getElementById('json-textarea');
    try {
      ta.value = JSON.stringify(JSON.parse(ta.value), null, 2);
      showToast('Formatted JSON');
    } catch (err) {
      showToast('Invalid JSON: ' + err.message);
    }
  });

  document.getElementById('btn-apply-json').addEventListener('click', () => {
    const ta = document.getElementById('json-textarea');
    state.rawInput = ta.value;
    state.timelineExpanded.clear();
    state.timelineShowAll = false;
    closeModal('input-modal');
    runAnalysis();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // File upload + drag & drop
  const fileInput = document.getElementById('json-file-input');
  const dropzone = document.getElementById('json-dropzone');

  function handleFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      document.getElementById('json-textarea').value = String(reader.result || '');
      showToast(`Loaded ${file.name} — click Analyze filings`);
    };
    reader.readAsText(file);
  }

  fileInput.addEventListener('change', e => handleFile(e.target.files[0]));
  dropzone.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('is-dragover'); });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('is-dragover'));
  dropzone.addEventListener('drop', e => {
    e.preventDefault();
    dropzone.classList.remove('is-dragover');
    handleFile(e.dataTransfer.files[0]);
  });

  // Responsive chart re-render on resize
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const a = state.analysis;
      const chartContainer = document.getElementById('main-chart-container');
      if (a && a.status === 'ok' && chartContainer) {
        C.renderFinancialChart(chartContainer, a.chartSeries, {
          chartMode: state.chartMode,
          unitMode: state.unitMode
        });
      }
    }, 160);
  });

  // Boot!
  runAnalysis();
})();

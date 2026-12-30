/* Crisp, zero-dependency responsive SVG charts with hover/tap tooltips */
(function (global) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs, parent) {
    const node = document.createElementNS(NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(k => {
        if (attrs[k] !== null && attrs[k] !== undefined) {
          node.setAttribute(k, String(attrs[k]));
        }
      });
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  function niceMax(value) {
    if (!value || value <= 0) return 10;
    const exp = Math.floor(Math.log10(value));
    const frac = value / Math.pow(10, exp);
    let nice;
    if (frac <= 1) nice = 1;
    else if (frac <= 1.5) nice = 1.5;
    else if (frac <= 2) nice = 2;
    else if (frac <= 2.5) nice = 2.5;
    else if (frac <= 3) nice = 3;
    else if (frac <= 4) nice = 4;
    else if (frac <= 5) nice = 5;
    else if (frac <= 6) nice = 6;
    else if (frac <= 8) nice = 8;
    else nice = 10;
    return nice * Math.pow(10, exp);
  }

  function formatAxisInr(inr, unitMode) {
    const abs = Math.abs(inr);
    const sign = inr < 0 ? '−' : '';
    if (inr === 0) return '₹0';
    if (unitMode === 'lakhs') {
      const l = abs / 100000;
      return `${sign}₹${Number.isInteger(l) ? l : l.toFixed(l < 10 ? 1 : 0)}L`;
    }
    if (unitMode === 'crores' || abs >= 10000000) {
      const cr = abs / 10000000;
      return `${sign}₹${Number.isInteger(cr) ? cr : cr.toFixed(cr < 10 ? 1 : 0)}Cr`;
    }
    if (abs >= 100000) {
      const l = abs / 100000;
      return `${sign}₹${Number.isInteger(l) ? l : l.toFixed(l < 10 ? 1 : 0)}L`;
    }
    return `${sign}₹${Math.round(abs)}`;
  }

  function getOrCreateTooltip() {
    let tt = document.getElementById('fs-chart-tooltip');
    if (!tt) {
      tt = document.createElement('div');
      tt.id = 'fs-chart-tooltip';
      tt.className = 'chart-tooltip';
      tt.hidden = true;
      document.body.appendChild(tt);
    }
    return tt;
  }

  function hideTooltip() {
    const tt = document.getElementById('fs-chart-tooltip');
    if (tt) tt.hidden = true;
  }

  function showTooltip(evt, html) {
    const tt = getOrCreateTooltip();
    tt.innerHTML = html;
    tt.hidden = false;

    const pad = 14;
    const rect = tt.getBoundingClientRect();
    const clientX = evt.clientX ?? (evt.touches && evt.touches[0] ? evt.touches[0].clientX : window.innerWidth / 2);
    const clientY = evt.clientY ?? (evt.touches && evt.touches[0] ? evt.touches[0].clientY : window.innerHeight / 2);

    let left = clientX + pad;
    let top = clientY - rect.height - 12;

    if (left + rect.width > window.innerWidth - 12) {
      left = Math.max(12, clientX - rect.width - pad);
    }
    if (top < 12) {
      top = Math.min(window.innerHeight - rect.height - 12, clientY + 16);
    }

    tt.style.left = `${left}px`;
    tt.style.top = `${top}px`;
  }

  function buildPointTooltip(pt, unitMode, formatINR, esc) {
    if (pt.missing) {
      return `
        <div class="tt-title"><span>FY ${esc(pt.fy)}</span><span style="color:#cbd5e1;font-size:11px;">No filing</span></div>
        <div class="tt-row"><span class="tt-key">Accounts</span><span class="tt-val">Missing</span></div>
        <div class="tt-note">No financial statements were filed for this year. Left blank rather than guessed.</div>
      `;
    }

    const notes = [];
    if (pt.unitCorrectedApplied) {
      notes.push(`Showing assumed crores (×100). Raw filing says ${pt.rawRevenueVal} ${pt.rawUnit}.`);
    } else if (pt.suspectedUnit) {
      notes.push(`⚠ Raw filing says "${pt.rawUnit}" — likely meant crores (×100).`);
    }
    if (pt.isRevised) {
      notes.push(`Revised filing (${pt.id} replaced ${pt.replaces.join(', ')}).`);
    }

    const yoyStr = pt.yoyPct !== null
      ? `${pt.yoyPct >= 0 ? '+' : ''}${pt.yoyPct.toFixed(1)}%`
      : '—';

    return `
      <div class="tt-title"><span>FY ${esc(pt.fy)}</span><span style="color:#94a3b8;font-family:var(--font-mono);font-size:11px;">${esc(pt.id)}</span></div>
      <div class="tt-row"><span class="tt-key">Revenue</span><span class="tt-val">${esc(formatINR(pt.revenueInr, unitMode))}</span></div>
      <div class="tt-row"><span class="tt-key">${pt.isLoss ? 'Net loss' : 'Net profit'}</span><span class="tt-val" style="color:${pt.isLoss ? '#fda4af' : '#6ee7b7'}">${esc(formatINR(pt.profitInr, unitMode))}</span></div>
      <div class="tt-row"><span class="tt-key">Margin</span><span class="tt-val">${pt.marginPct !== null ? pt.marginPct.toFixed(1) + '%' : '—'}</span></div>
      <div class="tt-row"><span class="tt-key">YoY growth</span><span class="tt-val">${yoyStr}</span></div>
      <div class="tt-row"><span class="tt-key">Filed as</span><span class="tt-val" style="font-weight:500;color:#cbd5e1">${pt.rawRevenueVal} ${esc(pt.rawUnit)}</span></div>
      ${notes.length ? `<div class="tt-note">${esc(notes.join(' '))}</div>` : ''}
    `;
  }

  /**
   * Renders either 'revenue-profit' grouped bar chart or 'margin' trend chart.
   */
  function renderFinancialChart(container, series, options) {
    if (!container) return;
    container.innerHTML = '';
    hideTooltip();

    if (!series || !series.length) {
      container.innerHTML = '<p style="color:var(--ink-muted);padding:32px 0;text-align:center;">No financial data available to plot.</p>';
      return;
    }

    const mode = options.chartMode || 'revenue-profit';
    const unitMode = options.unitMode || 'auto';
    const formatINR = global.FileSurePipeline.formatINR;
    const esc = global.FileSurePipeline.escapeHtml;

    const minSlot = mode === 'margin' ? 68 : 76;
    const padLeft = 64;
    const padRight = 22;
    const padTop = 26;
    const padBottom = 52;
    const chartH = 260;

    const containerW = Math.max(container.clientWidth || 720, 320);
    const width = Math.max(containerW, padLeft + padRight + series.length * minSlot);
    const height = chartH + padTop + padBottom;
    const plotW = width - padLeft - padRight;
    const slotW = plotW / series.length;

    const svg = el('svg', {
      class: 'chart-svg',
      viewBox: `0 0 ${width} ${height}`,
      style: `width:${width}px; min-width:100%; height:${height}px;`,
      role: 'img',
      'aria-label': mode === 'margin' ? 'Net profit margin percentage by financial year' : 'Revenue and net profit by financial year'
    }, container);

    // Definitions (hatch pattern for flagged unit bar)
    const defs = el('defs', null, svg);
    const hatch = el('pattern', {
      id: 'hatch-flagged-rev',
      width: 8,
      height: 8,
      patternUnits: 'userSpaceOnUse',
      patternTransform: 'rotate(45)'
    }, defs);
    el('rect', { width: 8, height: 8, fill: '#fef3c7' }, hatch);
    el('line', { x1: 0, y1: 0, x2: 0, y2: 8, stroke: '#d97706', 'stroke-width': 3 }, hatch);

    if (mode === 'revenue-profit') {
      const valid = series.filter(s => !s.missing);
      const maxVal = Math.max(0, ...valid.map(s => Math.max(s.revenueInr, s.profitInr)));
      const minVal = Math.min(0, ...valid.map(s => s.profitInr));

      const yMax = niceMax(maxVal * 1.12);
      const yMin = minVal < 0 ? -niceMax(Math.abs(minVal) * 1.35) : 0;
      const range = Math.max(1, yMax - yMin);
      const yToPx = v => padTop + ((yMax - v) / range) * chartH;
      const zeroY = yToPx(0);

      // Horizontal gridlines
      const tickCount = 4;
      for (let i = 0; i <= tickCount; i++) {
        const val = (yMax / tickCount) * i;
        const y = yToPx(val);
        el('line', {
          x1: padLeft, y1: y, x2: width - padRight, y2: y,
          stroke: val === 0 ? '#94a3b8' : '#e2e8f0',
          'stroke-width': val === 0 ? 1.4 : 1,
          'stroke-dasharray': val === 0 ? null : '3 4'
        }, svg);
        const lbl = el('text', {
          x: padLeft - 10, y: y + 4,
          'text-anchor': 'end',
          fill: '#64748b',
          'font-size': 11.5,
          'font-family': 'JetBrains Mono, monospace'
        }, svg);
        lbl.textContent = formatAxisInr(val, unitMode);
      }

      if (yMin < 0) {
        const y = yToPx(yMin);
        el('line', { x1: padLeft, y1: y, x2: width - padRight, y2: y, stroke: '#fecdd3', 'stroke-width': 1, 'stroke-dasharray': '3 4' }, svg);
        const lbl = el('text', {
          x: padLeft - 10, y: y + 4, 'text-anchor': 'end', fill: '#be123c', 'font-size': 11, 'font-family': 'JetBrains Mono, monospace'
        }, svg);
        lbl.textContent = formatAxisInr(yMin, unitMode);
      }

      // Bars
      series.forEach((pt, idx) => {
        const cx = padLeft + idx * slotW + slotW / 2;
        const g = el('g', { class: 'chart-bar-hit', tabindex: '0', role: 'button', 'aria-label': `FY ${pt.fy}` }, svg);
        el('rect', { class: 'bar-hover-bg', x: padLeft + idx * slotW + 2, y: padTop - 4, width: slotW - 4, height: chartH + 40, rx: 8, fill: 'transparent' }, g);

        if (pt.missing) {
          const gapW = Math.min(34, slotW * 0.56);
          el('rect', {
            x: cx - gapW / 2,
            y: padTop + chartH * 0.14,
            width: gapW,
            height: zeroY - (padTop + chartH * 0.14),
            rx: 5,
            fill: '#f8fafc',
            stroke: '#94a3b8',
            'stroke-width': 1.4,
            'stroke-dasharray': '5 4'
          }, g);
          const gapTxt = el('text', {
            x: cx, y: padTop + chartH * 0.52,
            'text-anchor': 'middle',
            fill: '#64748b',
            'font-size': 10,
            'font-weight': 600,
            transform: `rotate(-90 ${cx} ${padTop + chartH * 0.52})`
          }, g);
          gapTxt.textContent = 'No filing';
        } else {
          const pairW = Math.min(44, slotW * 0.66);
          const barW = Math.max(10, (pairW - 4) / 2);
          const revX = cx - barW - 2;
          const profX = cx + 2;

          // Revenue bar
          const revTop = yToPx(Math.max(0, pt.revenueInr));
          const revH = Math.max(2, zeroY - revTop);
          el('rect', {
            x: revX,
            y: revTop,
            width: barW,
            height: revH,
            rx: 4,
            fill: pt.unitCorrectedApplied ? 'url(#hatch-flagged-rev)' : '#2563eb',
            stroke: pt.unitCorrectedApplied ? '#d97706' : (pt.suspectedUnit ? '#e11d48' : 'none'),
            'stroke-width': pt.suspectedUnit ? 1.6 : 0,
            'stroke-dasharray': pt.unitCorrectedApplied ? '4 2' : null
          }, g);

          // Profit / Loss bar
          const profY = yToPx(pt.profitInr);
          const pTop = pt.profitInr >= 0 ? profY : zeroY;
          const pH = Math.max(2.5, Math.abs(profY - zeroY));
          el('rect', {
            x: profX,
            y: pTop,
            width: barW,
            height: pH,
            rx: 3,
            fill: pt.isLoss ? '#e11d48' : (pt.unitCorrectedApplied ? '#f59e0b' : '#10b981')
          }, g);

          // Compact value label above revenue bar when space permits
          if (slotW >= 64) {
            const labelTxt = el('text', {
              x: cx,
              y: Math.max(14, revTop - 7),
              'text-anchor': 'middle',
              fill: pt.suspectedUnit ? '#b45309' : '#334155',
              'font-size': 10.5,
              'font-weight': 600,
              'font-family': 'JetBrains Mono, monospace'
            }, g);
            labelTxt.textContent = formatAxisInr(pt.revenueInr, unitMode) + (pt.suspectedUnit ? '*' : '');
          }
        }

        // X-axis FY label
        const xLbl = el('text', {
          x: cx,
          y: height - 26,
          'text-anchor': 'middle',
          fill: pt.missing ? '#94a3b8' : '#334155',
          'font-size': 11.5,
          'font-weight': 600,
          'font-family': 'Inter, sans-serif'
        }, svg);
        xLbl.textContent = series.length > 14 ? `'${pt.fy.slice(2, 4)}` : pt.fy;

        // Subtle marker tag below FY label
        if (!pt.missing && (pt.isRevised || pt.suspectedUnit)) {
          const tag = el('text', {
            x: cx,
            y: height - 11,
            'text-anchor': 'middle',
            fill: pt.suspectedUnit ? '#b45309' : '#047857',
            'font-size': 9.8,
            'font-weight': 700
          }, svg);
          tag.textContent = pt.suspectedUnit ? (pt.unitCorrectedApplied ? 'Est. Cr*' : 'Flagged*') : 'Rev.';
        }

        const html = buildPointTooltip(pt, unitMode, formatINR, esc);
        g.addEventListener('mouseenter', e => showTooltip(e, html));
        g.addEventListener('mousemove', e => showTooltip(e, html));
        g.addEventListener('mouseleave', hideTooltip);
        g.addEventListener('click', e => {
          e.stopPropagation();
          showTooltip(e, html);
        });
        g.addEventListener('focus', () => {
          const r = g.getBoundingClientRect();
          showTooltip({ clientX: r.left + r.width / 2, clientY: r.top + 12 }, html);
        });
        g.addEventListener('blur', hideTooltip);
      });
    } else {
      // Profit Margin (%) line + dot chart
      const validMargins = series.filter(s => !s.missing && s.marginPct !== null).map(s => s.marginPct);
      const maxM = Math.max(12, Math.ceil(Math.max(...validMargins, 0) / 5) * 5 + 2);
      const minM = Math.min(-5, Math.floor(Math.min(...validMargins, 0) / 5) * 5 - 2);
      const range = Math.max(1, maxM - minM);
      const yToPx = v => padTop + ((maxM - v) / range) * chartH;
      const zeroY = yToPx(0);

      const step = range > 35 ? 10 : 5;
      const startTick = Math.ceil(minM / step) * step;
      for (let v = startTick; v <= maxM; v += step) {
        const y = yToPx(v);
        el('line', {
          x1: padLeft, y1: y, x2: width - padRight, y2: y,
          stroke: v === 0 ? '#94a3b8' : '#e2e8f0',
          'stroke-width': v === 0 ? 1.4 : 1,
          'stroke-dasharray': v === 0 ? null : '3 4'
        }, svg);
        const lbl = el('text', {
          x: padLeft - 10, y: y + 4, 'text-anchor': 'end', fill: v < 0 ? '#be123c' : '#64748b',
          'font-size': 11.5, 'font-family': 'JetBrains Mono, monospace'
        }, svg);
        lbl.textContent = `${v}%`;
      }

      // Draw line segments broken across missing years!
      let segment = [];
      const segments = [];
      series.forEach((pt, idx) => {
        if (pt.missing || pt.marginPct === null) {
          if (segment.length) { segments.push(segment); segment = []; }
          return;
        }
        const cx = padLeft + idx * slotW + slotW / 2;
        segment.push({ x: cx, y: yToPx(pt.marginPct), pt: pt });
      });
      if (segment.length) segments.push(segment);

      segments.forEach(seg => {
        if (seg.length < 2) return;
        const d = seg.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
        el('path', {
          d: d,
          fill: 'none',
          stroke: '#1d4ed8',
          'stroke-width': 2.6,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round'
        }, svg);
      });

      // Points + labels
      series.forEach((pt, idx) => {
        const cx = padLeft + idx * slotW + slotW / 2;
        const g = el('g', { class: 'chart-bar-hit', tabindex: '0', role: 'button', 'aria-label': `FY ${pt.fy} margin` }, svg);
        el('rect', { class: 'bar-hover-bg', x: padLeft + idx * slotW + 2, y: padTop - 4, width: slotW - 4, height: chartH + 40, rx: 8, fill: 'transparent' }, g);

        if (pt.missing) {
          el('line', { x1: cx, y1: padTop + 14, x2: cx, y2: padTop + chartH, stroke: '#cbd5e1', 'stroke-width': 1.5, 'stroke-dasharray': '4 4' }, g);
          const t = el('text', { x: cx, y: zeroY - 8, 'text-anchor': 'middle', fill: '#94a3b8', 'font-size': 10, 'font-weight': 600 }, g);
          t.textContent = 'Gap';
        } else if (pt.marginPct !== null) {
          const cy = yToPx(pt.marginPct);
          el('circle', {
            cx: cx, cy: cy, r: pt.suspectedUnit ? 6.5 : 5.5,
            fill: pt.suspectedUnit ? '#f59e0b' : (pt.isLoss ? '#e11d48' : '#10b981'),
            stroke: '#ffffff', 'stroke-width': 2.2
          }, g);
          if (slotW >= 54) {
            const lbl = el('text', {
              x: cx,
              y: pt.marginPct >= 0 ? cy - 12 : cy + 19,
              'text-anchor': 'middle',
              fill: pt.isLoss ? '#be123c' : (pt.suspectedUnit ? '#b45309' : '#0f172a'),
              'font-size': 10.8,
              'font-weight': 700,
              'font-family': 'JetBrains Mono, monospace'
            }, g);
            lbl.textContent = `${pt.marginPct.toFixed(1)}%`;
          }
        }

        const xLbl = el('text', {
          x: cx, y: height - 26, 'text-anchor': 'middle',
          fill: pt.missing ? '#94a3b8' : '#334155', 'font-size': 11.5, 'font-weight': 600
        }, svg);
        xLbl.textContent = series.length > 14 ? `'${pt.fy.slice(2, 4)}` : pt.fy;

        const html = buildPointTooltip(pt, unitMode, formatINR, esc);
        g.addEventListener('mouseenter', e => showTooltip(e, html));
        g.addEventListener('mousemove', e => showTooltip(e, html));
        g.addEventListener('mouseleave', hideTooltip);
        g.addEventListener('click', e => {
          e.stopPropagation();
          showTooltip(e, html);
        });
      });
    }
  }

  document.addEventListener('click', hideTooltip);

  global.FileSureCharts = {
    renderFinancialChart: renderFinancialChart,
    hideTooltip: hideTooltip
  };
})(window);

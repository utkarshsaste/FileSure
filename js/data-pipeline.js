/* Deterministic Filing Ingestion, Normalization & Audit Engine (Pure JS, no DOM) */
(function (global) {
  'use strict';

  const MAX_FILINGS_HARD_CAP = 5000;
  const LONG_DATASET_THRESHOLD = 80;
  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const UNIT_TO_INR = {
    rupee: 1,
    rupees: 1,
    inr: 1,
    rs: 1,
    '₹': 1,
    lakh: 100000,
    lakhs: 100000,
    lac: 100000,
    lacs: 100000,
    l: 100000,
    crore: 10000000,
    crores: 10000000,
    cr: 10000000
  };

  function isValidCalendarDate(y, m, d) {
    if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
    if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  /**
   * Explicitly parses ISO (YYYY-MM-DD) and Indian (DD/MM/YYYY, DD-MM-YYYY) dates
   * without relying on locale-ambiguous Date.parse().
   */
  function parseFilingDate(raw) {
    if (typeof raw !== 'string' || !raw.trim()) {
      return { valid: false, iso: null, format: 'missing', raw: raw, timestamp: null };
    }
    const str = raw.trim();

    let match = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      const y = Number(match[1]);
      const m = Number(match[2]);
      const d = Number(match[3]);
      if (isValidCalendarDate(y, m, d)) {
        return { valid: true, iso: str, format: 'ISO', raw: str, timestamp: Date.UTC(y, m - 1, d) };
      }
      return { valid: false, iso: null, format: 'invalid-iso', raw: str, timestamp: null };
    }

    match = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (match) {
      const d = Number(match[1]);
      const m = Number(match[2]);
      const y = Number(match[3]);
      if (isValidCalendarDate(y, m, d)) {
        const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        return { valid: true, iso: iso, format: 'DMY', raw: str, timestamp: Date.UTC(y, m - 1, d) };
      }
      return { valid: false, iso: null, format: 'invalid-dmy', raw: str, timestamp: null };
    }

    return { valid: false, iso: null, format: 'unrecognized', raw: str, timestamp: null };
  }

  function formatDateDisplay(iso) {
    if (!iso || typeof iso !== 'string') return 'Unknown date';
    const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return iso;
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    return `${d} ${MONTH_NAMES[m - 1]} ${y}`;
  }

  function inferFinancialYear(iso) {
    if (!iso) return null;
    const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const y = Number(match[1]);
    const m = Number(match[2]);
    const startYear = m >= 4 ? y : y - 1;
    return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
  }

  function fyStartYear(fy) {
    if (!fy || typeof fy !== 'string') return null;
    const m = fy.match(/^(\d{4})-/);
    return m ? Number(m[1]) : null;
  }

  function makeFY(startYear) {
    return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
  }

  function normalizeUnit(unit) {
    if (typeof unit !== 'string') return { key: 'unknown', factor: null };
    const clean = unit.trim().toLowerCase();
    const factor = UNIT_TO_INR[clean];
    if (!factor) return { key: clean || 'unknown', factor: null };
    const key = factor === 1 ? 'rupees' : factor === 100000 ? 'lakhs' : 'crores';
    return { key: key, factor: factor };
  }

  function formatIndianNumber(val, decimals) {
    const abs = Math.abs(val);
    const fixed = abs.toFixed(decimals);
    const parts = fixed.split('.');
    let intPart = parts[0];
    const decPart = parts[1];
    if (intPart.length > 3) {
      const last3 = intPart.slice(-3);
      const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
      intPart = rest + ',' + last3;
    }
    return (val < 0 ? '−' : '') + intPart + (decPart !== undefined ? '.' + decPart : '');
  }

  function formatINR(inr, mode) {
    if (inr === null || inr === undefined || Number.isNaN(inr)) return '—';
    const abs = Math.abs(inr);
    const sign = inr < 0 ? '−' : '';
    const m = mode || 'auto';

    if (m === 'lakhs') {
      const lakhs = abs / 100000;
      const dec = lakhs >= 100 ? 1 : 2;
      return `${sign}₹${formatIndianNumber(lakhs, dec)} L`;
    }
    if (m === 'crores') {
      const cr = abs / 10000000;
      const dec = cr >= 100 ? 1 : 2;
      return `${sign}₹${formatIndianNumber(cr, dec)} Cr`;
    }
    // auto
    if (abs >= 10000000) {
      const cr = abs / 10000000;
      return `${sign}₹${formatIndianNumber(cr, cr >= 100 ? 1 : 2)} Cr`;
    }
    if (abs >= 100000) {
      const lakhs = abs / 100000;
      return `${sign}₹${formatIndianNumber(lakhs, lakhs >= 100 ? 1 : 2)} L`;
    }
    return `${sign}₹${formatIndianNumber(abs, 0)}`;
  }

  function formatRawAmount(val, unit) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
    const n = Number(val);
    const u = normalizeUnit(unit).key;
    if (u === 'rupees') return `₹${formatIndianNumber(n, 0)}`;
    if (u === 'lakhs') return `${formatIndianNumber(n, 2)} L`;
    if (u === 'crores') return `${formatIndianNumber(n, 2)} Cr`;
    return `${n} (${unit || 'no unit'})`;
  }

  function extractNumericId(id) {
    if (typeof id !== 'string') return null;
    const m = id.match(/(\d+)/);
    return m ? Number(m[1]) : null;
  }

  function median(arr) {
    if (!arr.length) return 0;
    const s = arr.slice().sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
  }

  function categorizeForm(form) {
    const f = String(form || '').toLowerCase();
    if (f.includes('account')) return 'Accounts';
    if (f.includes('annual return')) return 'Annual Return';
    if (f.includes('incorporat') || f.includes('director')) return 'Governance';
    if (f.includes('share') || f.includes('loan')) return 'Funding & Loans';
    return 'Other';
  }

  function parseAndValidateInput(input) {
    if (input === null || input === undefined) {
      return { status: 'empty', errorTitle: 'No filings loaded', errorDetail: 'Upload or paste a JSON file to generate a company story.' };
    }

    let data = input;
    if (typeof input === 'string') {
      const trimmed = input.trim();
      if (!trimmed) {
        return { status: 'empty', errorTitle: 'Input is empty', errorDetail: 'You pasted blank text. Paste a valid filings JSON object or load the sample company.' };
      }
      try {
        data = JSON.parse(trimmed);
      } catch (err) {
        return {
          status: 'error',
          errorTitle: 'Could not parse JSON',
          errorDetail: `${err.message}. Check for trailing commas, missing quotes, or unclosed brackets.`
        };
      }
    }

    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      return {
        status: 'error',
        errorTitle: 'Unexpected JSON shape',
        errorDetail: 'Expected a JSON object like { "company": "...", "filings": [ ... ] }, but received ' + (Array.isArray(data) ? 'an array.' : typeof data + '.')
      };
    }

    if (!('filings' in data) || !Array.isArray(data.filings)) {
      const keys = Object.keys(data);
      return {
        status: 'error',
        errorTitle: 'Missing "filings" array',
        errorDetail: 'The JSON object must include a "filings" array.' + (keys.length ? ` Found keys: ${keys.slice(0, 6).join(', ')}.` : ' The object is empty ({}).')
      };
    }

    const company = typeof data.company === 'string' && data.company.trim()
      ? data.company.trim()
      : 'Unnamed Company';

    const note = typeof data.note === 'string' ? data.note.trim() : '';

    if (data.filings.length === 0) {
      return {
        status: 'empty',
        company: company,
        note: note,
        errorTitle: 'No filings found for this company',
        errorDetail: `"${company}" has an empty filings list ([]). Add filing records or restore the sample dataset.`
      };
    }

    const truncated = data.filings.length > MAX_FILINGS_HARD_CAP;
    const rawFilings = truncated ? data.filings.slice(0, MAX_FILINGS_HARD_CAP) : data.filings;

    return {
      status: 'ok',
      company: company,
      note: note,
      rawFilings: rawFilings,
      totalReceived: data.filings.length,
      truncated: truncated,
      isLongDataset: data.filings.length > LONG_DATASET_THRESHOLD
    };
  }

  /**
   * Full deterministic pipeline returning an audited story view model.
   */
  function analyzeCompany(input, options) {
    const opts = options || {};
    const applyUnitCorrection = opts.applyUnitCorrection !== false; // default true

    const parsed = parseAndValidateInput(input);
    if (parsed.status !== 'ok') {
      return parsed;
    }

    const issues = [];
    const normalized = [];
    let skippedMalformed = 0;

    // Stage 1 & 2: Row-level validation, date parsing, money normalization
    const nonIsoRecords = [];
    const invalidDateRecords = [];
    const invalidMoneyRecords = [];
    const rawUnitsSeen = new Set();

    parsed.rawFilings.forEach((raw, idx) => {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        skippedMalformed++;
        return;
      }

      const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `ROW-${idx + 1}`;
      const form = typeof raw.form === 'string' && raw.form.trim() ? raw.form.trim() : 'Unknown form';
      const category = categorizeForm(form);
      const dateInfo = parseFilingDate(raw.filed);

      if (!dateInfo.valid) {
        invalidDateRecords.push({ id: id, form: form, rawDate: raw.filed });
      } else if (dateInfo.format !== 'ISO') {
        nonIsoRecords.push({ id: id, form: form, rawDate: dateInfo.raw, iso: dateInfo.iso, format: dateInfo.format });
      }

      const fyRaw = typeof raw.financial_year === 'string' && raw.financial_year.trim()
        ? raw.financial_year.trim()
        : null;
      const fyInferred = fyRaw || (dateInfo.valid ? inferFinancialYear(dateInfo.iso) : null);

      const rec = {
        uid: `${id}#${idx}`,
        rawIndex: idx,
        id: id,
        numericId: extractNumericId(id),
        form: form,
        category: category,
        raw: raw,
        date: dateInfo,
        fyRaw: fyRaw,
        fy: fyInferred,
        fyWasInferred: !fyRaw && Boolean(fyInferred),
        note: typeof raw.note === 'string' ? raw.note.trim() : '',
        status: 'active', // active | duplicate | superseded
        flags: [],
        revenueInr: null,
        profitInr: null,
        unitNormalized: null,
        revenueInrEffective: null,
        profitInrEffective: null,
        suspectedUnit: null,
        isRevised: /revised/i.test(String(raw.note || ''))
      };

      if (category === 'Accounts') {
        const unitInfo = normalizeUnit(raw.unit);
        const revNum = Number(raw.revenue);
        const profNum = Number(raw.profit);

        if (unitInfo.factor === null || Number.isNaN(revNum) || Number.isNaN(profNum)) {
          invalidMoneyRecords.push({ id: id, fy: fyInferred, unit: raw.unit, revenue: raw.revenue, profit: raw.profit });
          rec.flags.push('Invalid figure/unit');
        } else {
          rawUnitsSeen.add(unitInfo.key);
          rec.unitNormalized = unitInfo.key;
          rec.revenueInr = revNum * unitInfo.factor;
          rec.profitInr = profNum * unitInfo.factor;
          rec.revenueInrEffective = rec.revenueInr;
          rec.profitInrEffective = rec.profitInr;
        }
      }

      if (dateInfo.valid && dateInfo.format !== 'ISO') {
        rec.flags.push('Non-ISO date');
      }
      if (!dateInfo.valid) {
        rec.flags.push('Invalid date');
      }
      if (rec.isRevised) {
        rec.flags.push('Revised');
      }

      normalized.push(rec);
    });

    if (skippedMalformed > 0) {
      issues.push({
        id: 'malformed-rows',
        severity: 'warning',
        category: 'Validation',
        title: `${skippedMalformed} malformed filing row${skippedMalformed > 1 ? 's' : ''} skipped`,
        description: 'Some entries inside the filings array were not valid JSON objects and could not be read.',
        action: 'Skipped safely so valid company records still render without crashing.',
        evidence: null,
        relatedIds: []
      });
    }

    if (parsed.truncated) {
      issues.push({
        id: 'truncated-input',
        severity: 'info',
        category: 'Scale',
        title: `Input capped at ${MAX_FILINGS_HARD_CAP.toLocaleString('en-IN')} filings`,
        description: `The uploaded file contained ${parsed.totalReceived.toLocaleString('en-IN')} rows. To keep your browser fast, the first ${MAX_FILINGS_HARD_CAP.toLocaleString('en-IN')} were analyzed.`,
        action: 'Split very large exports by decade or filter to core MCA forms for complete analysis.',
        evidence: null,
        relatedIds: []
      });
    }

    if (invalidDateRecords.length > 0) {
      issues.push({
        id: 'invalid-dates',
        severity: 'critical',
        category: 'Dates',
        title: `${invalidDateRecords.length} filing${invalidDateRecords.length > 1 ? 's have' : ' has'} an unreadable date`,
        description: 'These filings could not be parsed as YYYY-MM-DD or DD/MM/YYYY.',
        action: 'Preserved in the ledger with a warning badge and excluded from chronology sorting.',
        evidence: {
          headers: ['Filing ID', 'Form', 'Raw Date'],
          rows: invalidDateRecords.slice(0, 6).map(r => [r.id, r.form, String(r.rawDate ?? 'missing')])
        },
        relatedIds: invalidDateRecords.map(r => r.id)
      });
    }

    if (invalidMoneyRecords.length > 0) {
      issues.push({
        id: 'invalid-money',
        severity: 'critical',
        category: 'Financials',
        title: `${invalidMoneyRecords.length} Accounts filing${invalidMoneyRecords.length > 1 ? 's have' : ' has'} missing or invalid amounts/units`,
        description: 'Revenue, profit, or unit could not be converted to INR.',
        action: 'Excluded from financial charts and KPI totals until corrected.',
        evidence: {
          headers: ['Filing ID', 'FY', 'Unit', 'Revenue / Profit'],
          rows: invalidMoneyRecords.slice(0, 6).map(r => [r.id, r.fy || '—', String(r.unit ?? '—'), `${r.revenue} / ${r.profit}`])
        },
        relatedIds: invalidMoneyRecords.map(r => r.id)
      });
    }

    // Stage 3a: Deduplicate identical filing IDs
    const byId = new Map();
    normalized.forEach(rec => {
      if (!byId.has(rec.id)) byId.set(rec.id, []);
      byId.get(rec.id).push(rec);
    });

    const duplicatesFound = [];
    byId.forEach((group, id) => {
      if (group.length < 2) return;
      // Pick best canonical row: prefer ISO date format, then valid date, then earliest raw row
      const sorted = group.slice().sort((a, b) => {
        const aScore = (a.date.format === 'ISO' ? 2 : a.date.valid ? 1 : 0);
        const bScore = (b.date.format === 'ISO' ? 2 : b.date.valid ? 1 : 0);
        if (bScore !== aScore) return bScore - aScore;
        return a.rawIndex - b.rawIndex;
      });
      const canonical = sorted[0];
      const dupes = sorted.slice(1);
      dupes.forEach(dup => {
        const samePayload = dup.form === canonical.form
          && dup.fy === canonical.fy
          && dup.date.iso === canonical.date.iso
          && dup.revenueInr === canonical.revenueInr
          && dup.profitInr === canonical.profitInr;
        if (samePayload) {
          dup.status = 'duplicate';
          dup.duplicateOf = canonical.uid;
          dup.flags.push('Duplicate removed');
          duplicatesFound.push({ canonical: canonical, duplicate: dup });
        }
      });
    });

    if (duplicatesFound.length > 0) {
      issues.push({
        id: 'duplicates',
        severity: 'resolved',
        category: 'Deduplication',
        title: duplicatesFound.length === 1
          ? `Duplicate filing removed (${duplicatesFound[0].canonical.id})`
          : `${duplicatesFound.length} duplicate filings removed`,
        description: duplicatesFound.length === 1
          ? `Filing ${duplicatesFound[0].canonical.id} appeared twice with identical financial figures for FY ${duplicatesFound[0].canonical.fy} — once with date "${duplicatesFound[0].duplicate.date.raw}" and once as "${duplicatesFound[0].canonical.date.raw}".`
          : 'Multiple rows shared the same filing ID, date, and figures after normalizing date formats.',
        action: 'Kept the standard ISO-dated copy as authoritative and excluded duplicates from all totals and counts. Both raw rows remain visible in the ledger.',
        evidence: {
          headers: ['Filing ID', 'FY', 'Raw Date', 'Status'],
          rows: duplicatesFound.slice(0, 6).flatMap(d => [
            [d.duplicate.id, d.duplicate.fy || '—', d.duplicate.date.raw || '—', 'Excluded (dup)'],
            [d.canonical.id, d.canonical.fy || '—', d.canonical.date.raw || '—', 'Kept (ISO)']
          ])
        },
        relatedIds: Array.from(new Set(duplicatesFound.map(d => d.canonical.id)))
      });
    }

    if (nonIsoRecords.length > 0) {
      issues.push({
        id: 'date-formats',
        severity: 'resolved',
        category: 'Formatting',
        title: nonIsoRecords.length === 1
          ? `Mixed date format standardized (${nonIsoRecords[0].id})`
          : `${nonIsoRecords.length} non-ISO dates standardized`,
        description: `Some dates used Indian DD/MM/YYYY format instead of ISO YYYY-MM-DD (which JavaScript's default date parser misreads as invalid or MM/DD/YYYY).`,
        action: 'Parsed explicitly as DD/MM/YYYY and normalized to ISO YYYY-MM-DD before deduplicating and sorting.',
        evidence: {
          headers: ['Filing ID', 'Form', 'Raw Input', 'Standardized'],
          rows: nonIsoRecords.slice(0, 6).map(r => [r.id, r.form, r.rawDate, r.iso])
        },
        relatedIds: nonIsoRecords.map(r => r.id)
      });
    }

    if (rawUnitsSeen.size > 1) {
      const order = ['rupees', 'lakhs', 'crores'];
      const list = order.filter(u => rawUnitsSeen.has(u));
      const unitExamples = list.map(u => {
        const sample = normalized.find(r => r.status === 'active' && r.category === 'Accounts' && r.unitNormalized === u);
        return sample ? [sample.id, sample.fy || '—', u, `${sample.raw.revenue} → ${formatINR(sample.revenueInr, 'auto')}`] : null;
      }).filter(Boolean);

      issues.push({
        id: 'mixed-units',
        severity: 'resolved',
        category: 'Units',
        title: `Mixed currency units normalized (${list.join(', ')})`,
        description: `Accounts filings switched reporting units across years (${list.join(', ')}). Plotting raw numbers directly would distort trends by 100× to 1,00,000×.`,
        action: 'Converted every amount into exact INR internally and formatted consistently across charts and tables. Switch between Auto, ₹ L, and ₹ Cr anytime.',
        evidence: {
          headers: ['Sample ID', 'FY', 'Filed Unit', 'Normalized'],
          rows: unitExamples
        },
        relatedIds: unitExamples.map(e => e[0])
      });
    }

    const activeRecords = normalized.filter(r => r.status === 'active');

    // Stage 3b: Resolve revised Accounts filings per financial year
    const accountsByFY = new Map();
    activeRecords.forEach(rec => {
      if (rec.category === 'Accounts' && rec.fy && rec.revenueInr !== null) {
        if (!accountsByFY.has(rec.fy)) accountsByFY.set(rec.fy, []);
        accountsByFY.get(rec.fy).push(rec);
      }
    });

    const revisionsFound = [];
    const authoritativeAccounts = [];

    const sortedFYs = Array.from(accountsByFY.keys()).sort((a, b) => (fyStartYear(a) || 0) - (fyStartYear(b) || 0));
    sortedFYs.forEach(fy => {
      const group = accountsByFY.get(fy);
      if (group.length === 1) {
        authoritativeAccounts.push(group[0]);
        return;
      }
      // Prefer explicitly Revised, then latest valid filing date, then highest numeric ID
      const ranked = group.slice().sort((a, b) => {
        if (a.isRevised !== b.isRevised) return b.isRevised ? 1 : -1;
        if ((a.date.timestamp || 0) !== (b.date.timestamp || 0)) return (b.date.timestamp || 0) - (a.date.timestamp || 0);
        return (b.numericId || 0) - (a.numericId || 0);
      });
      const winner = ranked[0];
      const superseded = ranked.slice(1);
      superseded.forEach(old => {
        old.status = 'superseded';
        old.supersededBy = winner.id;
        old.flags.push(`Superseded by ${winner.id}`);
        revisionsFound.push({ fy: fy, oldRec: old, newRec: winner });
      });
      if (!winner.flags.includes('Revised')) winner.flags.push('Latest version');
      winner.replaces = superseded.map(s => s.id);
      authoritativeAccounts.push(winner);
    });

    if (revisionsFound.length > 0) {
      revisionsFound.forEach(rev => {
        const revDelta = rev.newRec.revenueInr - rev.oldRec.revenueInr;
        const profDelta = rev.newRec.profitInr - rev.oldRec.profitInr;
        const fmtDelta = v => `${v >= 0 ? '+' : ''}${formatINR(v, 'lakhs')}`;
        issues.push({
          id: `revision-${rev.fy}`,
          severity: 'resolved',
          category: 'Revisions',
          title: `Revised accounts superseded original for FY ${rev.fy}`,
          description: `${rev.newRec.id} (filed ${formatDateDisplay(rev.newRec.date.iso)}${rev.newRec.note ? `, "${rev.newRec.note}"` : ''}) replaced the earlier filing ${rev.oldRec.id} (filed ${formatDateDisplay(rev.oldRec.date.iso)}). Revenue adjusted by ${fmtDelta(revDelta)} and profit by ${fmtDelta(profDelta)}.`,
          action: `Used ${rev.newRec.id} as the authoritative figure for FY ${rev.fy} and kept ${rev.oldRec.id} as superseded audit history so nothing is double-counted.`,
          evidence: {
            headers: ['Filing ID', 'Filed', 'Revenue', 'Profit'],
            rows: [
              [rev.oldRec.id + ' (orig)', rev.oldRec.date.iso || '—', formatINR(rev.oldRec.revenueInr, 'lakhs'), formatINR(rev.oldRec.profitInr, 'lakhs')],
              [rev.newRec.id + ' (rev)', rev.newRec.date.iso || '—', formatINR(rev.newRec.revenueInr, 'lakhs'), formatINR(rev.newRec.profitInr, 'lakhs')]
            ]
          },
          relatedIds: [rev.oldRec.id, rev.newRec.id]
        });
      });
    }

    // Stage 4: Detect ~100x unit-label anomalies (e.g., S1239 labeled lakhs when clearly crores)
    const unitAnomalies = [];
    for (let i = 0; i < authoritativeAccounts.length; i++) {
      const cur = authoritativeAccounts[i];
      if (cur.unitNormalized !== 'lakhs' || cur.revenueInr <= 0) continue;

      const prev = i > 0 ? authoritativeAccounts[i - 1] : null;
      const next = i < authoritativeAccounts.length - 1 ? authoritativeAccounts[i + 1] : null;
      const neighbors = [prev, next].filter(n => n && n.revenueInr > 0);
      if (!neighbors.length) continue;

      const scaledRev = cur.revenueInr * 100; // if mistakenly labeled lakhs instead of crores
      const ratioToPrev = prev && prev.revenueInr > 0 ? cur.revenueInr / prev.revenueInr : null;
      const ratioToNext = next && next.revenueInr > 0 ? next.revenueInr / cur.revenueInr : null;

      const looks100xSmall = (prev && next)
        ? (ratioToPrev < 0.08 && ratioToNext > 15 && scaledRev >= prev.revenueInr * 0.6 && scaledRev <= next.revenueInr * 1.4)
        : (prev && ratioToPrev < 0.08 && scaledRev >= prev.revenueInr * 0.6 && scaledRev <= prev.revenueInr * 2.5);

      if (looks100xSmall) {
        const curMargin = cur.profitInr / cur.revenueInr;
        const neighborMargins = neighbors.map(n => n.profitInr / n.revenueInr);
        const avgNeighborMargin = neighborMargins.reduce((a, b) => a + b, 0) / neighborMargins.length;
        const marginConsistent = Math.abs(curMargin - avgNeighborMargin) < 0.05;

        cur.suspectedUnit = 'crores';
        cur.suspectedFactor = 100;
        cur.unitAnomalyNote = `Filed as "${cur.raw.unit}" (${formatRawAmount(cur.raw.revenue, cur.unitNormalized)}), but scaling ×100 to crores (${formatINR(scaledRev, 'crores')}) restores a smooth revenue curve and preserves a ${(curMargin * 100).toFixed(1)}% margin.`;
        cur.flags.push('Likely unit error');

        if (applyUnitCorrection) {
          cur.revenueInrEffective = cur.revenueInr * 100;
          cur.profitInrEffective = cur.profitInr * 100;
        }

        unitAnomalies.push({
          rec: cur,
          prev: prev,
          next: next,
          margin: curMargin,
          neighborMargins: neighborMargins,
          marginConsistent: marginConsistent
        });
      }
    }

    unitAnomalies.forEach(ua => {
      const r = ua.rec;
      const rows = [];
      if (ua.prev) {
        rows.push([`FY ${ua.prev.fy}`, formatINR(ua.prev.revenueInr, 'auto'), `${((ua.prev.profitInr / ua.prev.revenueInr) * 100).toFixed(1)}%`, ua.prev.id]);
      }
      rows.push([`FY ${r.fy} (raw)`, formatINR(r.revenueInr, 'auto'), `${(ua.margin * 100).toFixed(1)}%`, r.id + ' *']);
      rows.push([`FY ${r.fy} (if Cr)`, formatINR(r.revenueInr * 100, 'auto'), `${(ua.margin * 100).toFixed(1)}%`, '×100']);
      if (ua.next) {
        rows.push([`FY ${ua.next.fy}`, formatINR(ua.next.revenueInr, 'auto'), `${((ua.next.profitInr / ua.next.revenueInr) * 100).toFixed(1)}%`, ua.next.id]);
      }

      issues.push({
        id: `unit-anomaly-${r.id}`,
        severity: 'critical',
        category: 'Unit anomaly',
        title: `Likely wrong unit label in FY ${r.fy} (${r.id}: lakhs → crores?)`,
        description: `Filing ${r.id} reports revenue of ${r.raw.revenue} and profit of ${r.raw.profit} labeled "${r.raw.unit}", implying a dramatic 98%+ crash followed by a 100× rebound. ${ua.marginConsistent ? `Crucially, its profit margin (${(ua.margin * 100).toFixed(1)}%) sits right in line with neighboring years — strong evidence that the true unit is crores, not lakhs.` : 'Its scale is ~100× off from adjacent years.'}`,
        action: applyUnitCorrection
          ? `Showing the likely-corrected figure (${formatINR(r.revenueInr * 100, 'crores')} rev, ${formatINR(r.profitInr * 100, 'crores')} profit) with a striped marker and flag. Toggle off to view the raw as-filed numbers.`
          : `Currently showing the raw as-filed figure (${formatINR(r.revenueInr, 'lakhs')}). Turn on "Show corrected units" to see the normalized trajectory.`,
        evidence: {
          headers: ['Period', 'Revenue', 'Margin', 'Ref'],
          rows: rows
        },
        hasUnitToggle: true,
        relatedIds: [r.id]
      });
    });

    // Stage 5: Chronology conflicts & ID sequence checks
    const loans = [];
    const loanRegEvents = activeRecords.filter(r => /loan registered/i.test(r.form));
    const loanRepayEvents = activeRecords.filter(r => /loan repaid/i.test(r.form));

    const matchedRepayUids = new Set();
    loanRegEvents.forEach(reg => {
      const match = loanRepayEvents.find(rep =>
        !matchedRepayUids.has(rep.uid)
        && String(rep.raw.lender || '').toLowerCase() === String(reg.raw.lender || '').toLowerCase()
        && Number(rep.raw.amount_inr) === Number(reg.raw.amount_inr)
      );
      if (match) matchedRepayUids.add(match.uid);

      const chronologyConflict = match && reg.date.valid && match.date.valid
        && match.date.timestamp < reg.date.timestamp;

      let sequenceWindow = null;
      if (chronologyConflict && match.numericId !== null) {
        const dated = activeRecords.filter(r => r.date.valid && r.numericId !== null && r.uid !== match.uid);
        const before = dated.filter(r => r.numericId < match.numericId).sort((a, b) => b.numericId - a.numericId)[0];
        const after = dated.filter(r => r.numericId > match.numericId).sort((a, b) => a.numericId - b.numericId)[0];
        if (before || after) {
          sequenceWindow = {
            before: before ? { id: before.id, iso: before.date.iso } : null,
            after: after ? { id: after.id, iso: after.date.iso } : null
          };
        }
        match.flags.push('Date conflict');
        match.conflictNote = `Dated ${match.date.iso}, before loan ${reg.id} was registered (${reg.date.iso}).`;
        reg.flags.push('Related date conflict');

        const windowText = sequenceWindow && sequenceWindow.before && sequenceWindow.after
          ? `Based on filing ID order, ${match.id} sits between ${sequenceWindow.before.id} (${formatDateDisplay(sequenceWindow.before.iso)}) and ${sequenceWindow.after.id} (${formatDateDisplay(sequenceWindow.after.iso)}) — pointing to a likely wrong year in the source date.`
          : '';

        issues.push({
          id: `loan-chronology-${match.id}`,
          severity: 'critical',
          category: 'Chronology',
          title: `Loan repaid before it was registered (${match.id} vs ${reg.id})`,
          description: `Loan repayment ${match.id} for ${reg.raw.lender || 'lender'} (${formatINR(Number(reg.raw.amount_inr), 'crores')}) is dated ${formatDateDisplay(match.date.iso)}, which is before the same loan was registered in ${reg.id} on ${formatDateDisplay(reg.date.iso)}. ${windowText}`,
          action: 'Kept the original recorded date intact (never guessing/overwriting an official MCA date), flagged both records, and highlighted the filing-ID sequence clue for manual verification.',
          evidence: {
            headers: ['Filing ID', 'Event', 'Recorded Date', 'Check'],
            rows: [
              [reg.id, 'Loan registered', reg.date.iso || '—', 'Valid'],
              [match.id, 'Loan repaid', match.date.iso || '—', 'Before reg!'],
              ...(sequenceWindow && sequenceWindow.before && sequenceWindow.after ? [
                [`${sequenceWindow.before.id}..${sequenceWindow.after.id}`, 'ID neighbors', `${sequenceWindow.before.iso} → ${sequenceWindow.after.iso}`, 'Likely window']
              ] : [])
            ]
          },
          relatedIds: [reg.id, match.id]
        });
      }

      loans.push({
        lender: reg.raw.lender || 'Unspecified lender',
        amountInr: Number(reg.raw.amount_inr) || 0,
        registeredDate: reg.date.iso,
        registeredId: reg.id,
        repaidDate: match ? match.date.iso : null,
        repaidId: match ? match.id : null,
        chronologyConflict: Boolean(chronologyConflict),
        sequenceWindow: sequenceWindow
      });
    });

    // Check director left before joined
    const dirJoins = activeRecords.filter(r => /director joined/i.test(r.form));
    const dirLeaves = activeRecords.filter(r => /director left/i.test(r.form));
    dirLeaves.forEach(lv => {
      const join = dirJoins.find(j => String(j.raw.name || '').toLowerCase() === String(lv.raw.name || '').toLowerCase());
      if (join && lv.date.valid && join.date.valid && lv.date.timestamp < join.date.timestamp) {
        lv.flags.push('Date conflict');
        issues.push({
          id: `director-chronology-${lv.id}`,
          severity: 'critical',
          category: 'Chronology',
          title: `Director exit recorded before appointment (${lv.raw.name})`,
          description: `${lv.id} records ${lv.raw.name} leaving on ${formatDateDisplay(lv.date.iso)}, before joining on ${formatDateDisplay(join.date.iso)}.`,
          action: 'Flagged for manual verification without altering source dates.',
          evidence: null,
          relatedIds: [join.id, lv.id]
        });
      }
    });

    // Stage 5b: Filing gaps (missing Accounts FYs + missing Annual Returns)
    const missingAccountFYs = [];
    if (authoritativeAccounts.length >= 2) {
      const firstFY = fyStartYear(authoritativeAccounts[0].fy);
      const lastFY = fyStartYear(authoritativeAccounts[authoritativeAccounts.length - 1].fy);
      const presentSet = new Set(authoritativeAccounts.map(a => a.fy));
      for (let y = firstFY; y <= lastFY; y++) {
        const fy = makeFY(y);
        if (!presentSet.has(fy)) missingAccountFYs.push(fy);
      }
    }

    if (missingAccountFYs.length > 0) {
      missingAccountFYs.forEach(fy => {
        const sameYearEvents = activeRecords.filter(r => r.fy === fy && r.category !== 'Accounts');
        const eventNote = sameYearEvents.length > 0
          ? ` However, ${sameYearEvents.length} other filing${sameYearEvents.length > 1 ? 's were' : ' was'} recorded during FY ${fy} (${sameYearEvents.map(e => `${e.form}${e.raw.name ? ': ' + e.raw.name : ''}`).join('; ')}).`
          : '';
        issues.push({
          id: `missing-fy-${fy}`,
          severity: 'warning',
          category: 'Missing filing',
          title: `Missing Accounts filing for FY ${fy}`,
          description: `No financial statements (Accounts) were found for FY ${fy} between the preceding and following years.${eventNote}`,
          action: 'Left a clear gap in the revenue chart and added a dashed "Missing Accounts" chapter in the timeline — never interpolated or guessed numbers.',
          evidence: sameYearEvents.length ? {
            headers: ['Filing ID', 'Event in FY ' + fy, 'Date'],
            rows: sameYearEvents.slice(0, 5).map(e => [e.id, e.form + (e.raw.name ? ' — ' + e.raw.name : ''), e.date.iso || '—'])
          } : null,
          relatedIds: sameYearEvents.map(e => e.id)
        });
      });
    }

    // Annual returns completeness check
    const arFYs = new Set(activeRecords.filter(r => r.category === 'Annual Return' && r.fy).map(r => r.fy));
    const allExpectedFYs = [];
    if (authoritativeAccounts.length >= 1) {
      const firstFY = fyStartYear(authoritativeAccounts[0].fy);
      const lastFY = fyStartYear(authoritativeAccounts[authoritativeAccounts.length - 1].fy);
      for (let y = firstFY; y <= lastFY; y++) allExpectedFYs.push(makeFY(y));
    }
    const missingARFYs = allExpectedFYs.filter(fy => !arFYs.has(fy));
    if (allExpectedFYs.length > 0 && missingARFYs.length > 0 && missingARFYs.length < allExpectedFYs.length) {
      issues.push({
        id: 'missing-annual-returns',
        severity: 'info',
        category: 'Completeness',
        title: `Annual returns absent for ${missingARFYs.length} of ${allExpectedFYs.length} financial years`,
        description: `Shareholder counts are only reported in Annual Return filings for ${Array.from(arFYs).sort().join(', ')}. No Annual Return rows appear for: ${missingARFYs.join(', ')}.`,
        action: 'Shown as an informational completeness note so reviewers know shareholder changes between snapshots are unobserved.',
        evidence: null,
        relatedIds: []
      });
    }

    // Extended/late Accounts filing timing check (standard Indian deadline ~Oct 30 following FY end)
    const lateAccounts = [];
    authoritativeAccounts.forEach(acc => {
      const sy = fyStartYear(acc.fy);
      if (!sy || !acc.date.valid) return;
      const standardDeadline = Date.UTC(sy + 1, 9, 30); // Oct 30
      const daysLate = Math.round((acc.date.timestamp - standardDeadline) / 86400000);
      if (daysLate > 20) {
        lateAccounts.push({
          rec: acc,
          daysLate: daysLate,
          isCovidFY: acc.fy === '2019-20' || acc.fy === '2020-21'
        });
        if (!acc.isRevised) acc.flags.push('Filed after Oct');
      }
    });

    if (lateAccounts.length > 0) {
      issues.push({
        id: 'filing-timing',
        severity: 'info',
        category: 'Timing',
        title: `${lateAccounts.length} Accounts filing${lateAccounts.length > 1 ? 's were' : ' was'} submitted after October`,
        description: lateAccounts.map(l => {
          if (l.rec.isRevised) return `${l.rec.id} (FY ${l.rec.fy}) was a revised filing submitted on ${formatDateDisplay(l.rec.date.iso)}.`;
          if (l.isCovidFY) return `${l.rec.id} (FY ${l.rec.fy}) was filed on ${formatDateDisplay(l.rec.date.iso)} (${l.daysLate} days past typical Oct 30 deadline — note MCA extended COVID-era deadlines in FY 2019–20).`;
          return `${l.rec.id} (FY ${l.rec.fy}) was filed on ${formatDateDisplay(l.rec.date.iso)} (${l.daysLate} days after Oct 30).`;
        }).join(' '),
        action: 'Noted for compliance context without penalizing financial metrics.',
        evidence: {
          headers: ['Filing ID', 'FY', 'Filed Date', 'Context'],
          rows: lateAccounts.slice(0, 6).map(l => [
            l.rec.id,
            l.rec.fy,
            l.rec.date.iso,
            l.rec.isRevised ? 'Revised' : (l.isCovidFY ? 'COVID-era ext.' : `+${l.daysLate}d past Oct 30`)
          ])
        },
        relatedIds: lateAccounts.map(l => l.rec.id)
      });
    }

    // Directors roster
    const directorMap = new Map();
    const sortedChrono = activeRecords.slice().sort((a, b) => (a.date.timestamp || 0) - (b.date.timestamp || 0));
    sortedChrono.forEach(r => {
      if (/incorporat/i.test(r.form) && Array.isArray(r.raw.directors)) {
        r.raw.directors.forEach(name => {
          directorMap.set(name, { name: name, joined: r.date.iso, left: null, status: 'active', isFounder: true });
        });
      }
      if (/director joined/i.test(r.form) && r.raw.name) {
        directorMap.set(r.raw.name, { name: r.raw.name, joined: r.date.iso, left: null, status: 'active', isFounder: false });
      }
      if (/director left/i.test(r.form) && r.raw.name) {
        const existing = directorMap.get(r.raw.name) || { name: r.raw.name, joined: null, left: null, status: 'former', isFounder: false };
        existing.left = r.date.iso;
        existing.status = 'former';
        directorMap.set(r.raw.name, existing);
      }
    });
    const directors = Array.from(directorMap.values());

    // Capital & equity events
    const incorporation = activeRecords.find(r => /incorporat/i.test(r.form)) || null;
    const shareAllotments = activeRecords.filter(r => /share allotment/i.test(r.form)).map(r => {
      const shares = Number(r.raw.shares) || 0;
      const raisedInr = Number(r.raw.raised_inr) || 0;
      return {
        id: r.id,
        date: r.date.iso,
        shares: shares,
        raisedInr: raisedInr,
        pricePerShare: shares > 0 ? raisedInr / shares : null
      };
    });
    const annualReturns = activeRecords
      .filter(r => r.category === 'Annual Return' && r.raw.shareholders !== undefined)
      .sort((a, b) => (fyStartYear(a.fy) || 0) - (fyStartYear(b.fy) || 0))
      .map(r => ({ id: r.id, fy: r.fy, shareholders: Number(r.raw.shareholders) }));

    // Build chart series (explicit gap slots for missing FYs!)
    const chartSeries = [];
    if (authoritativeAccounts.length > 0) {
      const firstY = fyStartYear(authoritativeAccounts[0].fy);
      const lastY = fyStartYear(authoritativeAccounts[authoritativeAccounts.length - 1].fy);
      const accMap = new Map(authoritativeAccounts.map(a => [a.fy, a]));
      let prevEffectiveRev = null;

      for (let y = firstY; y <= lastY; y++) {
        const fy = makeFY(y);
        const acc = accMap.get(fy);
        if (!acc) {
          chartSeries.push({ fy: fy, missing: true, shortLabel: fy });
          prevEffectiveRev = null;
          continue;
        }
        const rev = acc.revenueInrEffective;
        const prof = acc.profitInrEffective;
        const margin = rev > 0 ? (prof / rev) * 100 : null;
        const yoy = (prevEffectiveRev && prevEffectiveRev > 0)
          ? ((rev - prevEffectiveRev) / prevEffectiveRev) * 100
          : null;

        chartSeries.push({
          fy: fy,
          shortLabel: fy,
          missing: false,
          id: acc.id,
          filedIso: acc.date.iso,
          revenueInr: rev,
          profitInr: prof,
          rawRevenueInr: acc.revenueInr,
          rawProfitInr: acc.profitInr,
          rawUnit: acc.unitNormalized,
          rawRevenueVal: acc.raw.revenue,
          rawProfitVal: acc.raw.profit,
          marginPct: margin,
          yoyPct: yoy,
          isLoss: prof < 0,
          isRevised: Boolean(acc.replaces && acc.replaces.length),
          replaces: acc.replaces || [],
          suspectedUnit: acc.suspectedUnit,
          unitCorrectedApplied: Boolean(acc.suspectedUnit && applyUnitCorrection)
        });
        prevEffectiveRev = rev;
      }
    }

    // Build year-by-year timeline chapters
    const allFYSet = new Set();
    normalized.forEach(r => { if (r.fy) allFYSet.add(r.fy); });
    missingAccountFYs.forEach(fy => allFYSet.add(fy));

    const timelineFYs = Array.from(allFYSet).sort((a, b) => (fyStartYear(a) || 0) - (fyStartYear(b) || 0));
    const chartMap = new Map(chartSeries.map(c => [c.fy, c]));

    const timeline = timelineFYs.map(fy => {
      const fyRecords = normalized.filter(r => r.fy === fy);
      const activeFyRecs = fyRecords.filter(r => r.status === 'active');
      const accPoint = chartMap.get(fy) || null;
      const isMissingAccounts = !accPoint || accPoint.missing;

      const hasBoardEvent = activeFyRecs.some(r => /incorporat|director/i.test(r.form));
      const hasFundingEvent = activeFyRecs.some(r => /share|loan/i.test(r.form));
      const hasDataIssue = fyRecords.some(r =>
        r.status !== 'active'
        || r.flags.length > 0
      ) || isMissingAccounts;

      // Determine headline & story paragraph
      const badges = [];
      let headline = `FY ${fy} overview`;
      const sentences = [];
      let tone = 'normal';

      const incRec = activeFyRecs.find(r => /incorporat/i.test(r.form));
      const allotRec = activeFyRecs.find(r => /share allotment/i.test(r.form));
      const loanReg = activeFyRecs.find(r => /loan registered/i.test(r.form));
      const loanRep = activeFyRecs.find(r => /loan repaid/i.test(r.form));
      const dirJoin = activeFyRecs.filter(r => /director joined/i.test(r.form));
      const dirLeave = activeFyRecs.filter(r => /director left/i.test(r.form));
      const arRec = activeFyRecs.find(r => r.category === 'Annual Return');
      const dupInFY = fyRecords.some(r => r.status === 'duplicate');
      const revInFY = accPoint && accPoint.isRevised;

      if (incRec) {
        badges.push({ text: 'Founded', tone: 'info' });
      }
      if (isMissingAccounts) {
        badges.push({ text: 'Accounts missing', tone: 'warning' });
        tone = 'missing';
      }
      if (accPoint && !accPoint.missing && accPoint.suspectedUnit) {
        badges.push({ text: applyUnitCorrection ? 'Unit corrected*' : 'Suspect unit', tone: 'critical' });
        tone = 'warning';
      }
      if (accPoint && !accPoint.missing && accPoint.isLoss && tone === 'normal') {
        badges.push({ text: 'Net loss', tone: 'critical' });
        tone = 'loss';
      }
      if (revInFY) badges.push({ text: 'Revised filing', tone: 'resolved' });
      if (dupInFY) badges.push({ text: 'Dup removed', tone: 'resolved' });
      if (loanRep && loanRep.conflictNote) {
        badges.push({ text: 'Date conflict', tone: 'critical' });
        tone = 'warning';
      }

      // Headline synthesis
      if (incRec) {
        headline = 'Company incorporated & first year filed';
      } else if (isMissingAccounts) {
        headline = (dirJoin.length || dirLeave.length)
          ? 'Board changed, but financial statements are missing'
          : 'No financial statements on record';
      } else if (accPoint && accPoint.suspectedUnit && !applyUnitCorrection) {
        headline = 'Likely unit error makes revenue appear collapsed';
      } else if (accPoint && accPoint.suspectedUnit && applyUnitCorrection) {
        headline = 'Strong growth continues (unit label flagged*)';
      } else if (accPoint && accPoint.isLoss && accPoint.yoyPct !== null && accPoint.yoyPct < 0) {
        headline = 'Slight revenue dip and swing to loss';
      } else if (accPoint && !accPoint.isLoss && fy === timelineFYs[timelineFYs.length - 1]) {
        headline = `Reached ${formatINR(accPoint.revenueInr, 'auto')} revenue`;
      } else if (revInFY) {
        headline = 'Strong rebound with a revised accounts filing';
      } else if (allotRec) {
        headline = 'Raised equity and doubled revenue';
      } else if (accPoint && !accPoint.isLoss && accPoint.yoyPct !== null && accPoint.yoyPct > 100) {
        headline = 'Breakout growth and turned profitable';
      } else if (accPoint && accPoint.rawUnit === 'crores') {
        headline = `Scaled past ${formatINR(accPoint.revenueInr, 'crores')} revenue`;
      } else if (accPoint) {
        headline = `Revenue ${accPoint.yoyPct >= 0 ? 'grew' : 'changed'} to ${formatINR(accPoint.revenueInr, 'auto')}`;
      }

      // Story sentences
      if (incRec) {
        const dirs = Array.isArray(incRec.raw.directors) ? incRec.raw.directors.join(' and ') : 'founding directors';
        sentences.push(`Incorporated on ${formatDateDisplay(incRec.date.iso)} with ${dirs} and ${formatINR(Number(incRec.raw.capital_inr), 'auto')} initial capital.`);
      }
      if (accPoint && !accPoint.missing) {
        const revStr = formatINR(accPoint.revenueInr, 'auto');
        const profStr = formatINR(Math.abs(accPoint.profitInr), 'auto');
        const marginStr = accPoint.marginPct !== null ? `${accPoint.marginPct.toFixed(1)}% margin` : '';
        if (accPoint.yoyPct !== null && !accPoint.suspectedUnit) {
          const dir = accPoint.yoyPct >= 0 ? 'up' : 'down';
          sentences.push(`Revenue came in at ${revStr} (${dir} ${Math.abs(accPoint.yoyPct).toFixed(1)}% YoY) with a ${accPoint.isLoss ? 'net loss of ' : 'net profit of '}${profStr}${marginStr ? ` (${marginStr})` : ''}.`);
        } else if (accPoint.suspectedUnit) {
          if (applyUnitCorrection) {
            sentences.push(`Assuming the true unit is crores (flagged from "lakhs"), revenue reached ${revStr} with ${profStr} profit (${marginStr}) — keeping margins steady with adjacent years. Toggle off corrected units to inspect the raw ${formatINR(accPoint.rawRevenueInr, 'lakhs')} filing.`);
          } else {
            sentences.push(`As filed in "${accPoint.rawUnit}", revenue shows ${revStr} and profit ${profStr} (${marginStr}) — likely a 100× unit-label typo rather than an operational collapse.`);
          }
        } else {
          sentences.push(`Posted ${revStr} in revenue and a ${accPoint.isLoss ? 'net loss of ' : 'net profit of '}${profStr}${marginStr ? ` (${marginStr})` : ''}.`);
        }
        if (accPoint.rawUnit === 'rupees') {
          sentences.push('Source figures were filed in rupees and normalized automatically.');
        } else if (accPoint.rawUnit === 'crores') {
          sentences.push('Source figures switched to crores this year and were normalized automatically.');
        }
        if (revInFY) {
          sentences.push(`Accounts were revised (${accPoint.id} replaced ${accPoint.replaces.join(', ')}).`);
        }
      } else if (isMissingAccounts) {
        sentences.push(`No Accounts filing exists for FY ${fy}. Numbers are intentionally left blank rather than guessed.`);
      }

      if (allotRec) {
        const raised = Number(allotRec.raw.raised_inr) || 0;
        const sh = Number(allotRec.raw.shares) || 0;
        const pps = sh > 0 ? Math.round(raised / sh) : null;
        sentences.push(`Issued ${sh.toLocaleString('en-IN')} shares on ${formatDateDisplay(allotRec.date.iso)} raising ${formatINR(raised, 'auto')}${pps ? ` (₹${pps}/share)` : ''}.`);
      }
      if (loanReg) {
        sentences.push(`Registered a ${formatINR(Number(loanReg.raw.amount_inr), 'auto')} loan with ${loanReg.raw.lender || 'a lender'} on ${formatDateDisplay(loanReg.date.iso)}.`);
      }
      if (loanRep) {
        if (loanRep.conflictNote) {
          sentences.push(`Flagged anomaly: repayment filing ${loanRep.id} (${formatINR(Number(loanRep.raw.amount_inr), 'auto')}) carries date ${formatDateDisplay(loanRep.date.iso)} — earlier than the loan's registration date.`);
        } else {
          sentences.push(`Repaid ${formatINR(Number(loanRep.raw.amount_inr), 'auto')} loan to ${loanRep.raw.lender || 'lender'} on ${formatDateDisplay(loanRep.date.iso)}.`);
        }
      }
      if (dirLeave.length && dirJoin.length) {
        sentences.push(`Board transition on ${formatDateDisplay(dirLeave[0].date.iso)}: ${dirLeave.map(d => d.raw.name).join(', ')} stepped down and ${dirJoin.map(d => d.raw.name).join(', ')} joined.`);
      } else {
        if (dirLeave.length) sentences.push(`${dirLeave.map(d => d.raw.name).join(', ')} stepped down as director.`);
        if (dirJoin.length) sentences.push(`${dirJoin.map(d => d.raw.name).join(', ')} joined the board.`);
      }
      if (arRec && arRec.raw.shareholders !== undefined) {
        sentences.push(`Annual return reported ${arRec.raw.shareholders} shareholder${Number(arRec.raw.shareholders) === 1 ? '' : 's'}.`);
      }

      return {
        fy: fy,
        startYear: fyStartYear(fy) || 0,
        headline: headline,
        story: sentences.join(' '),
        badges: badges,
        tone: tone,
        isMissingAccounts: isMissingAccounts,
        hasBoardEvent: hasBoardEvent,
        hasFundingEvent: hasFundingEvent,
        hasDataIssue: hasDataIssue,
        metrics: accPoint && !accPoint.missing ? {
          revenueInr: accPoint.revenueInr,
          profitInr: accPoint.profitInr,
          marginPct: accPoint.marginPct,
          yoyPct: accPoint.yoyPct,
          isLoss: accPoint.isLoss,
          isUnitFlagged: Boolean(accPoint.suspectedUnit)
        } : null,
        filings: fyRecords.sort((a, b) => (a.date.timestamp || 0) - (b.date.timestamp || 0))
      };
    });

    // Headline KPIs & Executive Summary
    const validSeries = chartSeries.filter(c => !c.missing);
    const firstAcc = validSeries[0] || null;
    const latestAcc = validSeries[validSeries.length - 1] || null;
    const prevAcc = validSeries.length >= 2 ? validSeries[validSeries.length - 2] : null;
    const spanYears = (firstAcc && latestAcc)
      ? Math.max(1, fyStartYear(latestAcc.fy) - fyStartYear(firstAcc.fy))
      : 0;
    const revMultiple = (firstAcc && latestAcc && firstAcc.revenueInr > 0)
      ? latestAcc.revenueInr / firstAcc.revenueInr
      : null;
    const cagrPct = (firstAcc && latestAcc && firstAcc.revenueInr > 0 && latestAcc.revenueInr > 0 && spanYears > 0)
      ? (Math.pow(latestAcc.revenueInr / firstAcc.revenueInr, 1 / spanYears) - 1) * 100
      : null;

    const peakProfitYear = validSeries.slice().sort((a, b) => b.profitInr - a.profitInr)[0] || null;
    const lossYears = validSeries.filter(c => c.isLoss);
    const positiveMargins = validSeries.filter(c => !c.isLoss && c.marginPct !== null).map(c => c.marginPct);
    const medianMargin = positiveMargins.length ? median(positiveMargins) : null;

    const issueCounts = {
      total: issues.length,
      critical: issues.filter(i => i.severity === 'critical').length,
      warning: issues.filter(i => i.severity === 'warning').length,
      resolved: issues.filter(i => i.severity === 'resolved').length,
      info: issues.filter(i => i.severity === 'info').length
    };

    // Sort issues by severity
    const sevRank = { critical: 0, warning: 1, resolved: 2, info: 3 };
    issues.sort((a, b) => (sevRank[a.severity] ?? 9) - (sevRank[b.severity] ?? 9));

    // Plain-English executive summary
    let summaryHtml = '';
    if (firstAcc && latestAcc) {
      const incDate = incorporation && incorporation.date.valid ? formatDateDisplay(incorporation.date.iso) : null;
      const capText = incorporation && incorporation.raw.capital_inr ? formatINR(Number(incorporation.raw.capital_inr), 'auto') : null;
      const parts = [];
      if (incDate && capText) {
        parts.push(`Incorporated on <strong>${incDate}</strong> with ${capText} initial capital, <strong>${escapeHtml(parsed.company)}</strong> grew revenue from <strong>${formatINR(firstAcc.revenueInr, 'auto')}</strong> (${firstAcc.fy}) to <strong>${formatINR(latestAcc.revenueInr, 'auto')}</strong> (${latestAcc.fy})${revMultiple ? ` — a <strong>${revMultiple >= 10 ? revMultiple.toFixed(0) : revMultiple.toFixed(1)}×</strong> jump` : ''}.`);
      } else {
        parts.push(`<strong>${escapeHtml(parsed.company)}</strong> moved from <strong>${formatINR(firstAcc.revenueInr, 'auto')}</strong> revenue (${firstAcc.fy}) to <strong>${formatINR(latestAcc.revenueInr, 'auto')}</strong> (${latestAcc.fy}).`);
      }
      if (latestAcc.isLoss) {
        parts.push(`In its latest filing it reported a net loss of <strong>${formatINR(Math.abs(latestAcc.profitInr), 'auto')}</strong>.`);
      } else {
        parts.push(`Latest net profit reached <strong>${formatINR(latestAcc.profitInr, 'auto')}</strong> (${latestAcc.marginPct.toFixed(1)}% margin)${lossYears.length ? `, after posting losses only in ${lossYears.map(l => 'FY ' + l.fy).join(' and ')}` : ''}.`);
      }
      const caveats = [];
      if (missingAccountFYs.length) caveats.push(`${missingAccountFYs.length} missing year (${missingAccountFYs.join(', ')})`);
      if (unitAnomalies.length) caveats.push(`a likely unit-label error in FY ${unitAnomalies[0].rec.fy}`);
      if (issues.some(i => i.category === 'Chronology')) caveats.push(`a loan date conflict`);
      if (caveats.length) {
        parts.push(`Before trusting the headline trend, review ${caveats.join(', ')} flagged below.`);
      }
      summaryHtml = parts.join(' ');
    } else {
      summaryHtml = `Loaded ${normalized.length} filing${normalized.length === 1 ? '' : 's'} for <strong>${escapeHtml(parsed.company)}</strong>. No valid Accounts filings were found to build a revenue trend.`;
    }

    return {
      status: 'ok',
      company: parsed.company,
      note: parsed.note,
      isLongDataset: parsed.isLongDataset,
      applyUnitCorrection: applyUnitCorrection,
      counts: {
        raw: normalized.length,
        unique: activeRecords.length,
        duplicates: duplicatesFound.length,
        superseded: revisionsFound.length,
        fySpan: firstAcc && latestAcc ? `FY ${firstAcc.fy} – ${latestAcc.fy}` : 'No financial years'
      },
      summaryHtml: summaryHtml,
      kpis: {
        firstAcc: firstAcc,
        latestAcc: latestAcc,
        prevAcc: prevAcc,
        revMultiple: revMultiple,
        cagrPct: cagrPct,
        spanYears: spanYears,
        peakProfitYear: peakProfitYear,
        lossYears: lossYears,
        medianMargin: medianMargin
      },
      hasUnitAnomalies: unitAnomalies.length > 0,
      chartSeries: chartSeries,
      timeline: timeline,
      issues: issues,
      issueCounts: issueCounts,
      directors: directors,
      incorporation: incorporation,
      shareAllotments: shareAllotments,
      annualReturns: annualReturns,
      loans: loans,
      records: normalized
    };
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildCleanExport(analysis) {
    return {
      company: analysis.company,
      note: analysis.note,
      unit_correction_applied: analysis.applyUnitCorrection,
      generated_at: new Date().toISOString(),
      summary_counts: analysis.counts,
      data_quality_issues: analysis.issues.map(i => ({
        id: i.id,
        severity: i.severity,
        category: i.category,
        title: i.title,
        action: i.action
      })),
      annual_financials: analysis.chartSeries.map(c => c.missing ? {
        financial_year: c.fy,
        status: 'missing'
      } : {
        financial_year: c.fy,
        filing_id: c.id,
        filed: c.filedIso,
        revenue_inr: c.revenueInr,
        profit_inr: c.profitInr,
        margin_pct: c.marginPct !== null ? Number(c.marginPct.toFixed(2)) : null,
        yoy_growth_pct: c.yoyPct !== null ? Number(c.yoyPct.toFixed(2)) : null,
        unit_corrected: c.unitCorrectedApplied,
        raw_unit: c.rawUnit,
        raw_revenue: c.rawRevenueVal,
        raw_profit: c.rawProfitVal
      }),
      canonical_filings: analysis.records.filter(r => r.status === 'active').map(r => ({
        id: r.id,
        form: r.form,
        filed_iso: r.date.iso,
        financial_year: r.fy,
        flags: r.flags,
        raw: r.raw
      }))
    };
  }

  function buildCsvExport(analysis) {
    const esc = v => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['ID', 'Form', 'Status', 'Financial Year', 'Filed (Raw)', 'Filed (ISO)', 'Raw Unit', 'Raw Revenue', 'Raw Profit', 'Effective Rev (INR)', 'Effective Profit (INR)', 'Flags'];
    const lines = [header.map(esc).join(',')];
    analysis.records.forEach(r => {
      lines.push([
        r.id,
        r.form,
        r.status,
        r.fy || '',
        r.date.raw || '',
        r.date.iso || '',
        r.unitNormalized || '',
        r.raw.revenue ?? '',
        r.raw.profit ?? '',
        r.revenueInrEffective ?? '',
        r.profitInrEffective ?? '',
        r.flags.join('; ')
      ].map(esc).join(','));
    });
    return lines.join('\n');
  }

  global.FileSurePipeline = {
    analyzeCompany: analyzeCompany,
    formatINR: formatINR,
    formatDateDisplay: formatDateDisplay,
    formatRawAmount: formatRawAmount,
    buildCleanExport: buildCleanExport,
    buildCsvExport: buildCsvExport,
    escapeHtml: escapeHtml
  };
})(window);

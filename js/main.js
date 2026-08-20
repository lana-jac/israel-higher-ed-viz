/* ══════════════════════════════════════════════════════════════
   main.js — wiring. Every chart reads from `state`.
   Fields join on field_key; years are a single shared value.
   ══════════════════════════════════════════════════════════════ */
import {
  load, data, state, set, setSelection, clearSelection, on, fmt, academicYear,
  pairedDemand, pairedSpec, fieldSeries, comparableRange, overviewSummary,
  specKeyFor, fieldKeyFor, demandLink, specLink, linkExplanation, LINK
} from './data.js';
import {
  MirrorBars, RankedPairs, PressureDumbbell, DivergingGap, DualLine, ArabHeat,
  CountLines, LevelDumbbell, SplitBar, FieldScatter, OverviewBoard,
  UNI, COL, SECTOR_LABEL, hideTip, tipHead, tipRow, tipNote, emptyState
} from './compare.js';

/* The two institution keys are the join between the data and the visual
   system: they choose the colour AND the redundant marker shape, so
   every chart says "university" the same way. */
const SECTORS_UI = [
  { key: 'University', label: 'Universities', cls: 'uni' },
  { key: 'Academic College', label: 'Academic colleges', cls: 'col' }
];

init();

async function init() {
  try { await load(); }
  catch (err) {
    document.querySelector('main').innerHTML =
      `<section class="sec"><h3>Data didn't load</h3>
       <p class="sub">Run <code>python3 -m http.server 8000</code> from the project folder,
       then open <code>http://localhost:8000</code>.</p></section>`;
    console.error(err); return;
  }

  let mode = 'demand', arabDegree = 'Bachelor', entryDegree = 'Bachelor';

  /* ── components ── */
  let entryRange = null;         // [fromYear, toYear] chosen by dragging
  const entryLine = CountLines('#chart-entry-line', {
    height: 320, yTitle: 'students enrolled',
    onPick: y => setYear(y),
    brushable: true,
    onBrush: r => { entryRange = r; renderEntry(); }
  });
  const onClear   = () => clearSelection();
  const mirror    = MirrorBars('#chart-fields', { onSelect: d => selectFromSpec(d), onClear });
  /* Same rows, same selection, a different question. */
  const scatter   = FieldScatter('#chart-field-scatter', {
    onSelect: d => selectFromSpec(d), onClear, height: 430
  });
  const ranked    = RankedPairs('#chart-mode', { onSelect: d => toggleField(d.field_key), tooltip: modeTip, onClear });
  const pressure  = PressureDumbbell('#chart-mode', { onSelect: d => toggleField(d.field_key), tooltip: modeTip, onClear });
  const gapChart  = DivergingGap('#chart-gap', {
    onSelect: d => toggleField(d.field_key), tooltip: modeTip, format: fmt.ratio, onClear
  });
  /* The two drawer charts are one reading: hovering a year in either
     echoes the same year onto the other. */
  const detailA   = DualLine('#chart-detail-a', {
    onPick: y => setYear(y), onHoverYear: y => detailB.syncHover(y)
  });
  const detailB   = DualLine('#chart-detail-b', {
    yFormat: fmt.ratio, tipFormat: v => fmt.ratio(v),
    onPick: y => setYear(y), onHoverYear: y => detailA.syncHover(y)
  });
  const heat      = ArabHeat('#chart-heat', { onPick: y => setYear(y) });
  /* The one chart that keeps its numbers on the points: reading a share
     off the line year by year is exactly what it is for. */
  const arabTrend = DualLine('#chart-arab-trend', {
    height: 190, pointValues: true, onPick: y => setYear(y)
  });
  const ladder    = LevelDumbbell('#chart-ladder', {
    numLabel: 'Arab students', rowH: 78,
    axisTitle: 'share of that institution type and degree level'
  });
  const recipients = CountLines('#chart-recipients', {
    height: 330, yTitle: 'bachelor degrees awarded', onPick: y => setRecYear(y)
  });
  const recDial = SplitBar('#chart-rec-dial', { unit: 'Degrees awarded' });

  /* ── SELECTION ──────────────────────────────────────────────────
     A pick made in the applicant charts sets the applicant-vocabulary
     key. It only ALSO sets the first-year key when the published
     crosswalk says the two categories are the same population; otherwise
     the first-year chart is left alone. The reverse holds for a pick
     made in the first-year chart. Nothing is inferred from a label. */
  function selectDemand(k) {
    if (state.field === k) return clearSelection();
    setSelection({ field: k, specField: specKeyFor(k), origin: 'demand' });
  }
  function selectSpec(k) {
    if (state.specField === k) return clearSelection();
    setSelection({ specField: k, field: fieldKeyFor(k), origin: 'spec' });
  }
  const toggleField = selectDemand;
  const selectFromSpec = d => selectSpec(d.field_key);

  /* ── year: slider + manual input, one shared value ── */
  const slider = document.getElementById('year');
  const numBox = document.getElementById('year-num');
  /* The slider must reach every year any chart can show, not only the years
     where both demand tables overlap. Charts with shorter series resolve to
     their own nearest year and say so. */
  const allYears = [...new Set([
    ...data.years,
    ...data.entrants.map(d => d.start_year),
    ...data.enrolled.map(d => d.start_year),
    ...data.arab.map(d => d.start_year),
    ...data.graduates.map(d => d.start_year)
  ])].filter(y => y >= 1996).sort(d3.ascending);
  const lo = d3.min(allYears), hi = d3.max(allYears);
  [slider, numBox].forEach(el => { el.min = lo; el.max = hi; el.value = state.year; });

  /** Only years present in the data are accepted; anything else snaps to the
   *  nearest available year so the slider and the box can never disagree. */
  function setYear(v) {
    const n = +v;
    if (!Number.isFinite(n)) return;
    const nearest = allYears.reduce((a, b) => Math.abs(b - n) < Math.abs(a - n) ? b : a);
    numBox.classList.toggle('is-invalid', nearest !== n);
    set('year', nearest);
  }
  slider.oninput = function () { numBox.classList.remove('is-invalid'); setYear(this.value); };
  numBox.onchange = function () { setYear(this.value); };
  numBox.onblur = function () { this.value = state.year; this.classList.remove('is-invalid'); };

  /* ── degree-recipients year: its own slider, own state ──
     Table 12 and the demand tables only go back to 1996 and 2005, so the
     shared slider above stops at 1996 to avoid spending most of its range on
     years where the rest of the dashboard has nothing to show. Degree counts
     (graduates_by_sector.csv) go back to 1979 — 17 years the shared slider
     can never reach — so this section gets an independent control instead of
     silently snapping early clicks forward to 1996. */
  const recSlider = document.getElementById('rec-year');
  const recNumBox = document.getElementById('rec-year-num');
  const recOut = document.getElementById('rec-year-out');
  const recYears = [...new Set(data.graduates.map(d => d.start_year))].sort(d3.ascending);
  const recLo = d3.min(recYears), recHi = d3.max(recYears);
  let recYear = recHi;
  [recSlider, recNumBox].forEach(el => { el.min = recLo; el.max = recHi; el.value = recYear; });
  recOut.textContent = academicYear(recYear);

  function setRecYear(v) {
    const n = +v;
    if (!Number.isFinite(n)) return;
    const nearest = recYears.reduce((a, b) => Math.abs(b - n) < Math.abs(a - n) ? b : a);
    recNumBox.classList.toggle('is-invalid', nearest !== n);
    recYear = nearest;
    recSlider.value = recYear;
    trackFill(recSlider);
    if (document.activeElement !== recNumBox) recNumBox.value = recYear;
    recOut.textContent = academicYear(recYear);
    renderRecipients();
  }
  recSlider.oninput = function () { recNumBox.classList.remove('is-invalid'); setRecYear(this.value); };
  recNumBox.onchange = function () { setRecYear(this.value); };
  recNumBox.onblur = function () { this.value = recYear; this.classList.remove('is-invalid'); };

  /* ══════════════════════════════════════════════════════════════════
     SELECTED-FIELD STATE

     One persistent, always-clearable chip, plus an honest note in any
     chart the selection cannot reach. A selection that silently fails to
     appear somewhere reads as a bug; a selection that appears on the
     wrong row is worse.
     ══════════════════════════════════════════════════════════════════ */
  const selBar = document.getElementById('sel-bar');
  const selName = document.getElementById('sel-chip-name');
  const selNote = document.getElementById('sel-bar-note');
  const fieldsLinkNote = document.getElementById('fields-link-note');
  const modeLinkNote = document.getElementById('mode-link-note');

  document.getElementById('sel-clear').onclick = () => clearSelection();
  /* Escape always returns to the overview, from anywhere on the page. */
  addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (closeAnyInfo()) return;
    if (state.field || state.specField) clearSelection();
  });

  function renderSelection() {
    const label = state.field ? data.fieldLabel.get(state.field)
      : state.specField ? data.specLabel.get(state.specField) : null;
    selBar.hidden = !label;
    if (!label) {
      fieldsLinkNote.hidden = true;
      modeLinkNote.hidden = true;
      syncFieldSelect();
      return;
    }
    selName.textContent = label;

    /* Which of the two field charts can honestly follow this pick? */
    const inDemand = state.field != null;
    const inSpec = state.specField != null;
    selNote.textContent = inDemand && inSpec
      ? 'Highlighted in both field charts.'
      : inDemand
        ? 'Highlighted in the applicant charts only.'
        : 'Highlighted in the first-year chart only.';

    /* The chart that cannot follow says why, in its own words. */
    if (!inSpec) {
      fieldsLinkNote.hidden = false;
      fieldsLinkNote.textContent = linkExplanation(state.field, null);
    } else fieldsLinkNote.hidden = true;

    if (!inDemand) {
      modeLinkNote.hidden = false;
      modeLinkNote.textContent = linkExplanation(null, state.specField);
    } else modeLinkNote.hidden = true;

    syncFieldSelect();
  }

  seg('#mode', 'mode', v => { mode = v; renderMode(); });
  seg('#drawer-range', 'range', v => { set('drawerRange', v); renderDrawer(); });
  seg('#arab-degree', 'deg', v => { arabDegree = v; renderArab(); renderLadder(); });
  seg('#entry-degree', 'v', v => { entryDegree = v; renderEntry(); });
  document.getElementById('drawer-close').onclick = () => set('field', null);

  function seg(sel, attr, cb) {
    d3.select(sel).selectAll('button').on('click', function () {
      d3.select(sel).selectAll('button')
        .classed('is-active', false).attr('aria-pressed', 'false');
      d3.select(this).classed('is-active', true).attr('aria-pressed', 'true');
      cb(this.dataset[attr]);
    });
    d3.select(sel).selectAll('button')
      .attr('aria-pressed', function () { return this.classList.contains('is-active') ? 'true' : 'false'; });
  }

  /* Paint the filled portion of a range track, so the control reads as
     a position on a scale rather than a bare line. */
  function trackFill(el) {
    const lo = +el.min, hi = +el.max, v = +el.value;
    const pct = hi > lo ? ((v - lo) / (hi - lo)) * 100 : 100;
    el.style.setProperty('--fill', pct.toFixed(2) + '%');
  }

  /** Say when a chart cannot show the selected year, and offer the
   *  nearest year it CAN show — rather than quietly drawing a different
   *  year's value under the selected year's heading. */
  function yearGap(id, shownYear, availableYears) {
    const el = document.getElementById(id);
    if (!el) return;
    if (shownYear === state.year) { el.hidden = true; return; }
    const lo = d3.min(availableYears), hi = d3.max(availableYears);
    const edge = state.year < lo ? lo : state.year > hi ? hi : shownYear;
    el.hidden = false;
    el.querySelector('.year-gap-text').textContent =
      `No data for ${academicYear(state.year)} here. ` +
      `Showing the nearest year reported, ${academicYear(shownYear)} ` +
      `(this series runs ${academicYear(lo)}–${academicYear(hi)}).`;
    const btn = el.querySelector('button');
    btn.textContent = `Move the dashboard to ${academicYear(edge)}`;
    btn.onclick = () => setYear(edge);
  }

  const kpis = (sel, cards) => d3.select(sel).selectAll('div.kpi').data(cards).join('div')
    .attr('class', d => 'kpi ' + (d.cls || ''))
    .html(d => `<div class="kpi-label">${d.label}</div>
                <div class="kpi-value">${d.value}</div>
                <div class="kpi-sub">${d.sub || ''}</div>`);

  /* ══════ 1 · ENTRY ══════ */
  function renderEntry() {
    const line = key => data.enrolled
      .filter(d => d.institution_type === key && d.degree === entryDegree && d.comparison_available)
      .sort((a, b) => a.start_year - b.start_year)
      .map(d => ({ year: d.start_year, value: d.students }));
    const uniValues = line('university_core'), colValues = line('Academic College');
    const series = [
      { key: 'University', label: 'Universities', color: UNI, values: uniValues },
      { key: 'Academic College', label: 'Academic colleges', color: COL, values: colValues }
    ];
    entryLine.render(series, state.year, { brush: entryRange });
    renderEntryRange(series);

    const years = uniValues.map(d => d.year);
    if (years.length) {
      document.getElementById('entry-sub').textContent =
        `${entryDegree} students enrolled in universities and academic colleges, ` +
        `${academicYear(years[0])}–${academicYear(years[years.length - 1])}`;
    }
  }

  /* A dragged range answers a different question from a picked year:
     not "how many in 2015" but "how much did each side change between
     2005 and 2015". Percentages are computed from the two endpoints of
     the range — no smoothing, no fitted trend. */
  function renderEntryRange(series) {
    const box = document.getElementById('entry-range');
    if (!entryRange) { box.hidden = true; return; }
    const [a, b] = entryRange;
    const at = (s, yr) => { const v = s.values.find(d => d.year === yr); return v ? v.value : null; };
    const rows = series.map(s => ({ s, from: at(s, a), to: at(s, b) }))
      .filter(r => r.from != null && r.to != null && r.from !== 0);
    if (!rows.length) { box.hidden = true; return; }

    box.hidden = false;
    document.getElementById('entry-range-span').textContent =
      `${academicYear(a)} → ${academicYear(b)}`;
    d3.select('#entry-range-rows').selectAll('div.range-row').data(rows).join('div')
      .attr('class', d => 'range-row ' + (d.s.key === 'University' ? 'uni' : 'col'))
      .html(d => {
        const pct = (d.to - d.from) / d.from * 100;
        return `<span class="range-name">${d.s.label}</span>` +
               `<span class="range-values">${fmt.num(d.from)} → ${fmt.num(d.to)}</span>` +
               `<span class="range-delta">${pct >= 0 ? '+' : '−'}${fmt.pct(Math.abs(pct))}%</span>`;
      });
  }

  document.getElementById('entry-range-clear').onclick = () => {
    entryRange = null;
    renderEntry();
  };

  /* ══════ 2 · FIELDS ══════
     The highlight follows state.specField, which is only ever set from an
     exact crosswalk match — never derived from the applicant selection by
     label or by containment. */
  const specYears = [...new Set(data.spec.map(d => d.start_year))].sort(d3.ascending);
  function renderFields() {
    const rows = pairedSpec(state.year);
    if (!rows.length) {
      const target = state.year < specYears[0] ? specYears[0] : specYears[specYears.length - 1];
      d3.select('#chart-field-scatter').html('');
      emptyState('#chart-fields', {
        title: `No data for ${academicYear(state.year)}`,
        detail: `This chart runs from ${academicYear(specYears[0])} to ${academicYear(specYears[specYears.length - 1])}.`,
        actionLabel: `Go to ${academicYear(target)}`,
        onAction: () => setYear(target)
      });
      return;
    }
    mirror.render(rows, state.specField);
    scatter.render(rows, state.specField);
  }

  /* ══════ 3 · MODE ══════ */
  /* Built from the shared tooltip helpers so this readout looks and
     keys itself exactly like every other tooltip on the page. */
  function modeTip(d) {
    return tipHead(d.field_en) +
      tipRow('Demand · universities', fmt.pct(d.uniD) + '%', 'University') +
      tipRow('Demand · colleges', fmt.pct(d.colD) + '%', 'Academic College') +
      '<div class="t-rule"></div>' +
      tipRow('Admission pressure · universities', fmt.ratio(d.uniC), 'University') +
      tipRow('Admission pressure · colleges', fmt.ratio(d.colC), 'Academic College') +
      '<div class="t-rule"></div>' +
      tipRow('Applicants', `${fmt.num(d.uniA)} · ${fmt.num(d.colA)}`) +
      (d.small ? tipNote('Fewer than 200 applicants — the per-place ratio is unstable.') : '');
  }

  const COPY = {
    demand: {
      title: 'Which Fields Attract the Largest Share of Candidates?',
      sub: 'Share of each institution type\u2019s candidates going to each field, ranked',
      read: 'Each bar is a field\u2019s share of candidates to that institution type, among comparable fields. Medicine and agriculture are excluded before the share is calculated, and languages stays in the denominator without being drawn before 2012/13 — so bars sum to 100% only from 2012/13 on.'
    },
    pressure: {
      title: 'Where Are More Candidates Competing for Each Place?',
      sub: 'Admission pressure, universities against colleges in the same field',
      read: 'Higher values mean more candidates per accepted-and-enrolled student.'
    }
  };

  /* Twelve fields is the vocabulary, not a promise about every year. A field is
     drawn only where BOTH sectors report it, so a year can legitimately show
     eleven rows — academic colleges recorded no applicants at all to physical
     sciences in 2023/24 and 2024/25, and none to languages before 2012/13. That
     is worth saying out loud: an unexplained missing row reads as a bug. */
  function coverageNote(rows) {
    const shown = new Set(rows.map(d => d.field_key));
    const all = [...data.fieldLabel.keys()];
    const missing = all.filter(k => !shown.has(k));
    if (!missing.length) return '';
    const names = missing.map(k => (data.fieldLabel.get(k) || k).toLowerCase());
    const which = names.length <= 2
      ? names.join(' and ')
      : `${names.length} fields`;
    return `${all.length - missing.length} of ${all.length} fields shown — ` +
           `${which} ${names.length === 1 ? 'has' : 'have'} no college candidates this year.`;
  }

  function renderMode() {
    const rows = pairedDemand(state.year);
    const c = COPY[mode];
    document.getElementById('mode-title').textContent = c.title;
    document.getElementById('mode-sub').textContent = c.sub;
    document.getElementById('mode-read').textContent = c.read;
    /* The sector gap used to be a third way of sorting the same dumbbells, which
       hid it behind a control most people never opened and made it look like an
       alternative to the pressure view rather than a reading of it. It is now a
       chart of its own, underneath the dumbbells it is derived from. */
    document.getElementById('gap-block').hidden = mode !== 'pressure' || !rows.length;
    document.getElementById('mode-chart-h').hidden = mode !== 'pressure' || !rows.length;
    document.getElementById('mode-chart-s').hidden = mode !== 'pressure' || !rows.length;

    /* No paired data at all: say so in the chart's own place and offer the
       way out. Returning early here used to leave the previous year's
       bars on screen under the new year's heading. */
    if (!rows.length) {
      const yrs = data.years;
      const target = state.year < yrs[0] ? yrs[0] : yrs[yrs.length - 1];
      document.getElementById('mode-coverage').textContent = '';
      d3.select('#chart-gap').html('');
      emptyState('#chart-mode', {
        title: `No data for ${academicYear(state.year)}`,
        detail: `This comparison runs from ${academicYear(yrs[0])} to ${academicYear(yrs[yrs.length - 1])}.`,
        actionLabel: `Go to ${academicYear(target)}`,
        onAction: () => setYear(target)
      });
      return;
    }

    document.getElementById('mode-coverage').textContent = coverageNote(rows);

    if (mode === 'demand') {
      ranked.render(rows, state.field);
    } else {
      pressure.render(rows, state.field);
      gapChart.render(rows, state.field);
    }
  }

  /* ══════ 3b · DRAWER ══════
     A cross-sector comparison, so it defaults to the window BOTH
     institution types report. Showing a longer university history beside
     a shorter college one invites the reader to compare a period only
     one of them has. "Full history" is available, but it has to be
     asked for. */

  const PRESSURE_DEF =
    'Admission pressure: candidates per accepted-and-enrolled student, ' +
    'as published by CBS. It reflects how many places were on offer, not ' +
    'academic selectivity.';

  function drawerRangeFor(key) {
    const range = comparableRange(key);
    if (!range) return null;
    const comparable = state.drawerRange === 'comparable' && range.bothSectors;
    return {
      range,
      comparable,
      window: comparable
        ? { start: range.start, end: range.end }
        : { start: range.full.start, end: range.full.end }
    };
  }

  function renderDrawer() {
    const el = document.getElementById('drawer');
    const key = state.field;
    if (!key) { el.hidden = true; detailA.syncHover(null); detailB.syncHover(null); return; }

    const rr = drawerRangeFor(key);
    const series = fieldSeries(key, { range: rr && rr.comparable ? rr.window : null });
    if (series.length < 2 || !rr) { el.hidden = true; return; }
    el.hidden = false;

    const fieldName = data.fieldLabel.get(key);
    document.getElementById('drawer-title').textContent = fieldName;

    /* Period control — only offered where the two sectors actually differ. */
    const bar = document.getElementById('drawer-range-bar');
    bar.hidden = !rr.range.trimmed;
    d3.select('#drawer-range').selectAll('button')
      .classed('is-active', function () { return this.dataset.range === state.drawerRange; })
      .attr('aria-pressed', function () { return this.dataset.range === state.drawerRange ? 'true' : 'false'; });

    /* One line, not a paragraph: the years on screen, and — in full
       history — where the two sides stop being comparable. */
    const note = document.getElementById('drawer-range-note');
    const span = `${academicYear(rr.window.start)}–${academicYear(rr.window.end)}`;
    note.textContent = rr.comparable || !rr.range.trimmed
      ? span
      : `${span} · comparable from ${academicYear(rr.range.start)}`;

    /* Values for the selected year, inside the current window. */
    const inWindow = state.year >= rr.window.start && state.year <= rr.window.end;
    const at = sec => {
      const s = series.find(x => x.sector === sec);
      return (s && s.values.find(v => v.start_year === state.year)) || {};
    };
    const u = inWindow ? at('University') : {};
    const c = inWindow ? at('Academic College') : {};

    d3.select('#drawer-kpi').html(
      [['uni', 'Universities', u], ['col', 'Academic colleges', c]].map(([cls, lab, v]) => `
        <div class="mk ${cls}">
          <div class="mk-label">${lab}</div>
          <div class="mk-row"><span>Candidates</span><span>${v.applicants != null ? fmt.num(v.applicants) : '—'}</span></div>
          <div class="mk-row"><span class="mk-help" title="${PRESSURE_DEF}">Admission pressure</span><span>${v.competition != null ? fmt.ratio(v.competition) : '—'}</span></div>
        </div>`).join(''));

    /* Missing-year notice — never a silent substitution. */
    const gap = document.getElementById('drawer-year-gap');
    if (!inWindow) {
      const target = state.year < rr.window.start ? rr.window.start : rr.window.end;
      gap.hidden = false;
      gap.querySelector('.year-gap-text').textContent =
        `No comparable data for ${academicYear(state.year)} in this field. ` +
        `${state.year < rr.window.start ? 'Earliest' : 'Latest'} comparable year: ${academicYear(target)}.`;
      const btn = gap.querySelector('button');
      btn.textContent = `Jump to ${academicYear(target)}`;
      btn.onclick = () => setYear(target);
    } else {
      gap.hidden = true;
    }

    /* Both charts share one x domain and one selected-year marker, so the
       same horizontal position means the same year in both. */
    const xDomain = [rr.window.start, rr.window.end];
    const asSeries = pick => series.map(s => ({
      key: s.sector, label: SECTOR_LABEL[s.sector], color: s.sector === 'University' ? UNI : COL,
      values: s.values.map(pick)
    }));
    detailA.render(asSeries(d => ({ year: d.start_year, value: d.applicants_share, raw: d.applicants })),
      state.year, { xDomain });
    detailB.render(asSeries(d => ({ year: d.start_year, value: d.competition })),
      state.year, { xDomain });

    document.getElementById('drawer-note').textContent = key === 'languages'
      ? `Academic colleges report no candidates for this field before 2012/13, so the ` +
        `comparable period starts there.`
      : '';
  }

  /* ══════ 4 · ARAB OVER TIME ══════ */
  function arabRows() { return data.arab.filter(d => d.series === arabDegree); }

  function renderArab() {
    const rows = arabRows();
    const years = [...new Set(rows.map(d => d.start_year))].sort(d3.ascending);
    const nearest = years.reduce((a, b) => Math.abs(b - state.year) < Math.abs(a - state.year) ? b : a);
    heat.render(rows, years, nearest);

    arabTrend.render(['University', 'Academic College'].map(sec => ({
      key: sec, label: SECTOR_LABEL[sec], color: sec === 'University' ? UNI : COL,
      values: rows.filter(d => d.institution_type === sec)
        .sort((a, b) => a.start_year - b.start_year)
        .map(d => ({ year: d.start_year, value: d.arab_pct, raw: d.arab_students }))
    })), nearest);

    const at = (sec, yr) => {
      const r = rows.find(d => d.start_year === yr && d.institution_type === sec);
      return r ? r.arab_pct : null;
    };
    yearGap('arab-year-gap', nearest, years);

    const first = years[0];
    const u = at('University', nearest), c = at('Academic College', nearest);
    kpis('#arab-kpis', [
      { cls: 'uni', label: 'Universities', value: u != null ? fmt.pct(u) + '%' : '—', sub: academicYear(nearest) },
      { cls: 'col', label: 'Academic colleges', value: c != null ? fmt.pct(c) + '%' : '—', sub: academicYear(nearest) },
      { label: 'Gap', value: u != null && c != null ? fmt.pct(Math.abs(u - c)) + ' pp' : '—',
        sub: u > c ? 'universities higher' : 'colleges higher' },
      { label: `Change since ${academicYear(first)}`,
        value: c != null ? (c - at('Academic College', first) >= 0 ? '+' : '−') + fmt.pct(Math.abs(c - at('Academic College', first))) + ' pp' : '—',
        sub: 'academic colleges' }
    ]);

    const anyDerived = rows.some(d => d.derived);
    document.getElementById('heat-note').textContent = anyDerived
      ? 'For earlier years only the percentage was published; the headcount shown in the ' +
        'tooltip is reconstructed from it and flagged there.'
      : '';
  }

  /* ══════ 5 · LADDER ══════ */
  function renderLadder() {
    const yr = nearestArabYear();
    const g = (deg, sec) => data.arab.find(d =>
      d.series === deg && d.institution_type === sec && d.start_year === yr);
    const rows = ['Bachelor', 'Master'].map(deg => {
      const u = g(deg, 'University'), c = g(deg, 'Academic College');
      return {
        label: deg === 'Master' ? "Master's" : deg,
        uni: u ? u.arab_pct : null, uniN: u ? u.arab_students : null, uniT: u ? u.total_students : null,
        uniDerived: u ? u.derived : false,
        col: c ? c.arab_pct : null, colN: c ? c.arab_students : null, colT: c ? c.total_students : null,
        colDerived: c ? c.derived : false
      };
    }).filter(r => r.uni != null || r.col != null);
    ladder.render(rows);
    document.getElementById('ladder-sub').textContent =
      `Arab representation by degree level, ${academicYear(yr)}`;
  }

  function nearestArabYear() {
    const years = [...new Set(data.arab.filter(d => d.series === 'Master').map(d => d.start_year))];
    const all = [...new Set(data.arab.map(d => d.start_year))].filter(y => years.includes(y)).sort(d3.ascending);
    return all.reduce((a, b) => Math.abs(b - state.year) < Math.abs(a - state.year) ? b : a);
  }

  /* ══════ 6 · DEGREE RECIPIENTS ══════ */
  function renderRecipients() {
    const line = sec => data.graduates
      .filter(d => d.institution_type === sec).sort((a, b) => a.start_year - b.start_year)
      .map(d => ({ year: d.start_year, value: d.graduates }));
    recipients.render([
      { key: 'University', label: 'Universities', color: UNI, values: line('University') },
      { key: 'Academic College', label: 'Academic colleges', color: COL, values: line('Academic College') }
    ], recYear);

    // recYear is already snapped to an exact year in recYears by setRecYear,
    // so this is always a real value for this section — no "nearest year"
    // fallback needed here the way the shared-slider sections need one.
    const at = (sec, y) => {
      const r = data.graduates.find(d => d.start_year === y && d.institution_type === sec);
      return r ? r.graduates : 0;
    };
    const u = at('University', recYear), c = at('Academic College', recYear), tot = u + c;
    recDial.render({ uni: u, col: c });

    /* Share of the two sectors only, computed here rather than read off
       degree_share so the KPI below can never disagree about the
       denominator. Kept for the "colleges overtook" stat even though the
       year-by-year band chart it used to feed is gone. */
    const shares = recYears.map(y => {
      const su = at('University', y), sc = at('Academic College', y), st = su + sc;
      return { year: y, uniShare: st ? su / st * 100 : null };
    }).filter(d => d.uniShare != null);
    const cross = shares.find(d => d.uniShare < 50);

    kpis('#rec-kpis', [
      { cls: 'uni', label: 'Universities', value: fmt.num(u), sub: `${fmt.pct(u / tot * 100)}% of the two` },
      { cls: 'col', label: 'Academic colleges', value: fmt.num(c), sub: `${fmt.pct(c / tot * 100)}% of the two` },
      { label: 'Together', value: fmt.num(tot), sub: academicYear(recYear) },
      { label: 'Colleges overtook', value: cross ? academicYear(cross.year) : '—', sub: 'in degrees awarded' }
    ]);

    document.getElementById('recipients-year-h').textContent = academicYear(recYear);
  }

  /* ══════════════════════════════════════════════════════════════════
     EXPLORE

     Entry points phrased as questions. Every control reaches only the
     charts whose source tables carry that dimension — nothing here
     cross-filters one table by another, because the tables do not
     support it.
     ══════════════════════════════════════════════════════════════════ */

  /* One entry per field the page can actually highlight somewhere, each
     carrying which charts it reaches. Fields that exist in only one
     vocabulary are listed once, with that limit stated up front. */
  const exploreFields = [
    ...[...data.fieldLabel].map(([key, label]) => ({ kind: 'demand', key, label })),
    ...[...data.specLabel]
      .filter(([k]) => !fieldKeyFor(k))
      .map(([key, label]) => ({ kind: 'spec', key, label }))
  ].sort((a, b) => a.label.localeCompare(b.label));

  const fieldSelect = document.getElementById('explore-field');
  exploreFields.forEach(f => {
    const o = document.createElement('option');
    o.value = `${f.kind}:${f.key}`;
    o.textContent = f.label;               // untrusted source label
    fieldSelect.appendChild(o);
  });

  /* Keeps the dropdown showing whatever is selected, however it was
     selected — from a chart, from the chip's ×, or from here. */
  function syncFieldSelect() {
    const want = state.field ? `demand:${state.field}`
      : state.specField ? `spec:${state.specField}` : '';
    const has = [...fieldSelect.options].some(o => o.value === want);
    fieldSelect.value = has ? want : '';
  }

  fieldSelect.onchange = function () {
    if (!this.value) { clearSelection(); return; }
    const [kind, key] = this.value.split(':');
    if (kind === 'demand')
      setSelection({ field: key, specField: specKeyFor(key), origin: 'explore' });
    else
      setSelection({ specField: key, field: fieldKeyFor(key), origin: 'explore' });
    goTo(kind === 'demand' ? 'sec-mode' : 'sec-fields');
  };

  /* ── Degree ──
     A navigation and highlighting aid, not a global filter. It moves the
     views whose tables really do carry both degree levels and says which
     ones are Bachelor-only rather than showing them empty. */
  document.getElementById('explore-degree').onchange = function () {
    const v = this.value;
    setSegValue('#entry-degree', 'v', v);
    setSegValue('#arab-degree', 'deg', v);
    entryDegree = v; arabDegree = v;
    renderEntry(); renderArab(); renderLadder();
    goTo('sec-entry');
  };

  /* ── Population ──
     Navigation only. Tables 16/17 report Arab students by institution
     type and degree, never by field, so there is no ethnicity-by-field
     joint distribution to filter the field charts with — and inventing
     one would be the worst kind of false link. */
  document.getElementById('explore-population').onchange = function () {
    if (this.value === 'arab') goTo('sec-arab');
  };

  /* ── Straight-to-a-question jumps ── */
  d3.select('.explore-jumps').selectAll('button').on('click', function () {
    const where = this.dataset.jump;
    if (where === 'arab') document.getElementById('explore-population').value = 'arab';
    goTo(where === 'mode' ? 'sec-mode' : where === 'arab' ? 'sec-arab' : 'sec-rec');
  });

  /* ── The "?" affordance ──────────────────────────────────────────
     Definitions, caveats and provenance live behind one small button per
     section rather than in permanent paragraphs beside the charts. One
     panel is open at a time; Escape closes it. */
  const infoDots = [...document.querySelectorAll('.info-dot')];
  const panelOf = dot => document.getElementById(dot.getAttribute('aria-controls'));

  function closeAnyInfo() {
    const open = infoDots.filter(d => d.getAttribute('aria-expanded') === 'true');
    open.forEach(d => { d.setAttribute('aria-expanded', 'false'); panelOf(d).hidden = true; });
    return open.length > 0;
  }
  infoDots.forEach(dot => {
    dot.addEventListener('click', e => {
      e.stopPropagation();
      const wasOpen = dot.getAttribute('aria-expanded') === 'true';
      closeAnyInfo();
      if (!wasOpen) { dot.setAttribute('aria-expanded', 'true'); panelOf(dot).hidden = false; }
    });
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('.info-panel') && !e.target.closest('.info-dot')) closeAnyInfo();
  });

  function setSegValue(sel, attr, v) {
    d3.select(sel).selectAll('button')
      .classed('is-active', function () { return this.dataset[attr] === v; })
      .attr('aria-pressed', function () { return this.dataset[attr] === v ? 'true' : 'false'; });
  }

  /* jsdom has no scrollIntoView, and this is only ever a convenience —
     the state change has already happened by the time it is called. */
  function goTo(id) {
    const el = document.getElementById(id);
    if (el && typeof el.scrollIntoView === 'function')
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ── overview ──
     One dumbbell chart, two halves, one 0–100% axis. It deliberately does
     NOT follow the year control: it is an average over the years every
     measure covers, so there is nothing in it for a year to change. Each
     row links to the section that examines it. */
  const overview = OverviewBoard('#chart-overview', {
    onPick: row => goTo(row.target)
  });

  function renderOverview() {
    const s = overviewSummary();
    document.getElementById('overview-sub').textContent =
      'Yearly averages over ' +
      `${academicYear(s.window.start)}–${academicYear(s.window.end)}, the ` +
      `${s.window.n} years every measure reports both sectors.`;
    overview.render(s);
  }

  /* ── orchestration ──
     One year change repaints the line, its markers, the KPI values, the
     percentages, the direct labels and the comparison bar together, so
     nothing on the page can be showing a different year from anything
     else. */
  function renderYearly() {
    document.getElementById('year-out').textContent = academicYear(state.year);
    slider.value = state.year;
    trackFill(slider);
    if (document.activeElement !== numBox) numBox.value = state.year;
    renderEntry(); renderFields(); renderMode(); renderDrawer();
    renderArab(); renderLadder();
  }

  function redrawAll() { renderOverview(); renderYearly(); renderRecipients(); renderSelection(); }

  on(key => {
    hideTip();
    if (key === 'year') renderYearly();
    else if (key === 'field') { renderFields(); renderMode(); renderDrawer(); renderSelection(); }
  });

  trackFill(recSlider);
  redrawAll();
}

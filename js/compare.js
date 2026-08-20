/* ══════════════════════════════════════════════════════════════════════
   compare.js — every chart component.

   Two institution colours carry all meaning: universities are teal,
   academic colleges are gold, always, in every chart. Fields are
   identified by position and label; sequential ramps are reserved for
   magnitude.

   Styling is NOT hard-coded here any more. Colours, line weights,
   marker radii and dim opacity are read from CSS custom properties on
   :root at draw time (see `theme()` below), so css/style.css is the
   single source of truth and a theme swap repaints without touching
   this file. The literals that remain are fallbacks for environments
   with no computed style (the jsdom test harness).

   Colour is never the only cue. Every series also carries a shape:
   universities are circles, academic colleges are diamonds.
   ══════════════════════════════════════════════════════════════════════ */
import { fmt, academicYear } from './data.js';

/* ── Theme ────────────────────────────────────────────────────────── */

const FALLBACK = {
  uni: '#0A6E8C', uniDark: '#053C4D', uniTint: '#E4EFF2',
  col: '#B8790A', colDark: '#6B4400', colTint: '#F9EFDC',
  text: '#12181F', muted: '#5D6976', faint: '#84909C',
  border: '#D7DEE5', grid: '#E7EBEF', axis: '#C9D1D9',
  surface: '#FFFFFF', selection: '#33383D', tint: '#F1F4F7',
  zebra: '#FAFBFC', hover: '#EDF1F5',
  /* The tone for anything that is not a sector — the range brush above
     all. It used to borrow the university colour, which made the tool
     look like a third series. */
  utility: '#33383D', utilitySoft: '#6C737B',
  ramp: ['#E4EEF2', '#BBD4DE', '#8DB6C6', '#5B95AB', '#2E7690', '#0C4B60'],
  onRamp: '#FFFFFF',
  fontBody: 'Inter, system-ui, sans-serif',
  lw: 2.5, lwActive: 4, dim: 0.25, markR: 6, haloR: 9, refW: 1.5, barR: 3
};

/* Exported as `let` so they are live bindings: importers see the new
   value after a theme change without re-importing. */
export let UNI = FALLBACK.uni;
export let COL = FALLBACK.col;
export const SECTOR_COLOR = { 'University': UNI, 'Academic College': COL };
export const SECTOR_LABEL = { 'University': 'Universities', 'Academic College': 'Academic colleges' };
export const SECTOR_SHORT = { 'University': 'Universities', 'Academic College': 'Colleges' };
/* The redundant, colour-free cue. */
export const SECTOR_SHAPE = { 'University': 'circle', 'Academic College': 'diamond' };

export function theme() {
  let cs = null;
  try {
    if (typeof document !== 'undefined' && typeof getComputedStyle === 'function')
      cs = getComputedStyle(document.documentElement);
  } catch (_) { cs = null; }

  const s = (name, fb) => {
    const v = cs && cs.getPropertyValue(name);
    const t = v && v.trim();
    return t || fb;
  };
  const n = (name, fb) => {
    const v = parseFloat(s(name, ''));
    return Number.isFinite(v) ? v : fb;
  };

  const t = {
    uni:       s('--color-university', FALLBACK.uni),
    uniDark:   s('--color-university-dark', FALLBACK.uniDark),
    uniTint:   s('--tint-university', FALLBACK.uniTint),
    col:       s('--color-college', FALLBACK.col),
    colDark:   s('--color-college-dark', FALLBACK.colDark),
    colTint:   s('--tint-college', FALLBACK.colTint),
    text:      s('--color-text', FALLBACK.text),
    muted:     s('--color-muted', FALLBACK.muted),
    faint:     s('--color-faint', FALLBACK.faint),
    border:    s('--color-border', FALLBACK.border),
    grid:      s('--color-grid', FALLBACK.grid),
    axis:      s('--color-axis', FALLBACK.axis),
    surface:   s('--color-surface', FALLBACK.surface),
    selection: s('--color-selection', FALLBACK.selection),
    utility:     s('--color-utility', FALLBACK.utility),
    utilitySoft: s('--color-utility-soft', FALLBACK.utilitySoft),
    tint:      s('--tint-neutral', FALLBACK.tint),
    zebra:     s('--tint-zebra', FALLBACK.zebra),
    hover:     s('--tint-hover', FALLBACK.hover),
    ramp:      [1, 2, 3, 4, 5, 6].map((i, k) => s('--ramp-' + i, FALLBACK.ramp[k])),
    onRamp:    s('--ramp-on-dark', FALLBACK.onRamp),
    fontBody:  s('--font-body', FALLBACK.fontBody),
    lw:        n('--line-width', FALLBACK.lw),
    lwActive:  n('--line-width-active', FALLBACK.lwActive),
    dim:       n('--line-dim', FALLBACK.dim),
    markR:     n('--marker-r', FALLBACK.markR),
    haloR:     n('--halo-r', FALLBACK.haloR),
    refW:      n('--ref-width', FALLBACK.refW),
    barR:      n('--bar-radius', FALLBACK.barR)
  };

  UNI = t.uni; COL = t.col;
  SECTOR_COLOR['University'] = t.uni;
  SECTOR_COLOR['Academic College'] = t.col;
  return t;
}

/* Colour of an institution when it is being used as small text. */
export const inkFor = (sector, t) => sector === 'Academic College' ? t.colDark : t.uniDark;
export const fillFor = (sector, t) => sector === 'Academic College' ? t.col : t.uni;
/* White clears 6.6:1 on the teal; on the gold it is 2.8:1, so gold
   fills carry dark ink instead. Checked, not guessed. */
export const onFillFor = (sector, t) => sector === 'Academic College' ? t.text : t.surface;

/* ── Tooltip ──────────────────────────────────────────────────────
   One style, one implementation, for every visualisation. Reachable
   by pointer and by keyboard focus; always kept inside the viewport. */

const esc = v => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const tipEl = () => document.getElementById('tooltip');

export function showTipAt(clientX, clientY, html) {
  const t = tipEl();
  if (!t) return;
  t.hidden = false;
  t.innerHTML = html;
  const pad = 14;
  const box = t.getBoundingClientRect();
  const vw = typeof innerWidth === 'number' ? innerWidth : 1200;
  const vh = typeof innerHeight === 'number' ? innerHeight : 800;
  let left = clientX + pad, top = clientY + pad;
  if (left + box.width > vw - 8) left = clientX - box.width - pad;
  if (top + box.height > vh - 8) top = clientY - box.height - pad;
  t.style.left = Math.max(8, left) + 'px';
  t.style.top = Math.max(8, top) + 'px';
}
export const showTip = (event, html) => showTipAt(event.clientX, event.clientY, html);
export const hideTip = () => { const t = tipEl(); if (t) t.hidden = true; };

/* Tooltip building blocks — value leads, series name follows, and the
   series is keyed by a stroke of its own colour rather than a box. */
export const tipHead = txt => `<strong>${esc(txt)}</strong>`;
export const tipKey = sector => {
  const dia = sector === 'Academic College';
  const c = dia ? COL : UNI;
  return `<i class="t-key${dia ? ' dia' : ''}" style="background:${c}"></i>`;
};
export const tipRow = (label, value, sector) =>
  `<div class="t-row"><span>${sector ? tipKey(sector) : ''}${esc(label)}</span>` +
  `<span class="t-val">${esc(value)}</span></div>`;
export const tipNote = txt => `<p class="t-note">${esc(txt)}</p>`;
const TIP_RULE = '<div class="t-rule"></div>';

/* ── SVG helpers ──────────────────────────────────────────────────── */

const svgIn = (sel, w, h, t) => d3.select(sel).html('')
  .append('svg')
  .attr('viewBox', `0 0 ${w} ${h}`)
  .attr('width', '100%').attr('height', h)
  .attr('font-family', t.fontBody);

const widthOf = sel => Math.max(300, d3.select(sel).node().getBoundingClientRect().width);

const responsive = draw => {
  let r;
  addEventListener('resize', () => { cancelAnimationFrame(r); r = requestAnimationFrame(draw); });
};

const ok = v => Number.isFinite(v);

/* Text is measured, not estimated, so a label can never be clipped by
   the SVG boundary and a gutter is never wider than it needs to be.
   Falls back to a conservative per-character estimate where no canvas
   is available (the jsdom test harness). */
let _measureCtx;
/* jsdom exposes HTMLCanvasElement but leaves the 2D context
   unimplemented, and calling getContext there raises a jsdomError that
   the render suite counts as a failure. CanvasRenderingContext2D is
   only defined where the context actually works, so it is the safe
   feature test. */
const canvasAvailable = () =>
  typeof document !== 'undefined' &&
  typeof globalThis.CanvasRenderingContext2D !== 'undefined';

export function measureText(txt, size, weight, family) {
  const s = String(txt == null ? '' : txt);
  try {
    if (_measureCtx === undefined)
      _measureCtx = canvasAvailable()
        ? document.createElement('canvas').getContext('2d')
        : null;
    if (_measureCtx) {
      _measureCtx.font = `${weight || 400} ${size}px ${family}`;
      const m = _measureCtx.measureText(s).width;
      if (ok(m) && m > 0) return m;
    }
  } catch (_) { _measureCtx = null; }
  return s.length * size * 0.58;
}
/** Widest rendered width across a list of strings. */
const widestText = (list, size, weight, family) =>
  list.reduce((a, s) => Math.max(a, measureText(s, size, weight, family)), 0);

/** Left gutter for a row chart, measured from its own row labels. */
const labelGutter = (labels, w, t, weight) =>
  Math.round(Math.min(w * 0.42,
    Math.max(110, widestText(labels, 13, weight || 600, t.fontBody) + 26)));

/** Shorten a string to fit a width, with an ellipsis. The full text
 *  always remains in the tooltip and the accessible name, so nothing is
 *  gated behind the truncation. */
function fitText(str, maxW, size, weight, family) {
  const s = String(str == null ? '' : str);
  if (maxW <= 0) return '';
  if (measureText(s, size, weight, family) <= maxW) return s;
  let lo = 0, hi = s.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measureText(s.slice(0, mid) + '…', size, weight, family) <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? s.slice(0, lo).trimEnd() + '…' : '';
}

/** Pick the first caption that fits; fall back to the shortest. */
const fitCaption = (options, maxW, size, weight, family) =>
  options.find(o => measureText(o, size, weight, family) <= maxW) || options[options.length - 1];

/* Circle for universities, diamond for academic colleges — the cue
   that survives greyscale, colour blindness and forced-colors mode. */
function markPath(sector, r) {
  if (!ok(r) || r <= 0) return 'M0,0';
  if (sector === 'Academic College') {
    const k = r * 1.28;
    return `M0,${-k}L${k},0L0,${k}L${-k},0Z`;
  }
  return `M${-r},0A${r},${r} 0 1,0 ${r},0A${r},${r} 0 1,0 ${-r},0Z`;
}

/** A data point marker with an optional surface-coloured halo, so it
 *  stays legible where it crosses a line or another marker. */
function drawMark(g, sector, cx, cy, o) {
  if (!ok(cx) || !ok(cy)) return;
  if (o.halo)
    g.append('path')
      .attr('d', markPath(sector, o.halo))
      .attr('transform', `translate(${cx},${cy})`)
      .attr('fill', o.haloFill).attr('stroke', 'none');
  g.append('path')
    .attr('d', markPath(sector, o.r))
    .attr('transform', `translate(${cx},${cy})`)
    .attr('fill', o.fill)
    .attr('stroke', o.stroke || 'none')
    .attr('stroke-width', o.strokeWidth || 0);
}

/** Transparent capture layer over the plotting area.
 *  Fill is set as an attribute as well as a class so the layer stays
 *  invisible even where the stylesheet has not loaded. */
const scrub = (svg, m, w, h, handlers) => {
  const r = svg.append('rect').attr('class', 'hit')
    .attr('x', m.left).attr('y', m.top)
    .attr('width', Math.max(0, w - m.left - m.right))
    .attr('height', Math.max(0, h - m.top - m.bottom))
    .attr('fill', 'transparent').attr('stroke', 'none')
    .style('cursor', handlers.onPick ? 'pointer' : 'default');
  if (handlers.move) r.on('mousemove', handlers.move);
  if (handlers.leave) r.on('mouseleave', handlers.leave);
  if (handlers.click) r.on('click', handlers.click);
  return r;
};

/** Client coordinates for a point given in SVG user units. */
function clientPoint(svgNode, w, h, px, py) {
  const box = svgNode.getBoundingClientRect();
  const sx = box.width ? box.width / w : 1;
  const sy = box.height ? box.height / h : 1;
  return { x: box.left + px * sx, y: box.top + py * sy };
}

/* ── Shared axis furniture ────────────────────────────────────────── */

/** Horizontal gridlines plus a visible zero baseline where zero is in range. */
function yGrid(svg, y, m, w, t, ticks) {
  svg.append('g').attr('class', 'grid').selectAll('line')
    .data(y.ticks(ticks)).join('line')
    .attr('x1', m.left).attr('x2', w - m.right)
    .attr('y1', y).attr('y2', y)
    .attr('stroke', t.grid).attr('stroke-width', 1);
  const d = y.domain();
  if (d[0] <= 0 && d[1] >= 0)
    svg.append('line')
      .attr('x1', m.left).attr('x2', w - m.right)
      .attr('y1', y(0)).attr('y2', y(0))
      .attr('stroke', t.axis).attr('stroke-width', 1);
}

/** X axis with a baseline in the axis colour and no surrounding box. */
function xAxis(svg, x, m, w, h, t, o = {}) {
  const g = svg.append('g').attr('class', 'axis x')
    .attr('transform', `translate(0,${h - m.bottom + (o.dy || 0)})`)
    .call(d3.axisBottom(x).ticks(o.ticks || 6)
      .tickFormat(o.format || d3.format('d')).tickSizeOuter(0));
  g.select('.domain').attr('stroke', t.axis);
  g.selectAll('line').attr('stroke', t.axis);
  g.selectAll('text').attr('fill', t.muted);
  return g;
}

/** Y axis with no domain line — the gridlines already carry it. */
function yAxis(svg, y, m, t, o = {}) {
  const g = svg.append('g').attr('class', 'axis y')
    .attr('transform', `translate(${m.left},0)`)
    .call(d3.axisLeft(y).ticks(o.ticks || 5)
      .tickFormat(o.format || (d => d)).tickSizeOuter(0));
  g.select('.domain').remove();
  g.selectAll('line').attr('stroke', t.axis);
  g.selectAll('text').attr('fill', t.muted);
  return g;
}

/** The selected-year annotation: a dashed reference line kept strictly
 *  inside the plotting area, with a small labelled chip at its top. */
function selectedYearRule(svg, x, m, w, h, t, year) {
  const px = x(year);
  if (!ok(px)) return;
  const g = svg.append('g').attr('class', 'sel-year').attr('pointer-events', 'none');
  g.append('line')
    .attr('x1', px).attr('x2', px)
    .attr('y1', m.top).attr('y2', h - m.bottom)
    .attr('stroke', t.selection).attr('stroke-width', t.refW)
    .attr('stroke-dasharray', '4 4').attr('stroke-opacity', .85);

  const label = academicYear(year);
  const cw = label.length * 7.4 + 12;
  const cx = Math.max(m.left + cw / 2, Math.min(w - m.right - cw / 2, px));
  const cy = m.top - 3;
  g.append('rect')
    .attr('x', cx - cw / 2).attr('y', cy - 15)
    .attr('width', cw).attr('height', 18).attr('rx', 4)
    .attr('fill', t.surface).attr('stroke', t.border).attr('stroke-width', 1);
  g.append('text')
    .attr('x', cx).attr('y', cy - 2).attr('text-anchor', 'middle')
    .attr('class', 'year-chip').attr('fill', t.text)
    .text(label);
  return g;
}

/* ══════════════════════════════════════════════════════════════════
   The time-series engine.

   SectorLines, CountLines and DualLine are the same machine at three
   sizes, so the emphasis rules, the markers, the selected-year
   annotation and the keyboard model are written once.

   Series objects: { key, label, color, values:[{year,value,raw?}] }
   ══════════════════════════════════════════════════════════════════ */
function TimeSeries(selector, cfg) {
  let series = [], mark = null;
  let active = null;      // sector emphasised by hover or focus
  let cursor = null;      // keyboard year cursor
  let syncedYear = null;  // year echoed from a partner chart
  let xDomain = null;     // forced domain, so linked charts share an axis
  let brushYears = null;  // [from, to] range selected by dragging
  /* Rebuilt on every draw so the public API always talks to the current
     SVG rather than a stale closure. */
  let live = { echo() {}, clearEcho() {} };

  const endName = (s, short) => short ? (SECTOR_SHORT[s.key] || s.label) : s.label;
  const valueAt = (s, year) => {
    const v = s.values.find(d => d.year === year);
    return v ? v.value : null;
  };
  const latestValue = s => s.values[s.values.length - 1].value;
  /* The number shown for a series: the selected year's value whenever the
     selection falls inside this series, the latest value otherwise. A
     frozen latest-year figure sitting beside a moving selected-year
     marker is the ambiguity this removes. */
  const shownValue = s => {
    const v = mark != null ? valueAt(s, mark) : null;
    return v != null ? v : latestValue(s);
  };
  const endValue = s => cfg.labelFormat(shownValue(s));

  function draw() {
    if (!series.length) return;
    const t = theme();
    const w = widthOf(selector);
    const h = cfg.height();
    const narrow = w < 560;
    const compact = cfg.compact;

    /* Right margin is measured from the labels rather than guessed, so
       an end label can never be clipped by the SVG boundary. */
    /* The right-hand gutter is measured from the labels that will
       actually be drawn, so nothing is ever clipped by the SVG boundary
       and the gutter is never wider than it needs to be. Three steps,
       in order of preference: name and value on one line; name over
       value on two lines; short names on two lines. */
    let m, short = narrow, twoLine = false;
    if (compact) {
      m = { top: 22, right: 16, bottom: 30, left: 46 };
    } else {
      const F = t.fontBody;
      const oneW = sh => widestText(series.map(s => `${endName(s, sh)} — ${endValue(s)}`), 13, 600, F);
      const twoW = sh => Math.max(
        widestText(series.map(s => endName(s, sh)), 13, 600, F),
        widestText(series.map(endValue), 13, 600, F));
      const cap = Math.round(w * 0.34);
      let need = oneW(short) + 24;
      if (need > cap) { twoLine = true; need = twoW(short) + 24; }
      if (need > cap && !short) { short = true; need = twoW(true) + 24; }
      m = {
        top: 30,
        right: Math.max(narrow ? 76 : 92, Math.min(Math.round(w * 0.4), Math.ceil(need))),
        bottom: 40,
        left: narrow ? 44 : 58
      };
    }

    const svg = svgIn(selector, w, h, t);
    const flat = series.flatMap(s => s.values);
    /* A forced domain lets two charts of the same field share an x axis,
       so the same horizontal position means the same year in both. */
    const x = d3.scaleLinear()
      .domain(xDomain || d3.extent(flat, d => d.year))
      .range([m.left, w - m.right]);
    const y = cfg.yScale(flat).range([h - m.bottom, m.top]);

    /* Tick density follows the plotting size rather than a fixed count —
       five year labels in a 170px-wide plot run into each other. The
       gridlines use the same count so a line always sits on a label. */
    const plotW = w - m.left - m.right;
    const plotH = h - m.top - m.bottom;
    const xTicks = Math.max(3, Math.min(compact ? 5 : 9, Math.round(plotW / 78)));
    const yTicks = Math.max(3, Math.min(compact ? 4 : 6, Math.round(plotH / 46)));

    yGrid(svg, y, m, w, t, yTicks);
    if (cfg.midline) {
      svg.append('line')
        .attr('x1', m.left).attr('x2', w - m.right)
        .attr('y1', y(50)).attr('y2', y(50))
        .attr('stroke', t.selection).attr('stroke-dasharray', '3 4').attr('stroke-opacity', .35);
    }

    const inRange = mark != null && mark >= x.domain()[0] && mark <= x.domain()[1];
    if (inRange) selectedYearRule(svg, x, m, w, h, t, mark);

    /* The plot-wide capture layer is added BEFORE the lines: SVG paints
       in document order, so a layer added afterwards would sit on top of
       the lines and swallow their own hover. Handlers are attached once
       the readout closures exist, further down. */
    const plotHit = scrub(svg, m, w, h, { onPick: cfg.onPick });

    /* The brush layer is created here, ABOVE the plot-wide capture rect
       but BELOW the lines: dragging on empty plot area selects a range,
       while the lines above still take their own hover. The brush is
       wired up further down, once the readout closures exist. */
    const gBrush = cfg.brushable ? svg.append('g').attr('class', 'range-brush') : null;

    /* ── the lines ── */
    const line = d3.line().x(d => x(d.year)).y(d => y(d.value)).curve(d3.curveMonotoneX);
    const gLines = svg.append('g').attr('class', 'lines');

    const gs = gLines.selectAll('g.series').data(series, d => d.key).join('g')
      .attr('class', 'series')
      .attr('tabindex', 0)
      .attr('role', 'button')
      .attr('aria-label', d => {
        const last = d.values[d.values.length - 1];
        const selV = mark != null ? valueAt(d, mark) : null;
        const head = selV != null
          ? `${d.label}, ${academicYear(mark)}: ${cfg.labelFormat(selV)}${cfg.unit ? ' ' + cfg.unit : ''}.`
          : `${d.label}, latest ${academicYear(last.year)}: ${cfg.labelFormat(last.value)}${cfg.unit ? ' ' + cfg.unit : ''}.`;
        return `${head} ${d.values.length} years from ${academicYear(d.values[0].year)}. ` +
               `Arrow keys read year by year; Enter selects the year.`;
      });

    gs.append('path')
      .attr('class', 'series-line')
      .attr('fill', 'none')
      .attr('stroke', d => d.color)
      .attr('stroke-width', d => d.dashed ? Math.max(1.5, t.lw - 1) : t.lw)
      .attr('stroke-dasharray', d => d.dashed ? '5 4' : null)
      .attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round')
      .attr('d', d => line(d.values));

    /* A fat invisible copy of each line, so pointing at it is easy —
       the hit target is much bigger than the 2.5px mark. */
    gs.append('path')
      .attr('class', 'hit-line')
      .attr('fill', 'none').attr('stroke', 'transparent')
      .attr('stroke-width', 18).attr('stroke-linecap', 'round')
      .attr('d', d => line(d.values))
      .style('cursor', cfg.onPick ? 'pointer' : 'default');

    /* ── end labels ──
       When the selected year falls inside the data, its value is drawn on
       the point itself (below), so the end label carries the series name
       alone — one number per series, always the selected year's. Outside
       that range there is no marker to hang a number on, so the end label
       keeps the latest value. */
    /* Numbers on the points are opt-in. They crowd a busy plot, so by
       default the value rides the end label and the point carries only
       the marker. `pointValues` turns them back on for a chart where
       reading a year off the line is the whole job. */
    const chipsCarryValue = cfg.pointValues && inRange &&
      series.some(s => valueAt(s, mark) != null);
    let ends = [];
    if (!compact) {
      ends = series.map(s => {
        const last = s.values[s.values.length - 1];
        return { s, py: y(last.value), ly: y(last.value), last };
      }).sort((a, b) => a.py - b.py);
      /* Resolve collisions when the two ending values are close: nudge
         apart, then draw a leader so the label keeps its line. */
      const minGap = twoLine ? 34 : 19;
      for (let i = 1; i < ends.length; i++)
        if (ends[i].ly - ends[i - 1].ly < minGap) ends[i].ly = ends[i - 1].ly + minGap;
      const shift = ends.length ? Math.max(0, ends[ends.length - 1].ly - (h - m.bottom - 6)) : 0;
      ends.forEach(e => { e.ly -= shift; });

      const lx = w - m.right + 16;
      const gEnd = svg.append('g').attr('class', 'end-labels').attr('pointer-events', 'none');
      ends.forEach(e => {
        /* A leader keeps a nudged label attached to its own line. */
        if (Math.abs(e.ly - e.py) > 2)
          gEnd.append('path')
            .attr('d', `M${w - m.right + 3},${e.py}L${lx - 5},${e.ly}`)
            .attr('fill', 'none').attr('stroke', e.s.color)
            .attr('stroke-width', 1).attr('stroke-opacity', .55);
        const node = gEnd.append('text')
          .attr('class', 'end-label')
          .attr('data-key', e.s.key)
          .attr('x', lx)
          .attr('fill', inkFor(e.s.key, t));
        if (chipsCarryValue) {
          node.attr('y', e.ly).attr('dy', '.32em').text(endName(e.s, short));
        } else if (twoLine) {
          node.attr('y', e.ly - 6).attr('dy', '.32em');
          node.append('tspan').attr('x', lx).text(endName(e.s, short));
          node.append('tspan').attr('class', 'val').attr('x', lx).attr('dy', '1.2em')
            .text(endValue(e.s));
        } else {
          node.attr('y', e.ly).attr('dy', '.32em')
            .text(`${endName(e.s, short)} — ${endValue(e.s)}`);
        }
        e.node = node;
      });
    }

    /* ── markers at the selected year, each carrying its own value ──
       The value rides the point rather than the line end, so it is
       unmistakably the selected year's number and it moves when the
       selection moves. */
    if (inRange) {
      const gSel = svg.append('g').attr('class', 'sel-marks').attr('pointer-events', 'none');
      const hits = series
        .map(s => ({ s, v: s.values.find(d => d.year === mark) }))
        .filter(p => p.v);

      hits.forEach(p => drawMark(gSel, p.s.key, x(p.v.year), y(p.v.value), {
        r: compact ? t.markR * .7 : t.markR,
        halo: compact ? t.haloR * .7 : t.haloR,
        haloFill: t.surface,
        fill: p.s.color
      }));

      /* Chips sit above their marker; when two markers are close, the
         lower one flips underneath so the two never overlap. */
      const size = compact ? 11 : 12.5;
      const placed = !chipsCarryValue ? [] : hits
        .map(p => ({ ...p, py: y(p.v.value), px: x(p.v.year), txt: cfg.labelFormat(p.v.value) }))
        .sort((a, b) => a.py - b.py);
      placed.forEach((p, i) => {
        p.below = i > 0 && (p.py - placed[i - 1].py) < (compact ? 22 : 30);
      });

      placed.forEach(p => {
        const cw = measureText(p.txt, size, 600, t.fontBody) + 12;
        const ch = size + 7;
        const cy = p.py + (p.below ? (compact ? 12 : 15) : -(compact ? 12 : 15));
        const cx = Math.max(m.left + cw / 2, Math.min(w - cw / 2 - 2, p.px));
        const g = gSel.append('g').attr('class', 'sel-chip');
        g.append('rect')
          .attr('x', cx - cw / 2).attr('y', cy - ch / 2)
          .attr('width', cw).attr('height', ch).attr('rx', 3)
          .attr('fill', t.surface).attr('stroke', p.s.color).attr('stroke-width', 1);
        g.append('text')
          .attr('x', cx).attr('y', cy).attr('dy', '.34em')
          .attr('text-anchor', 'middle')
          .attr('class', 'sel-chip-val')
          .attr('font-size', size)
          .attr('fill', inkFor(p.s.key, t))
          .text(p.txt);
      });
    }

    const gHover = svg.append('g').attr('class', 'hover-layer').attr('pointer-events', 'none');
    const gEcho = svg.append('g').attr('class', 'echo-layer').attr('pointer-events', 'none');

    xAxis(svg, x, m, w, h, t, { ticks: xTicks });
    yAxis(svg, y, m, t, { ticks: yTicks, format: cfg.tickFormat });

    if (cfg.yTitle)
      svg.append('text').attr('x', m.left).attr('y', 12)
        .attr('class', 'axis-note').attr('fill', t.muted).text(cfg.yTitle);

    /* ── emphasis ──────────────────────────────────────────────
       One function drives hover and keyboard focus alike, so the two
       can never drift apart. */
    function setActive(key) {
      active = key;
      gs.each(function (d) {
        const on = key == null || d.key === key;
        d3.select(this).classed('is-dim', !on)
          .select('path.series-line')
          .attr('stroke-width', key != null && d.key === key ? t.lwActive
                : (d.dashed ? Math.max(1.5, t.lw - 1) : t.lw));
      });
      ends.forEach(e => {
        if (!e.node) return;
        const on = key == null || e.s.key === key;
        e.node
          .attr('opacity', on ? 1 : 0.3)
          .attr('fill', key != null && e.s.key === key ? t.text : inkFor(e.s.key, t))
          .style('font-weight', key != null && e.s.key === key ? 700 : 600);
      });
    }

    /* d3.pointer against the <svg> root returns SVG user units, which is
       the same space the x scale ranges over — so no margin offset is
       added here. Snapping to the nearest year means the reader aims at
       a year, never at a 2.5px line. */
    function yearAt(event) {
      const px = d3.pointer(event, svg.node())[0];
      if (!ok(px)) return null;
      const raw = x.invert(px);
      let best = null, bd = Infinity;
      flat.forEach(v => { const d = Math.abs(v.year - raw); if (d < bd) { bd = d; best = v.year; } });
      return best;
    }

    /** Crosshair, markers and readout for one year. */
    function readout(year, at) {
      gHover.selectAll('*').remove();
      const hits = series
        .map(s => ({ s, v: s.values.find(d => d.year === year) }))
        .filter(p => p.v);
      if (!hits.length) { hideTip(); return; }

      gHover.append('line')
        .attr('x1', x(year)).attr('x2', x(year))
        .attr('y1', m.top).attr('y2', h - m.bottom)
        .attr('stroke', t.faint).attr('stroke-width', 1).attr('stroke-opacity', .55);

      hits.forEach(p => drawMark(gHover, p.s.key, x(p.v.year), y(p.v.value), {
        r: compact ? 4 : 5, halo: compact ? 6.5 : 8, haloFill: t.surface, fill: p.s.color
      }));

      const html = tipHead(academicYear(year)) + hits
        .map(p => tipRow(p.s.label, cfg.tipFormat(p.v.value, p.v), p.s.key)).join('');
      showTipAt(at.x, at.y, html);
    }

    const clearHover = () => { gHover.selectAll('*').remove(); hideTip(); };

    /* ── linked hover ──────────────────────────────────────────
       A partner chart (the two halves of the field drawer) can echo a
       year here: same crosshair, same markers, no second tooltip. That
       makes "what happened to demand, and to admission pressure, in the
       same year" a single reading rather than two. */
    function echo(year) {
      gEcho.selectAll('*').remove();
      if (year == null) return;
      const hits = series.map(s => ({ s, v: s.values.find(d => d.year === year) })).filter(p => p.v);
      if (!hits.length) return;
      gEcho.append('line')
        .attr('x1', x(year)).attr('x2', x(year))
        .attr('y1', m.top).attr('y2', h - m.bottom)
        .attr('stroke', t.faint).attr('stroke-width', 1).attr('stroke-opacity', .55);
      hits.forEach(p => drawMark(gEcho, p.s.key, x(p.v.year), y(p.v.value), {
        r: compact ? 4 : 5, halo: compact ? 6.5 : 8, haloFill: t.surface, fill: p.s.color
      }));
    }
    live = { echo, clearEcho: () => gEcho.selectAll('*').remove() };
    if (syncedYear != null) echo(syncedYear);

    const announce = year => { if (cfg.onHoverYear) cfg.onHoverYear(year); };

    /* ── pointer ── */
    const onMove = e => {
      const yr = yearAt(e);
      if (yr != null) { readout(yr, { x: e.clientX, y: e.clientY }); announce(yr); }
    };
    const onClick = e => { const yr = yearAt(e); if (cfg.onPick && yr != null) cfg.onPick(yr); };
    const onLeave = () => { clearHover(); announce(null); };

    plotHit.on('mousemove', onMove).on('mouseleave', onLeave).on('click', onClick);

    /* ── brushing ──────────────────────────────────────────────
       A single year answers "how many"; a range answers "how much did
       this change". The brush snaps to whole years, and a drag that
       collapses to a point is treated as a click on that year rather
       than as an empty range. */
    if (gBrush) {
      const yrs = [...new Set(flat.map(v => v.year))].sort((a, b) => a - b);
      const snap = v => yrs.reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a, yrs[0]);

      const brush = d3.brushX()
        .extent([[m.left, m.top], [Math.max(m.left + 1, w - m.right), Math.max(m.top + 1, h - m.bottom)]])
        .on('end', function (e) {
          if (!e.sourceEvent) return;                 // programmatic move
          if (!e.selection) {                          // a click, not a drag
            const yr = yearAt(e.sourceEvent);
            if (cfg.onPick && yr != null) cfg.onPick(yr);
            if (cfg.onBrush && brushYears) cfg.onBrush(null);
            return;
          }
          let [a, b] = e.selection.map(v => snap(x.invert(v)));
          if (a > b) [a, b] = [b, a];
          if (cfg.onBrush) cfg.onBrush(a === b ? null : [a, b]);
        });

      gBrush.call(brush);
      gBrush.select('.overlay')
        .on('mousemove.readout', onMove)
        .on('mouseleave.readout', onLeave);
      /* Ink edges and a near-white wash. The brush is a tool, not a
         series, so it wears the utility tone — painting it in the
         university colour made it read as a third line on the chart. */
      gBrush.selectAll('.selection')
        .attr('fill', t.utility).attr('fill-opacity', .07)
        .attr('stroke', t.utility).attr('stroke-opacity', .75).attr('shape-rendering', 'auto');
      gBrush.selectAll('.handle')
        .attr('fill', t.utility).attr('fill-opacity', .8).attr('rx', 2);

      if (brushYears && brushYears.length === 2)
        gBrush.call(brush.move, [x(brushYears[0]), x(brushYears[1])]);
    }

    /* Pointing at a line isolates it; pointing anywhere else in the plot
       still reads out both series. */
    gs.select('path.hit-line')
      .on('mouseenter', (e, d) => setActive(d.key))
      .on('mousemove', onMove)
      .on('mouseleave', () => { setActive(null); onLeave(); })
      .on('click', onClick);

    /* ── keyboard ──
       Focus emphasises the series and reads out its selected year;
       arrows walk the series year by year; Enter picks the year. */
    gs.on('focus', function (e, d) {
      setActive(d.key);
      cursor = (mark != null && d.values.some(v => v.year === mark))
        ? mark : d.values[d.values.length - 1].year;
      const v = d.values.find(p => p.year === cursor);
      const pt = clientPoint(svg.node(), w, h, x(cursor), v ? y(v.value) : m.top);
      readout(cursor, pt); announce(cursor);
    }).on('blur', function () {
      setActive(null); onLeave();
    }).on('keydown', function (e, d) {
      const yrs = d.values.map(v => v.year);
      let i = yrs.indexOf(cursor);
      if (i < 0) i = yrs.length - 1;
      if (e.key === 'ArrowRight') i = Math.min(yrs.length - 1, i + 1);
      else if (e.key === 'ArrowLeft') i = Math.max(0, i - 1);
      else if (e.key === 'Home') i = 0;
      else if (e.key === 'End') i = yrs.length - 1;
      else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (cfg.onPick && cursor != null) cfg.onPick(cursor);
        return;
      } else return;
      e.preventDefault();
      cursor = yrs[i];
      const v = d.values[i];
      const pt = clientPoint(svg.node(), w, h, x(cursor), y(v.value));
      readout(cursor, pt); announce(cursor);
    });

    if (active) setActive(active);
  }

  responsive(draw);
  return {
    render(s, markYear, opts = {}) {
      series = s; mark = markYear;
      active = null; cursor = null;   /* a repaint clears any emphasis */
      xDomain = opts.xDomain || null;
      if ('brush' in opts) brushYears = opts.brush;
      draw();
    },
    /** Echo a partner chart's hovered year onto this one. */
    syncHover(year) {
      syncedYear = year;
      live.echo(year);
    }
  };
}

/* ── 1. SECTOR LINES — historical share, two colours ── */
export function SectorLines(selector, opts = {}) {
  return TimeSeries(selector, {
    height: () => opts.height || 260,
    yScale: () => d3.scaleLinear().domain([0, 100]),
    tickFormat: d => d + '%',
    labelFormat: v => fmt.pct(v) + '%',
    tipFormat: v => fmt.pct(v) + '%',
    yTitle: 'share of students, by institution type',
    midline: true,
    pointValues: opts.pointValues,
    onPick: opts.onPick,
    onHoverYear: opts.onHoverYear
  });
}

/* ── 10. COUNT LINES — degree recipients and first-year entrants ── */
export function CountLines(selector, opts = {}) {
  return TimeSeries(selector, {
    height: () => opts.height || 300,
    yScale: flat => d3.scaleLinear().domain([0, d3.max(flat, d => d.value) * 1.08]).nice(),
    tickFormat: d3.format('~s'),
    labelFormat: v => fmt.num(v),
    tipFormat: v => fmt.num(v),
    yTitle: opts.yTitle || '',
    unit: opts.unit || '',
    pointValues: opts.pointValues,
    brushable: opts.brushable,
    onBrush: opts.onBrush,
    onPick: opts.onPick,
    onHoverYear: opts.onHoverYear
  });
}

/* ── 7. DUAL LINE — drawer detail, same engine at small size ── */
export function DualLine(selector, opts = {}) {
  return TimeSeries(selector, {
    height: () => opts.height || 160,
    compact: true,
    yScale: flat => d3.scaleLinear().domain([0, d3.max(flat, d => d.value) * 1.15]).nice(),
    tickFormat: opts.yFormat || (d => d + '%'),
    labelFormat: opts.tipFormat || (v => fmt.pct(v) + '%'),
    tipFormat: (v, d) => (opts.tipFormat || (x => fmt.pct(x) + '%'))(v) +
      (d && d.raw != null ? ' · ' + fmt.num(d.raw) : ''),
    pointValues: opts.pointValues,
    onPick: opts.onPick,
    onHoverYear: opts.onHoverYear
  });
}

/* ── 12. TREND LINE — single series (women, universities only) ── */
export function TrendLine(selector, opts = {}) {
  let values = [];
  function draw() {
    if (!values.length) return;
    const t = theme();
    const w = widthOf(selector), h = opts.height || 180;
    const m = { top: 20, right: 18, bottom: 34, left: 48 };
    const svg = svgIn(selector, w, h, t);
    const x = d3.scaleLinear().domain(d3.extent(values, d => d.year)).range([m.left, w - m.right]);
    const y = d3.scaleLinear().domain(opts.domain || [0, 100]).range([h - m.bottom, m.top]);

    yGrid(svg, y, m, w, t, 4);
    if (opts.ref != null) {
      svg.append('line').attr('x1', m.left).attr('x2', w - m.right)
        .attr('y1', y(opts.ref)).attr('y2', y(opts.ref))
        .attr('stroke', t.selection).attr('stroke-dasharray', '4 4').attr('stroke-opacity', .5);
      svg.append('text').attr('x', w - m.right).attr('y', y(opts.ref) - 6).attr('text-anchor', 'end')
        .attr('class', 'axis-note').attr('fill', t.muted).text('parity');
    }
    svg.append('path').datum(values).attr('class', 'series-line')
      .attr('fill', 'none').attr('stroke', opts.color || t.uni).attr('stroke-width', t.lw)
      .attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round')
      .attr('d', d3.line().x(d => x(d.year)).y(d => y(d.value)).curve(d3.curveMonotoneX));

    xAxis(svg, x, m, w, h, t, { ticks: 6 });
    yAxis(svg, y, m, t, { ticks: 4, format: d => d + '%' });

    const gHover = svg.append('g').attr('pointer-events', 'none');
    scrub(svg, m, w, h, {
      move: function (e) {
        const yr = x.invert(d3.pointer(e, this)[0] + m.left);
        const v = values.reduce((a, b) => Math.abs(b.year - yr) < Math.abs(a.year - yr) ? b : a);
        gHover.selectAll('*').remove();
        drawMark(gHover, 'University', x(v.year), y(v.value),
          { r: 5, halo: 8, haloFill: t.surface, fill: opts.color || t.uni });
        showTip(e, tipHead(academicYear(v.year)) +
          tipRow(opts.label || 'Women', fmt.pct(v.value) + '%') +
          (v.raw != null ? tipRow('Recipients', fmt.num(v.raw)) : ''));
      },
      leave: () => { gHover.selectAll('*').remove(); hideTip(); }
    });
  }
  responsive(draw);
  return { render(v) { values = v; draw(); } };
}

/* ══════════════════════════════════════════════════════════════════
   Categorical charts
   ══════════════════════════════════════════════════════════════════ */

/** Selection and hover for a row-based chart: a tinted band plus an
 *  outline, so selection never rests on colour alone. */
/** The band behind a row. A selected row gets a soft tint and nothing
 *  else — the emphasis is carried by the marks staying saturated while
 *  the rest fade, not by a box drawn around the winner. */
function rowBand(g, o) {
  const { t, selected, zebra, x, y, w, h, rx } = o;
  g.append('rect').attr('class', 'row-band')
    .attr('x', x).attr('y', y).attr('width', w).attr('height', h).attr('rx', rx || 4)
    .attr('data-zebra', zebra ? '1' : '0')
    .attr('fill', bandFill(t, selected, zebra, false))
    .attr('stroke', 'none');
}

/* Selection outranks hover, hover outranks the zebra band. Every state is
   a wash on the same rectangle, so they can never stack up. */
function bandFill(t, selected, zebra, hovered) {
  if (selected) return t.tint;
  if (hovered) return t.hover;
  return zebra ? t.zebra : 'transparent';
}

/** WCAG relative luminance, then the WCAG contrast ratio between two
 *  colours. Used to pick an ink for a filled cell by measurement instead
 *  of by a hard-coded step index, so retuning a ramp cannot silently
 *  leave unreadable labels behind. */
function luminance(color) {
  const c = d3.color(color);
  if (!c) return 0;
  const ch = [c.r, c.g, c.b].map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function contrast(a, b) {
  const la = luminance(a), lb = luminance(b);
  const hi = Math.max(la, lb), lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/** Mix a colour toward the surface: a lighter, less saturated version of
 *  the same hue rather than a grey. */
function mix(color, surface, amount) {
  try {
    const c = d3.interpolateRgb(color, surface)(amount);
    return c || color;
  } catch (_) { return color; }
}

/** What a chart shows instead of marks when the selected year has no
 *  data for it. Replaces the chart's contents, so a stale render from
 *  another year can never sit under the wrong heading. */
export function emptyState(selector, o) {
  const box = d3.select(selector).html('').append('div').attr('class', 'chart-empty');
  box.append('p').attr('class', 'chart-empty-title').text(o.title);
  if (o.detail) box.append('p').attr('class', 'chart-empty-detail').text(o.detail);
  if (o.actionLabel && o.onAction)
    box.append('button')
      .attr('type', 'button').attr('class', 'chart-empty-action')
      .text(o.actionLabel)
      .on('click', o.onAction);
}

/** Focus + context.
 *
 *  A selection makes one row prominent WITHOUT hiding the rest: the other
 *  rows drop to a readable 0.45 rather than disappearing, because the
 *  point of selecting a field is to see where it sits relative to the
 *  others. Overview → select → focus → compare, not select → hide. */
/* How far a context mark travels toward the surface. Far enough to sit
   behind the selection, not so far that the row loses its colour: a
   university bar still reads teal and a college bar still reads gold. */
const CONTEXT_MIX = 0.52;
const CONTEXT_VALUE_MIX = 0.4;

function focusContext(g, anySelected, isSelected, t) {
  /* The emphasis is a LIGHTNESS step on the mark's own hue, not opacity
     and not grey. Two things stay untouched: the row's name, which keeps
     full contrast so the chart never looks dead, and the mark's identity
     colour, which only lightens. */
  g.classed('is-context', d => anySelected && !isSelected(d))
    .attr('opacity', null)
    .each(function (d) {
      const dim = anySelected && !isSelected(d);
      const row = d3.select(this);

      row.selectAll('rect:not(.row-band), circle, path, line').each(function () {
        const el = d3.select(this);
        ['fill', 'stroke'].forEach(prop => {
          const now = el.attr(prop);
          if (!now || now === 'none' || now === 'transparent') return;
          if (el.attr('data-base-' + prop) == null) el.attr('data-base-' + prop, now);
          const base = el.attr('data-base-' + prop);
          el.attr(prop, dim ? mix(base, t.surface, CONTEXT_MIX) : base);
        });
        el.attr('opacity', null);
      });

      row.selectAll('text.bar-val').each(function () {
        const el = d3.select(this);
        if (el.attr('data-base-fill') == null) el.attr('data-base-fill', el.attr('fill'));
        const base = el.attr('data-base-fill');
        el.attr('fill', dim ? mix(base, t.surface, CONTEXT_VALUE_MIX) : base).attr('opacity', null);
      });

      row.selectAll('text.row-label').attr('opacity', 1);
    });
}

/** A full-bleed target behind the rows, so clicking empty chart space
 *  clears the selection instead of doing nothing. */
function clearTarget(svg, w, h, onClear) {
  const r = svg.append('rect').attr('class', 'hit clear-target')
    .attr('x', 0).attr('y', 0).attr('width', w).attr('height', h)
    .attr('fill', 'transparent').attr('stroke', 'none')
    .on('mousemove', hideTip);
  if (onClear) r.style('cursor', 'default').on('click', () => onClear());
  return r;
}

function paintBand(node, cfg, d, hovered) {
  const band = d3.select(node).select('rect.row-band');
  band.attr('fill', bandFill(cfg.t, cfg.isSelected(d), band.attr('data-zebra') === '1', hovered));
}

/** Wire pointer + keyboard selection onto a row group. */
function pickable(g, cfg) {
  g.attr('class', 'pick-row')
    .attr('tabindex', d => cfg.enabled(d) ? 0 : null)
    .attr('role', d => cfg.enabled(d) ? 'button' : null)
    .attr('aria-label', d => cfg.enabled(d) ? cfg.label(d) : null)
    .style('cursor', d => cfg.enabled(d) ? 'pointer' : 'default')
    .on('mousemove', (e, d) => showTip(e, cfg.tooltip(d)))
    .on('mouseenter', function (e, d) { paintBand(this, cfg, d, true); })
    .on('mouseleave', function (e, d) { hideTip(); paintBand(this, cfg, d, false); })
    .on('click', (e, d) => { if (cfg.enabled(d)) cfg.select(d); })
    /* Keyboard focus gets the same teal ring the rest of the interface
       uses, at 2px — a CSS outline on an SVG <g> is not painted
       consistently across browsers, so the ring is drawn as a stroke. */
    .on('focus', function (e, d) {
      const box = this.getBoundingClientRect();
      showTipAt(box.left + box.width * .5, box.top + box.height, cfg.tooltip(d));
      d3.select(this).select('rect.row-band')
        .attr('stroke', cfg.t.uni).attr('stroke-width', 2).attr('stroke-dasharray', null);
    })
    .on('blur', function (e, d) {
      hideTip();
      d3.select(this).select('rect.row-band')
        .attr('stroke-dasharray', null)
        .attr('stroke', 'none').attr('stroke-width', 0);
    })
    .on('keydown', (e, d) => {
      if ((e.key === 'Enter' || e.key === ' ') && cfg.enabled(d)) {
        e.preventDefault(); cfg.select(d);
      }
    });
}

/* ── 3. MIRROR BARS — field specialisation ── */
export function MirrorBars(selector, opts = {}) {
  const cfg = { onSelect: () => {}, ...opts };
  let rows = [], selected = null;
  function draw() {
    if (!rows.length) return;
    const t = theme();
    const w = widthOf(selector), rowH = 30;
    /* Outer gutters hold the value labels that sit beyond each bar's
       end. Without them the longest bar pushes its own label off the
       SVG and the leading digit is silently clipped. */
    const valW = Math.ceil(widestText(
      rows.flatMap(d => [fmt.pct(d.uni) + '%', fmt.pct(d.col) + '%']), 12, 600, t.fontBody)) + 14;
    const m = { top: 44, right: valW, bottom: 38, left: valW };
    /* The centre column is sized to the widest field name, so a long
       label never runs into the bars on either side. */
    const centre = Math.min(w * .42,
      Math.max(150, widestText(rows.map(d => d.field_en), 13, 600, t.fontBody) + 28));
    const h = m.top + rows.length * rowH + m.bottom;
    const svg = svgIn(selector, w, h, t);
    const sorted = [...rows].sort((a, b) => (b.uni - b.col) - (a.uni - a.col));
    const max = d3.max(rows, d => Math.max(d.uni, d.col)) * 1.06;
    const half = (w - m.left - m.right - centre) / 2;
    const xU = d3.scaleLinear().domain([0, max]).range([m.left + half, m.left]);
    const xC = d3.scaleLinear().domain([0, max]).range([w - m.right - half, w - m.right]);
    const y = d3.scaleBand().domain(sorted.map(d => d.field_key)).range([m.top, h - m.bottom]).padding(.3);

    svg.append('text').attr('x', m.left + half).attr('y', 20).attr('text-anchor', 'end')
      .attr('class', 'col-head').attr('fill', t.uniDark).text('UNIVERSITIES');
    svg.append('text').attr('x', w - m.right - half).attr('y', 20)
      .attr('class', 'col-head').attr('fill', t.colDark).text('ACADEMIC COLLEGES');

    /* Every row is selectable in its own chart. Whether that selection
       also travels to the applicant charts is decided by the published
       crosswalk, not here — a row is never made unclickable just because
       the other table happens to group it differently. */
    const selectable = () => true;
    const hasExactCounterpart = d => (d.members || []).length === 1;

    const tip = d => tipHead(d.field_en) +
      tipRow('Universities', fmt.pct(d.uni) + '%', 'University') +
      tipRow('Academic colleges', fmt.pct(d.col) + '%', 'Academic College') +
      TIP_RULE +
      tipRow('Difference', (d.uni - d.col >= 0 ? '+' : '−') + fmt.pct(Math.abs(d.uni - d.col)) + ' pp') +
      tipRow('Students', `${fmt.num(d.uniN)} · ${fmt.num(d.colN)}`) +
      (hasExactCounterpart(d) ? ''
        : tipNote('The applicant tables split this category, so selecting it highlights this chart only.'));

    clearTarget(svg, w, h, cfg.onClear);
    const g = svg.append('g').selectAll('g').data(sorted, d => d.field_key).join('g');
    pickable(g, {
      t,
      enabled: selectable,
      isSelected: d => d.field_key === selected,
      label: d => `${d.field_en}: universities ${fmt.pct(d.uni)} percent, academic colleges ${fmt.pct(d.col)} percent. Select to focus this field.`,
      tooltip: tip,
      select: d => cfg.onSelect(d)
    });

    g.each(function (d) {
      rowBand(d3.select(this), {
        t, selected: d.field_key === selected, zebra: sorted.indexOf(d) % 2 === 1,
        x: m.left - 4, y: y(d.field_key) - 4,
        w: w - m.left - m.right + 8, h: y.bandwidth() + 8
      });
    });

    g.append('rect').attr('y', d => y(d.field_key)).attr('height', y.bandwidth())
      .attr('fill', t.uni).attr('rx', t.barR)
      .attr('fill-opacity', d => d.field_key === selected ? 1 : .9)
      .transition().duration(420).attr('x', d => xU(d.uni)).attr('width', d => Math.max(0, xU(0) - xU(d.uni)));
    g.append('rect').attr('y', d => y(d.field_key)).attr('height', y.bandwidth())
      .attr('fill', t.col).attr('rx', t.barR).attr('x', xC(0))
      .attr('fill-opacity', d => d.field_key === selected ? 1 : .9)
      .transition().duration(420).attr('width', d => Math.max(0, xC(d.col) - xC(0)));

    g.append('text').attr('x', w / 2).attr('y', d => y(d.field_key) + y.bandwidth() / 2).attr('dy', '.32em')
      .attr('text-anchor', 'middle').attr('class', 'row-label')
      .attr('fill', t.text)
      .style('font-weight', d => d.field_key === selected ? 600 : 400)
      .text(d => fitText(d.field_en, centre - 12, 13, 600, t.fontBody));
    g.append('text').attr('class', 'bar-val').attr('fill', t.uniDark)
      .attr('x', d => xU(d.uni) - 7).attr('y', d => y(d.field_key) + y.bandwidth() / 2)
      .attr('dy', '.32em').attr('text-anchor', 'end').text(d => fmt.pct(d.uni) + '%');
    g.append('text').attr('class', 'bar-val').attr('fill', t.colDark)
      .attr('x', d => xC(d.col) + 7).attr('y', d => y(d.field_key) + y.bandwidth() / 2)
      .attr('dy', '.32em').text(d => fmt.pct(d.col) + '%');

    svg.append('text').attr('x', w / 2).attr('y', h - 10).attr('text-anchor', 'middle')
      .attr('class', 'axis-note').attr('fill', t.muted)
      .text('share of each institution type’s own first-year students');

    /* Applied last: the marks have to exist before they can be faded. */
    focusContext(g, selected != null, d => d.field_key === selected, t);
  }
  responsive(draw);
  return { render(r, sel) { rows = r; selected = sel; draw(); } };
}

/* ── 3b. FIELD SCATTER — the same two shares, read as one position ──
   The mirrored bars answer "how big is this field on each side" eleven
   times over; the scatter answers "which side is this field's home" in
   one look. A point on the diagonal is taught in the same proportion by
   both; distance from the diagonal is how lopsided the field is, and the
   side it falls on says which way.

   Colour follows the institution palette rather than inventing a third
   hue: a point that leans to colleges is gold, one that leans to
   universities is teal. Position carries the magnitude; colour only
   repeats the direction already visible from the diagonal. */
export function FieldScatter(selector, opts = {}) {
  const cfg = { onSelect: () => {}, onClear: null, ...opts };
  let rows = [], selected = null;

  function draw() {
    if (!rows.length) return;
    const t = theme();
    const w = widthOf(selector);
    const h = Math.max(300, Math.min(w, opts.height || 430));
    const m = { top: 26, right: 20, bottom: 46, left: 52 };
    const svg = svgIn(selector, w, h, t);

    const max = (d3.max(rows, d => Math.max(d.uni, d.col)) || 1) * 1.12;
    const x = d3.scaleLinear().domain([0, max]).range([m.left, w - m.right]);
    const y = d3.scaleLinear().domain([0, max]).range([h - m.bottom, m.top]);

    svg.append('g').attr('class', 'grid').selectAll('line').data(x.ticks(6)).join('line')
      .attr('x1', x).attr('x2', x).attr('y1', m.top).attr('y2', h - m.bottom)
      .attr('stroke', t.grid).attr('stroke-width', 1);
    svg.append('g').attr('class', 'grid').selectAll('line').data(y.ticks(6)).join('line')
      .attr('x1', m.left).attr('x2', w - m.right).attr('y1', y).attr('y2', y)
      .attr('stroke', t.grid).attr('stroke-width', 1);

    /* The parity diagonal: equal share on both sides. */
    svg.append('line')
      .attr('x1', x(0)).attr('y1', y(0)).attr('x2', x(max)).attr('y2', y(max))
      .attr('stroke', t.selection).attr('stroke-dasharray', '5 4').attr('stroke-opacity', .45);
    svg.append('text')
      .attr('x', x(max) - 6).attr('y', y(max) + 15).attr('text-anchor', 'end')
      .attr('class', 'axis-note').attr('fill', t.muted).text('equal share in both');

    svg.append('text').attr('x', m.left + 6).attr('y', m.top + 12)
      .attr('class', 'col-head').attr('fill', t.colDark).text('\u25B2 LEANS COLLEGES');
    svg.append('text').attr('x', w - m.right - 6).attr('y', h - m.bottom - 8)
      .attr('text-anchor', 'end')
      .attr('class', 'col-head').attr('fill', t.uniDark).text('LEANS UNIVERSITIES \u25BC');

    clearTarget(svg, w, h, cfg.onClear);

    const sideOf = d => d.col > d.uni ? 'Academic College' : 'University';
    const tip = d => tipHead(d.field_en) +
      tipRow('Universities', fmt.pct(d.uni) + '%', 'University') +
      tipRow('Academic colleges', fmt.pct(d.col) + '%', 'Academic College') +
      '<div class="t-rule"></div>' +
      tipRow('Difference', `${fmt.pct(Math.abs(d.uni - d.col))} pp`) +
      tipNote(Math.abs(d.uni - d.col) < 0.5
        ? 'Taught in about the same proportion by both.'
        : `A larger share of first-year students at ${d.col > d.uni ? 'academic colleges' : 'universities'}.`);

    const g = svg.append('g').selectAll('g').data(rows, d => d.field_key).join('g');
    pickable(g, {
      t,
      enabled: () => true,
      isSelected: d => d.field_key === selected,
      label: d => `${d.field_en}: universities ${fmt.pct(d.uni)} percent, academic colleges ${fmt.pct(d.col)} percent. Select to focus this field.`,
      tooltip: tip,
      select: d => cfg.onSelect(d)
    });

    /* A generous invisible hit area \u2014 an 8px dot is a pinpoint. */
    g.append('circle').attr('class', 'hit')
      .attr('cx', d => x(d.uni)).attr('cy', d => y(d.col)).attr('r', 15)
      .attr('fill', 'transparent');
    g.append('circle')
      .attr('cx', d => x(d.uni)).attr('cy', d => y(d.col)).attr('r', 6.5)
      .attr('fill', d => fillFor(sideOf(d), t))
      .attr('stroke', t.surface).attr('stroke-width', 1.75);

    /* Label the most lopsided fields and whatever is selected; labelling
       all eleven would bury the pattern the chart exists to show.
       Each label sits above its own point, centred and clamped inside
       the plot, and is dropped if it would land on one already placed —
       every value stays reachable from the tooltip either way. */
    const SIZE = 11.5;
    const ranked = [...rows].sort((a, b) => Math.abs(b.uni - b.col) - Math.abs(a.uni - a.col));
    const wanted = ranked.slice(0, opts.labels || 5).map(d => d.field_key);
    if (selected && !wanted.includes(selected)) wanted.unshift(selected);

    const placed = [];
    const boxes = [];
    wanted.forEach(key => {
      const d = rows.find(r => r.field_key === key);
      if (!d) return;
      const txt = d.field_en;
      const tw = measureText(txt, SIZE, 600, t.fontBody);
      const cx = Math.max(m.left + tw / 2 + 2, Math.min(w - m.right - tw / 2 - 2, x(d.uni)));
      const cy = y(d.col) - 13;
      const box = { x0: cx - tw / 2, x1: cx + tw / 2, y0: cy - SIZE, y1: cy + 4 };
      const clash = boxes.some(b => !(box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1));
      if (clash && key !== selected) return;
      boxes.push(box);
      placed.push({ d, cx, cy, txt });
    });

    const gLab = svg.append('g').attr('class', 'scatter-labels').attr('pointer-events', 'none');
    placed.forEach(p => {
      /* Clamping a label inside the plot can slide it away from its own
         point; a short leader keeps the two attached. */
      const px = x(p.d.uni), py = y(p.d.col);
      if (Math.abs(p.cx - px) > 8)
        gLab.append('path')
          .attr('d', `M${px},${py - 8}L${p.cx},${p.cy + 4}`)
          .attr('fill', 'none')
          .attr('stroke', t.faint).attr('stroke-width', 1).attr('stroke-opacity', .7);
      gLab.append('text')
        .attr('x', p.cx).attr('y', p.cy).attr('text-anchor', 'middle')
        .attr('font-size', SIZE).attr('font-family', t.fontBody)
        .attr('paint-order', 'stroke').attr('stroke', t.surface).attr('stroke-width', 3)
        .attr('fill', t.text)
        .style('font-weight', p.d.field_key === selected ? 700 : 600)
        .text(p.txt);
    });

    xAxis(svg, x, m, w, h, t, { ticks: 6, format: d => d + '%' });
    yAxis(svg, y, m, t, { ticks: 6, format: d => d + '%' });
    svg.append('text').attr('x', (m.left + w - m.right) / 2).attr('y', h - 6)
      .attr('text-anchor', 'middle').attr('class', 'axis-note').attr('fill', t.muted)
      .text('share at universities');
    svg.append('text').attr('transform', 'rotate(-90)')
      .attr('x', -(m.top + h - m.bottom) / 2).attr('y', 13)
      .attr('text-anchor', 'middle').attr('class', 'axis-note').attr('fill', t.muted)
      .text('share at academic colleges');

    focusContext(g, selected != null, d => d.field_key === selected, t);
  }

  responsive(draw);
  return { render(r, sel) { rows = r; selected = sel; draw(); } };
}

/* ── 4. RANKED PAIRS — Demand mode ── */
export function RankedPairs(selector, opts = {}) {
  const cfg = { onSelect: () => {}, ...opts };
  let rows = [], selected = null;
  function draw() {
    if (!rows.length) return;
    const t = theme();
    const w = widthOf(selector);
    const gutter = labelGutter(rows.map(d => d.field_en), w, t);
    const m = { top: 34, right: 70, bottom: 40, left: gutter };
    const h = m.top + rows.length * 36 + m.bottom;
    const svg = svgIn(selector, w, h, t);
    const sorted = [...rows].sort((a, b) => Math.max(b.uniD, b.colD) - Math.max(a.uniD, a.colD));
    const x = d3.scaleLinear().domain([0, d3.max(rows, d => Math.max(d.uniD, d.colD)) * 1.1])
      .range([m.left, w - m.right]);
    const y = d3.scaleBand().domain(sorted.map(d => d.field_key)).range([m.top, h - m.bottom]).padding(.3);

    svg.append('g').attr('class', 'grid').selectAll('line').data(x.ticks(5)).join('line')
      .attr('x1', x).attr('x2', x).attr('y1', m.top - 6).attr('y2', h - m.bottom)
      .attr('stroke', t.grid).attr('stroke-width', 1);
    svg.append('line').attr('x1', x(0)).attr('x2', x(0))
      .attr('y1', m.top - 6).attr('y2', h - m.bottom).attr('stroke', t.axis).attr('stroke-width', 1);

    clearTarget(svg, w, h, cfg.onClear);
    const g = svg.append('g').selectAll('g').data(sorted, d => d.field_key).join('g');
    pickable(g, {
      t,
      enabled: () => true,
      isSelected: d => d.field_key === selected,
      label: d => `${d.field_en}: universities ${fmt.pct(d.uniD)} percent of applicants, academic colleges ${fmt.pct(d.colD)} percent. Select to open its history.`,
      tooltip: cfg.tooltip,
      select: d => cfg.onSelect(d)
    });

    g.each(function (d) {
      rowBand(d3.select(this), {
        t, selected: d.field_key === selected, zebra: sorted.indexOf(d) % 2 === 1,
        x: 6, y: y(d.field_key) - 5, w: w - 12, h: y.bandwidth() + 10
      });
    });

    const bh = y.bandwidth() / 2 - 2;   /* 2px surface gap between the pair */
    g.append('rect').attr('x', x(0)).attr('height', bh).attr('fill', t.uni).attr('rx', t.barR)
      .attr('y', d => y(d.field_key)).attr('width', 0)
      .transition().duration(420).attr('width', d => Math.max(0, x(d.uniD) - x(0)));
    g.append('rect').attr('x', x(0)).attr('height', bh).attr('fill', t.col).attr('rx', t.barR)
      .attr('y', d => y(d.field_key) + bh + 4).attr('width', 0)
      .transition().duration(420).attr('width', d => Math.max(0, x(d.colD) - x(0)));

    g.append('text').attr('x', m.left - 14).attr('y', d => y(d.field_key) + y.bandwidth() / 2)
      .attr('dy', '.32em').attr('text-anchor', 'end').attr('class', 'row-label')
      .attr('fill', t.text)
      .style('font-weight', d => d.field_key === selected ? 600 : 400)
      .text(d => fitText(d.field_en, m.left - 18, 13, 600, t.fontBody));
    g.append('text').attr('class', 'bar-val').attr('fill', t.uniDark)
      .attr('x', d => x(d.uniD) + 6).attr('y', d => y(d.field_key) + bh / 2).attr('dy', '.32em')
      .text(d => fmt.pct(d.uniD) + '%');
    g.append('text').attr('class', 'bar-val').attr('fill', t.colDark)
      .attr('x', d => x(d.colD) + 6).attr('y', d => y(d.field_key) + bh * 1.5 + 4).attr('dy', '.32em')
      .text(d => fmt.pct(d.colD) + '%');

    xAxis(svg, x, m, w, h, t, { ticks: 5, format: d => d + '%', dy: 6 });
    svg.append('text').attr('x', m.left).attr('y', 14).attr('class', 'col-head').attr('fill', t.muted)
      .text(fitCaption([
        'SHARE OF THAT INSTITUTION TYPE’S APPLICANTS',
        'SHARE OF THAT TYPE’S APPLICANTS',
        'SHARE OF APPLICANTS'
      ], w - m.left - m.right, 11, 600, t.fontBody));

    focusContext(g, selected != null, d => d.field_key === selected, t);
  }
  responsive(draw);
  return { render(r, sel) { rows = r; selected = sel; draw(); } };
}

/* ── 5. PRESSURE DUMBBELL — Admission Pressure mode ── */
export function PressureDumbbell(selector, opts = {}) {
  const cfg = { onSelect: () => {}, ...opts };
  let rows = [], selected = null, sortBy = 'value';
  function draw() {
    if (!rows.length) return;
    const t = theme();
    const w = widthOf(selector);
    const gutter = labelGutter(rows.map(d => d.field_en), w, t);
    const m = { top: 34, right: 74, bottom: 44, left: gutter };
    const h = m.top + rows.length * 34 + m.bottom;
    const svg = svgIn(selector, w, h, t);
    const sorted = [...rows].sort(sortBy === 'gap'
      ? (a, b) => Math.abs(b.uniC - b.colC) - Math.abs(a.uniC - a.colC)
      : (a, b) => Math.max(b.uniC, b.colC) - Math.max(a.uniC, a.colC));
    const ext = d3.extent(rows.flatMap(d => [d.uniC, d.colC]));
    const x = d3.scaleLinear().domain([ext[0] * .9, ext[1] * 1.06]).nice().range([m.left, w - m.right]);
    const y = d3.scaleBand().domain(sorted.map(d => d.field_key)).range([m.top, h - m.bottom]).padding(.34);
    const mid = d => y(d.field_key) + y.bandwidth() / 2;

    svg.append('g').attr('class', 'grid').selectAll('line').data(x.ticks(6)).join('line')
      .attr('x1', x).attr('x2', x).attr('y1', m.top - 6).attr('y2', h - m.bottom)
      .attr('stroke', t.grid).attr('stroke-width', 1);

    clearTarget(svg, w, h, cfg.onClear);
    const g = svg.append('g').selectAll('g').data(sorted, d => d.field_key).join('g');
    pickable(g, {
      t,
      enabled: () => true,
      isSelected: d => d.field_key === selected,
      label: d => `${d.field_en}: universities ${fmt.ratio(d.uniC)} applicants per place, academic colleges ${fmt.ratio(d.colC)}. Select to open its history.`,
      tooltip: cfg.tooltip,
      select: d => cfg.onSelect(d)
    });

    g.each(function (d) {
      rowBand(d3.select(this), {
        t, selected: d.field_key === selected, zebra: sorted.indexOf(d) % 2 === 1,
        x: 6, y: y(d.field_key) - 5, w: w - 12, h: y.bandwidth() + 10
      });
    });

    g.append('line').attr('stroke', t.border).attr('stroke-width', 3).attr('stroke-linecap', 'round')
      .attr('y1', mid).attr('y2', mid)
      .attr('x1', d => x(Math.min(d.uniC, d.colC))).attr('x2', d => x(Math.min(d.uniC, d.colC)))
      .transition().duration(420).attr('x2', d => x(Math.max(d.uniC, d.colC)));

    /* Hollow marks flag fields with under 200 applicants, where the
       ratio rests on very few places. */
    [['colC', 'Academic College'], ['uniC', 'University']].forEach(([k, sector]) => {
      g.each(function (d) {
        const gg = d3.select(this);
        const cx = x(d[k]);
        if (!ok(cx)) return;
        const node = gg.append('path')
          .attr('d', markPath(sector, t.markR))
          .attr('transform', `translate(${x(x.domain()[0])},${mid(d)})`)
          .attr('fill', d.small ? t.surface : fillFor(sector, t))
          .attr('stroke', fillFor(sector, t))
          .attr('stroke-width', d.small ? 1.75 : 0);
        node.transition().duration(420).attr('transform', `translate(${cx},${mid(d)})`);
      });
    });

    g.append('text').attr('x', m.left - 14).attr('y', mid).attr('dy', '.32em')
      .attr('text-anchor', 'end').attr('class', 'row-label').attr('fill', t.text)
      .style('font-weight', d => d.field_key === selected ? 600 : 400)
      .text(d => fitText(d.field_en, m.left - 18, 13, 600, t.fontBody));
    g.append('text').attr('class', 'bar-val').attr('x', w - m.right + 10).attr('y', mid).attr('dy', '.32em')
      .attr('fill', d => d.uniC > d.colC ? t.uniDark : t.colDark)
      .text(d => fmt.ratio(Math.abs(d.uniC - d.colC)));

    xAxis(svg, x, m, w, h, t, { ticks: 6, format: fmt.ratio, dy: 6 });
    svg.append('text').attr('x', m.left).attr('y', 14).attr('class', 'col-head').attr('fill', t.muted)
      .text(fitCaption([
        'APPLICANTS PER ACCEPTED STUDENT · HIGHER = TIGHTER',
        'APPLICANTS PER PLACE · HIGHER = TIGHTER',
        'APPLICANTS PER PLACE'
      ], w - m.left - m.right, 11, 600, t.fontBody));
    svg.append('text').attr('x', w - m.right + 10).attr('y', m.top - 10)
      .attr('class', 'row-sub').attr('fill', t.muted).text('gap');

    focusContext(g, selected != null, d => d.field_key === selected, t);
  }
  responsive(draw);
  return { render(r, sel, sort) { rows = r; selected = sel; if (sort) sortBy = sort; draw(); } };
}

/* ── 6. DIVERGING GAP — the two numbers, subtracted ── */
export function DivergingGap(selector, opts = {}) {
  const cfg = { onSelect: () => {}, format: fmt.pct, ...opts };
  let rows = [], selected = null;
  function draw() {
    if (!rows.length) return;
    const t = theme();
    const w = widthOf(selector);
    const gutter = labelGutter(rows.map(d => d.field_en), w, t);
    const m = { top: 42, right: 34, bottom: 40, left: gutter };
    const h = m.top + rows.length * 34 + m.bottom;
    const svg = svgIn(selector, w, h, t);
    const sorted = [...rows].sort((a, b) => b.gap - a.gap);
    const mx = d3.max(rows, d => Math.abs(d.gap)) * 1.18;
    const x = d3.scaleLinear().domain([-mx, mx]).range([m.left, w - m.right]);
    const y = d3.scaleBand().domain(sorted.map(d => d.field_key)).range([m.top, h - m.bottom]).padding(.32);

    svg.append('text').attr('x', x(-mx * .55)).attr('y', 17).attr('text-anchor', 'middle')
      .attr('class', 'col-head').attr('fill', t.colDark).text('◀ COLLEGE HIGHER');
    svg.append('text').attr('x', x(mx * .55)).attr('y', 17).attr('text-anchor', 'middle')
      .attr('class', 'col-head').attr('fill', t.uniDark).text('UNIVERSITY HIGHER ▶');

    clearTarget(svg, w, h, cfg.onClear);
    const g = svg.append('g').selectAll('g').data(sorted, d => d.field_key).join('g');
    pickable(g, {
      t,
      enabled: () => true,
      isSelected: d => d.field_key === selected,
      label: d => `${d.field_en}: gap ${cfg.format(Math.abs(d.gap))}, ${d.gap >= 0 ? 'universities' : 'academic colleges'} higher. Select to open its history.`,
      tooltip: cfg.tooltip,
      select: d => cfg.onSelect(d)
    });

    g.each(function (d) {
      rowBand(d3.select(this), {
        t, selected: d.field_key === selected, zebra: sorted.indexOf(d) % 2 === 1,
        x: 6, y: y(d.field_key) - 5, w: w - 12, h: y.bandwidth() + 10
      });
    });

    g.append('rect').attr('y', d => y(d.field_key)).attr('height', y.bandwidth()).attr('rx', t.barR)
      .attr('fill', d => d.gap >= 0 ? t.uni : t.col).attr('x', x(0)).attr('width', 0)
      .transition().duration(420)
      .attr('x', d => d.gap >= 0 ? x(0) : x(d.gap)).attr('width', d => Math.abs(x(d.gap) - x(0)));

    g.append('text').attr('x', m.left - 14).attr('y', d => y(d.field_key) + y.bandwidth() / 2)
      .attr('dy', '.32em').attr('text-anchor', 'end').attr('class', 'row-label').attr('fill', t.text)
      .style('font-weight', d => d.field_key === selected ? 600 : 400)
      .text(d => fitText(d.field_en, m.left - 18, 13, 600, t.fontBody));
    g.append('text').attr('class', 'bar-val')
      .attr('x', d => d.gap >= 0 ? x(d.gap) + 6 : x(d.gap) - 6)
      .attr('y', d => y(d.field_key) + y.bandwidth() / 2).attr('dy', '.32em')
      .attr('text-anchor', d => d.gap >= 0 ? 'start' : 'end')
      .attr('fill', d => d.gap >= 0 ? t.uniDark : t.colDark)
      .text(d => (d.gap >= 0 ? '+' : '−') + cfg.format(Math.abs(d.gap)) + (cfg.unit || ''));

    svg.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', m.top - 8).attr('y2', h - m.bottom)
      .attr('stroke', t.selection).attr('stroke-width', 1.25);
    xAxis(svg, x, m, w, h, t, { ticks: 7, format: d => cfg.format(Math.abs(d)), dy: 6 });

    focusContext(g, selected != null, d => d.field_key === selected, t);
  }
  responsive(draw);
  return { render(r, sel) { rows = r; selected = sel; draw(); } };
}

/* ── 2. STACKED PAIR — first-year vs continuing, one bar per sector ──
   Part-to-whole within each sector, so the two bars stay comparable
   even though the sectors are different sizes. */
export function StackedPair(selector, opts = {}) {
  let rows = [];
  function draw() {
    if (!rows.length) return;
    const t = theme();
    const w = widthOf(selector);
    /* Below ~560px the left gutter would eat half the chart, so the row
       label moves above its own bar and the whole width goes to the
       data. Same chart, same encoding — just a narrower frame. */
    const narrow = w < 560;
    const barH = 52, gap = narrow ? 62 : 54;
    /* The narrow gutters still have to hold the first and last axis
       ticks ("0%" and "100%"), which are centred on the plot edges. */
    const m = {
      top: narrow ? 72 : 54,
      right: narrow ? 24 : 16,
      bottom: 36,
      left: narrow ? 18 : labelGutter(rows.map(r => r.label), w, t, 600)
    };
    const h = m.top + rows.length * barH + (rows.length - 1) * gap + m.bottom;
    const svg = svgIn(selector, w, h, t);
    const x = d3.scaleLinear().domain([0, 100]).range([m.left, w - m.right]);

    const segTip = (r, s, total) => tipHead(r.label) +
      tipRow(s.k, fmt.num(s.v), r.key) +
      tipRow('Share', fmt.pct(s.b - s.a) + '%') +
      TIP_RULE + tipRow('All bachelor', fmt.num(total));

    rows.forEach((r, ri) => {
      const sector = r.key;
      const tintFill = sector === 'Academic College' ? t.colTint : t.uniTint;
      const yy = m.top + ri * (barH + gap);
      const total = r.first + r.cont;
      const firstPct = r.first / total * 100;

      if (narrow) {
        svg.append('text').attr('x', m.left).attr('y', yy - 28)
          .attr('class', 'row-label')
          .attr('fill', inkFor(sector, t)).style('font-weight', 600)
          .text(fitText(r.label, w - m.left - m.right, 13, 600, t.fontBody));
        svg.append('text').attr('x', m.left).attr('y', yy - 9)
          .attr('class', 'row-sub').attr('fill', t.muted)
          .text(`${fmt.num(total)} bachelor students`);
      } else {
        svg.append('text').attr('x', m.left - 16).attr('y', yy + barH / 2 - 4)
          .attr('text-anchor', 'end').attr('class', 'row-label')
          .attr('fill', inkFor(sector, t)).style('font-weight', 600)
          .text(fitText(r.label, m.left - 20, 13, 600, t.fontBody));
        svg.append('text').attr('x', m.left).attr('y', yy - 11)
          .attr('class', 'row-sub').attr('fill', t.muted)
          .text(`${fmt.num(total)} bachelor students`);
      }

      [{ k: 'First year', a: 0, b: firstPct, v: r.first, solid: true },
       { k: 'Year 2 and above', a: firstPct, b: 100, v: r.cont, solid: false }].forEach((s, i) => {
        const x0 = x(s.a) + (i ? 2 : 0);        /* 2px surface gap */
        const wid = Math.max(0, x(s.b) - x0);
        svg.append('rect').attr('x', x0).attr('y', yy)
          .attr('width', wid).attr('height', barH)
          .attr('rx', 3)
          .attr('fill', s.solid ? fillFor(sector, t) : tintFill)
          .attr('stroke', s.solid ? 'none' : t.border)
          .attr('stroke-width', s.solid ? 0 : 1)
          .attr('tabindex', 0)
          .attr('role', 'img')
          .attr('aria-label', `${r.label}, ${s.k}: ${fmt.num(s.v)} students, ${fmt.pct(s.b - s.a)} percent`)
          .on('mousemove', e => showTip(e, segTip(r, s, total)))
          .on('mouseleave', hideTip)
          .on('focus', function (e) {
            const box = this.getBoundingClientRect();
            showTipAt(box.left + box.width / 2, box.bottom, segTip(r, s, total));
          })
          .on('blur', hideTip);

        const midX = x0 + wid / 2;
        if (wid > 82) {
          svg.append('text').attr('x', midX).attr('y', yy + barH / 2 - 2)
            .attr('text-anchor', 'middle').attr('class', 'inbar')
            .attr('fill', s.solid ? onFillFor(sector, t) : t.text)
            .text(fmt.pct(s.b - s.a) + '%');
          svg.append('text').attr('x', midX).attr('y', yy + barH / 2 + 15)
            .attr('text-anchor', 'middle').attr('class', 'row-sub')
            .attr('fill', s.solid ? onFillFor(sector, t) : t.muted)
            .attr('opacity', s.solid ? .9 : 1)
            .text(fmt.num(s.v));
        }
      });
    });

    /* Both column heads are only drawn when they cannot collide. */
    const headL = 'FIRST YEAR', headR = 'YEAR 2 AND ABOVE';
    const headroom = (w - m.right) - m.left;
    const headsFit = measureText(headL, 11, 600, t.fontBody) +
                     measureText(headR, 11, 600, t.fontBody) + 24 <= headroom;
    svg.append('text').attr('x', m.left).attr('y', 16).attr('class', 'col-head')
      .attr('fill', t.muted).text(headL);
    if (headsFit)
      svg.append('text').attr('x', w - m.right).attr('y', 16).attr('text-anchor', 'end')
        .attr('class', 'col-head').attr('fill', t.muted).text(headR);
    xAxis(svg, x, m, w, h, t, { ticks: 5, format: d => d + '%', dy: 6 });
  }
  responsive(draw);
  return { render(r) { rows = r; draw(); } };
}

/* ── 8. ARAB HEATMAP — one degree level, select a year ── */
export function ArabHeat(selector, opts = {}) {
  let rows = [], years = [], sel = null;
  const cols = [
    { key: 'University', label: 'UNIVERSITIES' },
    { key: 'Academic College', label: 'ACADEMIC COLLEGES' }
  ];
  function draw() {
    if (!rows.length) return;
    const t = theme();
    const w = widthOf(selector);
    const m = { top: 50, right: 112, bottom: 18, left: 62 };
    const cellH = Math.max(15, Math.min(24, 460 / years.length));
    const h = m.top + years.length * cellH + m.bottom;
    const svg = svgIn(selector, w, h, t);
    const x = d3.scaleBand().domain(cols.map(c => c.key)).range([m.left, w - m.right]).padding(.06);
    const y = d3.scaleBand().domain(years).range([m.top, m.top + years.length * cellH]);
    const ext = d3.extent(rows, d => d.arab_pct);
    const max = ext[1];
    /* Quantised, and anchored to the observed range rather than to zero.
       A continuous 0–max ramp left everything below ~10% almost white,
       which made two decades of real data look like missing data.
       The six steps come from CSS so the ramp belongs to the colour
       scheme rather than being frozen in the drawing code. */
    const RAMP = t.ramp;
    const bins = d3.scaleQuantize().domain([ext[0] * .98, max]).range(RAMP);
    const color = v => bins(v);
    /* Dark cells need light text. Measured rather than assumed: a fixed
       "switch at step 4" breaks whenever the ramp is retuned, so each cell
       takes whichever of the two inks actually contrasts better against it. */
    const onCell = v => {
      const cell = bins(v);
      return contrast(t.onRamp, cell) >= contrast(t.text, cell) ? t.onRamp : t.text;
    };

    cols.forEach(c => svg.append('text')
      .attr('x', x(c.key) + x.bandwidth() / 2).attr('y', m.top - 16).attr('text-anchor', 'middle')
      .attr('class', 'col-head').attr('fill', inkFor(c.key, t)).text(c.label));

    const cells = [];
    years.forEach(yr => cols.forEach(c => cells.push({
      year: yr, sector: c.key,
      r: rows.find(d => d.start_year === yr && d.institution_type === c.key)
    })));

    const cellTip = d => d.r
      ? tipHead(`${academicYear(d.year)} · ${SECTOR_LABEL[d.sector]}`) +
        tipRow('Arab students' + (d.r.derived ? ' *' : ''),
          d.r.arab_students != null ? fmt.num(d.r.arab_students) : '—', d.sector) +
        tipRow('All students', fmt.num(d.r.total_students)) +
        TIP_RULE + tipRow('Share', fmt.pct(d.r.arab_pct) + '%') +
        (d.r.derived ? tipNote('* count rebuilt from the published share; CBS prints only the percentage for this year.') : '')
      : tipHead(academicYear(d.year)) + tipRow('Arab share', 'not collected');

    svg.append('g').selectAll('rect').data(cells).join('rect')
      .attr('x', d => x(d.sector)).attr('y', d => y(d.year))
      .attr('width', x.bandwidth()).attr('height', Math.max(1, y.bandwidth() - 2))
      .attr('fill', d => d.r ? color(d.r.arab_pct) : t.tint)
      .style('cursor', 'pointer')
      .on('mousemove', (e, d) => showTip(e, cellTip(d)))
      .on('mouseleave', hideTip)
      .on('click', (e, d) => opts.onPick && opts.onPick(d.year));

    /* The selected row is marked by its values appearing and its year
       label going bold — no box drawn around it. */
    if (sel != null && years.includes(sel)) {
      const gSel = svg.append('g').attr('pointer-events', 'none');
      cols.forEach(c => {
        const r = rows.find(d => d.start_year === sel && d.institution_type === c.key);
        if (!r) return;
        gSel.append('text')
          .attr('x', x(c.key) + x.bandwidth() / 2).attr('y', y(sel) + y.bandwidth() / 2 + 4)
          .attr('text-anchor', 'middle').attr('class', 'bar-val')
          .attr('fill', onCell(r.arab_pct)).text(fmt.pct(r.arab_pct) + '%');
      });
    }

    svg.append('g').selectAll('text.yr')
      .data(years.filter((d, i) => i % 2 === 0 || d === sel)).join('text')
      .attr('class', 'yr row-sub').attr('x', m.left - 10)
      .attr('y', d => y(d) + cellH / 2 + 4).attr('text-anchor', 'end')
      .style('font-weight', d => d === sel ? 600 : 400)
      .attr('fill', d => d === sel ? t.text : t.muted)
      .text(d => academicYear(d).slice(0, 4));

    /* Keyboard: the grid is one stop; arrows walk years, Enter selects. */
    let cursor = sel != null ? sel : years[years.length - 1];
    svg.attr('tabindex', 0).attr('role', 'application')
      .attr('aria-label', 'Arab share heatmap. Up and down arrows move between years; Enter selects the year for the dashboard.')
      .on('focus', function () {
        const r = rows.find(d => d.start_year === cursor && d.institution_type === 'University');
        const box = this.getBoundingClientRect();
        showTipAt(box.left + box.width / 2, box.top + 40,
          cellTip({ year: cursor, sector: 'University', r }));
      })
      .on('blur', hideTip)
      .on('keydown', function (e) {
        let i = years.indexOf(cursor);
        if (i < 0) i = years.length - 1;
        if (e.key === 'ArrowUp') i = Math.max(0, i - 1);
        else if (e.key === 'ArrowDown') i = Math.min(years.length - 1, i + 1);
        else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (opts.onPick) opts.onPick(cursor);
          return;
        } else return;
        e.preventDefault();
        cursor = years[i];
        const r = rows.find(d => d.start_year === cursor && d.institution_type === 'University');
        const box = this.getBoundingClientRect();
        showTipAt(box.left + box.width / 2, box.top + 40,
          cellTip({ year: cursor, sector: 'University', r }));
      });

    /* Scale legend */
    const kx = w - m.right + 20, ky = m.top, stepH = 18;
    RAMP.slice().reverse().forEach((c, i) => {
      svg.append('rect').attr('x', kx).attr('y', ky + i * stepH)
        .attr('width', 12).attr('height', stepH - 2).attr('fill', c);
    });
    svg.append('text').attr('x', kx + 18).attr('y', ky + 10)
      .attr('class', 'row-sub').attr('fill', t.muted).text(fmt.pct(max) + '%');
    svg.append('text').attr('x', kx + 18).attr('y', ky + RAMP.length * stepH - 3)
      .attr('class', 'row-sub').attr('fill', t.muted).text(fmt.pct(ext[0]) + '%');
    svg.append('text').attr('x', kx).attr('y', ky + RAMP.length * stepH + 20)
      .attr('class', 'row-sub').attr('fill', t.muted).text('Arab share');
  }
  responsive(draw);
  return { render(r, ys, s) { rows = r; years = ys; sel = s; draw(); } };
}

/* ── 9. LEVEL DUMBBELL — degree levels for the selected year ──
   Each row is one degree level; the two marks are the two sectors and
   the connector is the gap between them. Rows stack in ladder order,
   so "does the gap survive the step up to a master's?" is answered by
   whether the connector keeps its length and direction. The row label
   sits ABOVE its row rather than in a left gutter, which buys back
   ~100px of plotting width in a narrow column. */
export function LevelDumbbell(selector, opts = {}) {
  let rows = [];
  function draw() {
    if (!rows.length) return;
    const t = theme();
    const w = widthOf(selector);
    const rowH = opts.rowH || 82;
    const m = { top: 20, right: 38, bottom: 56, left: 14 };
    const h = m.top + rows.length * rowH + m.bottom;
    const svg = svgIn(selector, w, h, t);
    const vals = rows.flatMap(r => [r.uni, r.col]).filter(v => v != null);
    const x = d3.scaleLinear().domain([0, (d3.max(vals) || 1) * 1.14]).nice().range([m.left, w - m.right]);

    svg.append('g').attr('class', 'grid').selectAll('line').data(x.ticks(5)).join('line')
      .attr('x1', x).attr('x2', x).attr('y1', m.top).attr('y2', h - m.bottom)
      .attr('stroke', t.grid).attr('stroke-width', 1);
    svg.append('line').attr('x1', x(0)).attr('x2', x(0))
      .attr('y1', m.top).attr('y2', h - m.bottom).attr('stroke', t.axis).attr('stroke-width', 1);
    if (opts.ref != null)
      svg.append('line').attr('x1', x(opts.ref)).attr('x2', x(opts.ref))
        .attr('y1', m.top).attr('y2', h - m.bottom)
        .attr('stroke', t.selection).attr('stroke-dasharray', '4 4').attr('stroke-opacity', .5);

    rows.forEach((r, i) => {
      const top = m.top + i * rowH;
      const yy = top + rowH * .62;

      svg.append('text').attr('x', m.left).attr('y', top + 13)
        .attr('class', 'row-label').attr('fill', t.text).style('font-weight', 600).text(r.label);
      const gapTxt = r.note != null ? r.note
        : (r.uni != null && r.col != null
          ? `${fmt.pct(Math.abs(r.uni - r.col))} pp · ${r.col > r.uni ? 'colleges higher' : 'universities higher'}`
          : '');
      if (gapTxt)
        svg.append('text').attr('x', w - m.right).attr('y', top + 13)
          .attr('text-anchor', 'end').attr('class', 'row-sub').attr('fill', t.muted).text(gapTxt);

      if (i) svg.append('line').attr('x1', m.left).attr('x2', w - m.right)
        .attr('y1', top - 9).attr('y2', top - 9).attr('stroke', t.grid);

      if (r.uni != null && r.col != null) {
        const lo = Math.min(r.uni, r.col), hi = Math.max(r.uni, r.col);
        svg.append('line').attr('y1', yy).attr('y2', yy)
          .attr('stroke', t.border).attr('stroke-width', 5).attr('stroke-linecap', 'round')
          .attr('x1', x(lo)).attr('x2', x(lo))
          .transition().duration(460).attr('x2', x(hi));
      }

      [['col', 'Academic College', 'Academic colleges'], ['uni', 'University', 'Universities']]
        .forEach(([k, sector, lab]) => {
          if (r[k] == null) {
            svg.append('text').attr('x', m.left).attr('y', yy).attr('dy', '.32em')
              .attr('class', 'row-sub').attr('fill', t.muted).text(r.emptyNote || 'not offered');
            return;
          }
          const tip = tipHead(`${lab} · ${r.label}`) +
            (r[k + 'N'] != null ? tipRow((opts.numLabel || 'Count') + (r[k + 'Derived'] ? ' *' : ''), fmt.num(r[k + 'N']), sector) : '') +
            (r[k + 'T'] != null ? tipRow('All students', fmt.num(r[k + 'T'])) : '') +
            TIP_RULE + tipRow('Share', fmt.pct(r[k]) + '%') +
            (r[k + 'Derived'] ? tipNote('* count rebuilt from the published share.') : '');

          const node = svg.append('path')
            .attr('d', markPath(sector, t.markR + 1.5))
            .attr('transform', `translate(${x(0)},${yy})`)
            .attr('fill', fillFor(sector, t))
            .attr('tabindex', 0).attr('role', 'img')
            .attr('aria-label', `${lab}, ${r.label}: ${fmt.pct(r[k])} percent`)
            .on('mousemove', e => showTip(e, tip))
            .on('mouseleave', hideTip)
            .on('focus', function () {
              const box = this.getBoundingClientRect();
              showTipAt(box.left + box.width / 2, box.bottom, tip);
            })
            .on('blur', hideTip);
          node.transition().duration(460).attr('transform', `translate(${x(r[k])},${yy})`);

          svg.append('text').attr('y', yy - 18).attr('text-anchor', 'middle')
            .attr('class', 'bar-val').attr('fill', inkFor(sector, t)).attr('x', x(0))
            .text(fmt.pct(r[k]) + '%')
            .transition().duration(460).attr('x', x(r[k]));
        });
    });

    xAxis(svg, x, m, w, h, t, { ticks: 5, format: d => d + '%', dy: 10 });
    svg.append('text').attr('x', m.left).attr('y', h - 6)
      .attr('class', 'axis-note').attr('fill', t.muted).text(opts.axisTitle || '');
  }
  responsive(draw);
  return { render(r) { rows = r; draw(); } };
}

/* ── 11. SPLIT BAR — one 100% bar for the selected year  (§10) ──
   A neutral outline holds the whole bar together; the two portions are
   separated by a surface gap rather than a stroke. Absolute values sit
   above their portion, direct labels below it. */
export function SplitBar(selector, opts = {}) {
  let d = null;
  function draw() {
    if (!d) return;
    const t = theme();
    const w = widthOf(selector), h = 122;
    const m = { top: 34, right: 12, bottom: 34, left: 12 };
    const svg = svgIn(selector, w, h, t);
    const x = d3.scaleLinear().domain([0, 100]).range([m.left, w - m.right]);
    const total = d.uni + d.col;
    const uniPct = total ? d.uni / total * 100 : 0;
    const barY = m.top, barH = h - m.top - m.bottom;

    const parts = [
      { sector: 'University', a: 0, b: uniPct, v: d.uni },
      { sector: 'Academic College', a: uniPct, b: 100, v: d.col }
    ];

    parts.forEach((s, i) => {
      const x0 = x(s.a) + (i ? 2 : 0);       /* 2px surface gap */
      const wid = Math.max(0, x(s.b) - x0);
      const tip = tipHead(SECTOR_LABEL[s.sector]) +
        tipRow(opts.unit || 'Recipients', fmt.num(s.v), s.sector) +
        tipRow('Share', fmt.pct(s.b - s.a) + '%');

      svg.append('rect').attr('x', x0).attr('y', barY)
        .attr('width', wid).attr('height', barH)
        .attr('fill', fillFor(s.sector, t))
        .attr('tabindex', 0).attr('role', 'img')
        .attr('aria-label', `${SECTOR_LABEL[s.sector]}: ${fmt.num(s.v)} ${(opts.unit || 'recipients').toLowerCase()}, ${fmt.pct(s.b - s.a)} percent`)
        .on('mousemove', e => showTip(e, tip))
        .on('mouseleave', hideTip)
        .on('focus', function () {
          const box = this.getBoundingClientRect();
          showTipAt(box.left + box.width / 2, box.bottom, tip);
        })
        .on('blur', hideTip);

      const mid = x0 + wid / 2;
      /* White clears contrast on the teal; the gold takes dark ink. */
      if (wid > 46)
        svg.append('text').attr('x', mid).attr('y', barY + barH / 2 + 5)
          .attr('text-anchor', 'middle').attr('class', 'inbar')
          .attr('fill', onFillFor(s.sector, t))
          .text(fmt.pct(s.b - s.a) + '%');
      /* Absolute value above its own portion. */
      const valText = fmt.num(s.v);
      const valW = measureText(valText, 12, 600, t.fontBody);
      svg.append('text')
        .attr('x', Math.max(m.left + valW / 2, Math.min(w - m.right - valW / 2, mid)))
        .attr('y', barY - 10)
        .attr('text-anchor', 'middle').attr('class', 'bar-val')
        .attr('fill', inkFor(s.sector, t)).text(valText);
      /* Direct label below its own portion, anchored so a narrow portion
         near an edge cannot push its label off the chart. */
      const capText = fitCaption([SECTOR_LABEL[s.sector], SECTOR_SHORT[s.sector]],
        Math.max(wid, 70), 11, 600, t.fontBody);
      const capW = measureText(capText, 11, 600, t.fontBody);
      const capX = Math.max(m.left + capW / 2, Math.min(w - m.right - capW / 2, mid));
      svg.append('text').attr('x', capX).attr('y', h - 12)
        .attr('text-anchor', 'middle').attr('class', 'col-head')
        .attr('fill', inkFor(s.sector, t))
        .text(capText);
    });

    /* Subtle neutral outline around the complete bar. */
    svg.append('rect').attr('x', m.left).attr('y', barY)
      .attr('width', w - m.left - m.right).attr('height', barH)
      .attr('fill', 'none').attr('stroke', t.border).attr('stroke-width', 1);
  }
  responsive(draw);
  return { render(v) { d = v; draw(); } };
}

/* ── 15. COUNT BARS — absolute counts for one year, two sectors ── */
export function CountBars(selector, opts = {}) {
  let rows = [];
  function draw() {
    if (!rows.length) return;
    const t = theme();
    const w = widthOf(selector);
    const m = { top: 24, right: 96, bottom: 38,
                left: labelGutter(rows.map(d => d.label), w, t, 600) };
    const h = m.top + rows.length * 48 + m.bottom;
    const svg = svgIn(selector, w, h, t);
    const x = d3.scaleLinear().domain([0, d3.max(rows, d => d.value) * 1.16]).nice()
      .range([m.left, w - m.right]);
    const y = d3.scaleBand().domain(rows.map(d => d.label)).range([m.top, h - m.bottom]).padding(.44);

    svg.append('g').attr('class', 'grid').selectAll('line').data(x.ticks(5)).join('line')
      .attr('x1', x).attr('x2', x).attr('y1', m.top - 4).attr('y2', h - m.bottom)
      .attr('stroke', t.grid).attr('stroke-width', 1);

    svg.append('g').selectAll('rect').data(rows).join('rect')
      .attr('x', x(0)).attr('y', d => y(d.label)).attr('height', y.bandwidth()).attr('rx', t.barR)
      .attr('fill', d => fillFor(d.key, t))
      .on('mousemove', (e, d) => showTip(e, tipHead(d.label) +
        tipRow(opts.unit || 'Count', fmt.num(d.value), d.key) +
        tipRow('Share of the two', fmt.pct(d.share) + '%')))
      .on('mouseleave', hideTip)
      .transition().duration(420).attr('width', d => Math.max(0, x(d.value) - x(0)));

    svg.append('g').selectAll('text.lab').data(rows).join('text')
      .attr('class', 'lab row-label').attr('x', m.left - 16)
      .attr('y', d => y(d.label) + y.bandwidth() / 2).attr('dy', '.32em')
      .attr('text-anchor', 'end').attr('fill', d => inkFor(d.key, t)).text(d => d.label);
    svg.append('g').selectAll('text.val').data(rows).join('text')
      .attr('class', 'val bar-val').attr('x', d => x(d.value) + 8)
      .attr('y', d => y(d.label) + y.bandwidth() / 2).attr('dy', '.32em')
      .attr('fill', d => inkFor(d.key, t)).text(d => `${fmt.num(d.value)}  ·  ${fmt.pct(d.share)}%`);

    xAxis(svg, x, m, w, h, t, { ticks: 5, format: d3.format('~s'), dy: 6 });
    svg.append('text').attr('x', (m.left + w - m.right) / 2).attr('y', h - 4)
      .attr('text-anchor', 'middle').attr('class', 'axis-note').attr('fill', t.muted)
      .text(opts.axisTitle || '');
  }
  responsive(draw);
  return { render(r) { rows = r; draw(); } };
}

/* ══════════════════════════════════════════════════════════════════════
   OVERVIEW BOARD

   Five measures, two forms, one summary.

   COUNTS ARE PAIRED COLUMNS. A column's height is the quantity itself, so
   93,124 students a year is on the page rather than "55.7% of the two" —
   the share was true but it threw away the number, and the number is what
   a reader came for. One chart per measure, each on its own axis from
   zero, because the three counts are of different orders and a shared
   axis would flatten the smaller two.

   RATES ARE DUMBBELLS ON 0–100%. What matters about an acceptance rate is
   where a sector sits between none and all, and how far the two are apart.
   A column would answer that too, but the dumbbell puts the gap itself on
   the page as a length, and the full 0–100% frame stops a six-point
   difference from being drawn as if it were the whole story.

   These are NOT the same denominator and are never mixed: a count belongs
   to a sector, a rate is measured inside one.

   THE SUMMARY RAIL says which sector is higher on each measure, in words,
   so nothing has to be interpreted before the message arrives. It is not
   a chart — nothing in it encodes magnitude — and it says "higher", never
   "leads", because a sector that accepts a larger share of its candidates
   is less selective, which is not the same as better.
   ══════════════════════════════════════════════════════════════════════ */
export function OverviewBoard(selector, opts = {}) {
  let summary = null;

  const pct = v => fmt.pct(v) + '%';
  const big = v => v >= 10000 ? d3.format('.1f')(v / 1000) + 'k' : fmt.num(Math.round(v));
  const valueOf = r => r.kind === 'rate' ? pct : big;

  /* A column with its top corners rounded — the flat foot keeps the
     baseline honest, the soft head keeps the page calm. */
  const columnPath = (x, y, w, h, r) => {
    const rr = Math.min(r, w / 2, h);
    return `M${x},${y + h} L${x},${y + rr} Q${x},${y} ${x + rr},${y}` +
           ` L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr}` +
           ` L${x + w},${y + h} Z`;
  };

  function mark(g, cx, cy, sector, t, r) {
    if (sector === 'Academic College')
      g.append('path')
        .attr('d', d3.symbol(d3.symbolDiamond, r * r * 2.6)())
        .attr('transform', `translate(${cx},${cy})`)
        .attr('fill', fillFor(sector, t))
        .attr('stroke', t.surface).attr('stroke-width', 2);
    else
      g.append('circle')
        .attr('cx', cx).attr('cy', cy).attr('r', r)
        .attr('fill', fillFor(sector, t))
        .attr('stroke', t.surface).attr('stroke-width', 2);
    return g;
  }

  /* The comparison used to be printed under every chart, which put the
     same sentence on the page five times for a reader who could already
     see which column was taller. It lives here now, one hover away,
     below a rule so it reads as a conclusion rather than another figure. */
  function tipFor(r) {
    const v = valueOf(r);
    const who = SECTOR_LABEL[r.leader];
    const by = r.kind === 'count'
      ? `${r.times.toFixed(2)}× higher`
      : `${fmt.pct(r.points)} points higher`;
    return tipHead(r.label) +
      tipRow('Universities', v(r.rawUni), 'University') +
      tipRow('Academic colleges', v(r.rawCol), 'Academic College') +
      TIP_RULE +
      tipRow(who, by, r.leader) +
      tipNote(r.kind === 'count'
        ? `${r.rawUnit} · yearly average over the window`
        : `${r.rawUnit} · measured inside each sector`);
  }

  /* Every panel is a button: the same target as its line in the rail. */
  function wire(sel, r) {
    sel.attr('tabindex', 0).attr('role', 'button')
      .attr('data-measure', r.key).attr('data-kind', r.kind)
      .attr('aria-label',
        `${r.label}: universities ${valueOf(r)(r.uni)}, academic colleges ` +
        `${valueOf(r)(r.col)}. Opens ${r.see}.`)
      .on('click', () => opts.onPick && opts.onPick(r))
      .on('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opts.onPick && opts.onPick(r); }
      });
  }

  /* ── a count: two columns, one axis from zero ── */
  function drawColumns(node, r) {
    const t = theme();
    const w = Math.max(200, node.getBoundingClientRect().width);
    const h = 198;
    const m = { top: 34, right: 14, bottom: 30, left: 44 };

    const svg = svgIn(node, w, h, t);
    const inner = [m.left, w - m.right];
    const x = d3.scaleBand().domain(['University', 'Academic College'])
      .range([inner[0] + (inner[1] - inner[0]) * 0.16,
              inner[1] - (inner[1] - inner[0]) * 0.16])
      .padding(0.36);
    const y = d3.scaleLinear().domain([0, Math.max(r.uni, r.col)]).nice(4)
      .range([h - m.bottom, m.top]);

    svg.append('g').attr('class', 'grid').selectAll('line').data(y.ticks(4)).join('line')
      .attr('x1', m.left - 8).attr('x2', w - m.right).attr('y1', y).attr('y2', y)
      .attr('stroke', t.grid).attr('stroke-width', 1);
    svg.append('g').selectAll('text.yt').data(y.ticks(4)).join('text')
      .attr('class', 'yt axis').attr('x', m.left - 12).attr('y', y).attr('dy', '.32em')
      .attr('text-anchor', 'end').attr('fill', t.faint).attr('font-size', 10)
      .text(v => v >= 1000 ? v / 1000 + 'k' : v);

    /* Two centred labels a bandwidth apart will collide once the panel is
       narrow enough, so they are measured first: the type steps down, and
       only if that is not enough does the longer name abbreviate. Nothing
       is ever clipped and nothing ever overlaps. */
    const gapBetween = x.step();
    let whoSize = 11;
    let whoLabel = { 'University': SECTOR_SHORT['University'],
                     'Academic College': SECTOR_SHORT['Academic College'] };
    const widest = () => Math.max(
      measureText(whoLabel['University'], whoSize, 600, t.fontBody),
      measureText(whoLabel['Academic College'], whoSize, 600, t.fontBody));
    while (widest() + 8 > gapBetween && whoSize > 8.5) whoSize -= 0.5;
    if (widest() + 8 > gapBetween)
      whoLabel = { 'University': 'Uni.', 'Academic College': 'Col.' };

    [['University', r.uni], ['Academic College', r.col]].forEach(([sector, v]) => {
      const bx = x(sector), bw = x.bandwidth();
      const isUni = sector === 'University';
      svg.append('path')
        .attr('class', 'ovb-col ' + (isUni ? 'is-uni' : 'is-col'))
        .attr('data-value', v)
        .attr('fill', fillFor(sector, t))
        .attr('d', columnPath(bx, y(0), bw, 0, 4))
        .transition().duration(500)
        .attr('d', columnPath(bx, y(v), bw, Math.max(1, y(0) - y(v)), 4));
      svg.append('text')
        .attr('class', 'ovb-val ' + (isUni ? 'is-uni' : 'is-col'))
        .attr('x', bx + bw / 2).attr('y', y(v) - 9).attr('text-anchor', 'middle')
        .attr('fill', inkFor(sector, t)).attr('font-size', 14).attr('font-weight', 700)
        .text(big(v));
      svg.append('text')
        .attr('class', 'ovb-who')
        .attr('x', bx + bw / 2).attr('y', h - m.bottom + 17).attr('text-anchor', 'middle')
        .attr('fill', inkFor(sector, t)).attr('font-size', whoSize).attr('font-weight', 600)
        .text(whoLabel[sector]);
    });

    svg.append('line')
      .attr('x1', m.left - 8).attr('x2', w - m.right).attr('y1', y(0)).attr('y2', y(0))
      .attr('stroke', t.axis).attr('stroke-width', 1);

  }

  /* ── a rate: one dumbbell across the whole 0–100% frame ── */
  function drawDumbbell(node, r) {
    const t = theme();
    const w = Math.max(260, node.getBoundingClientRect().width);
    const h = 148;
    const m = { top: 52, right: 26, bottom: 40, left: 26 };

    const svg = svgIn(node, w, h, t);
    const x = d3.scaleLinear().domain([0, 100]).range([m.left, w - m.right]);
    const cy = m.top + 8;

    const ticks = [0, 25, 50, 75, 100];
    svg.append('g').attr('class', 'grid').selectAll('line').data(ticks).join('line')
      .attr('x1', x).attr('x2', x).attr('y1', cy - 26).attr('y2', cy + 26)
      .attr('stroke', t.grid).attr('stroke-width', 1);
    svg.append('g').selectAll('text.xt').data(ticks).join('text')
      .attr('class', 'xt axis').attr('x', x).attr('y', cy + 44).attr('text-anchor', 'middle')
      .attr('fill', t.faint).attr('font-size', 10).text(v => v + '%');

    svg.append('line').attr('class', 'ovb-track')
      .attr('x1', x(0)).attr('x2', x(100)).attr('y1', cy).attr('y2', cy)
      .attr('stroke', t.grid).attr('stroke-width', 3).attr('stroke-linecap', 'round');

    const lo = Math.min(r.uni, r.col), hi = Math.max(r.uni, r.col);
    svg.append('line').attr('class', 'ovb-conn')
      .attr('x1', x(lo)).attr('x2', x(hi)).attr('y1', cy).attr('y2', cy)
      .attr('stroke', t.axis).attr('stroke-width', 3.5).attr('stroke-linecap', 'round');

    /* The gap, named on the connector — the one number a dumbbell is for. */
    svg.append('text').attr('class', 'ovb-gap')
      .attr('x', x((lo + hi) / 2)).attr('y', cy - 22).attr('text-anchor', 'middle')
      .attr('fill', t.muted).attr('font-size', 11)
      .text(`${fmt.pct(r.points)} points apart`);

    const uniIsLeft = r.uni <= r.col;
    [['University', r.uni], ['Academic College', r.col]].forEach(([sector, v]) => {
      const isUni = sector === 'University';
      mark(svg.append('g').attr('class', 'ovb-mark ' + (isUni ? 'is-uni' : 'is-col')),
        x(v), cy, sector, t, 9)
        .attr('data-sector', sector).attr('data-value', v).attr('data-x', x(v));
      /* Labels go on the outer side of each dot, so they cannot collide
         however close together the two sit. */
      const out = isUni === uniIsLeft ? -1 : 1;
      svg.append('text')
        .attr('class', 'ovb-val ' + (isUni ? 'is-uni' : 'is-col'))
        .attr('x', x(v) + out * 15).attr('y', cy).attr('dy', '.32em')
        .attr('text-anchor', out < 0 ? 'end' : 'start')
        .attr('fill', inkFor(sector, t)).attr('font-size', 14).attr('font-weight', 700)
        .text(pct(v));
      /* The name sits under its own value label, sharing its anchor, so
         two close dots can never stack their names on top of each other. */
      svg.append('text')
        .attr('class', 'ovb-who')
        .attr('x', x(v) + out * 15).attr('y', cy + 24).attr('dy', '.32em')
        .attr('text-anchor', out < 0 ? 'end' : 'start')
        .attr('fill', inkFor(sector, t)).attr('font-size', 11).attr('font-weight', 600)
        .text(SECTOR_SHORT[sector]);
    });
  }

  function drawRail(node) {
    const t = theme();
    const box = d3.select(node).html('');
    const rows = summary.groups.flatMap(g => g.rows);
    const uni = rows.filter(r => r.leader === 'University').length;
    const col = rows.filter(r => r.leader === 'Academic College').length;

    box.append('h4').attr('class', 'ovb-rail-title').text('Who is higher where?');

    const glance = box.append('p').attr('class', 'ovb-glance');
    glance.append('span').attr('class', 'ovb-glance-n').style('color', t.uniDark).text(uni);
    glance.append('span').text(' universities  ·  ');
    glance.append('span').attr('class', 'ovb-glance-n').style('color', t.colDark).text(col);
    glance.append('span').text(' colleges');
    box.append('p').attr('class', 'ovb-glance-sub')
      .text(`of ${rows.length} measures, counting which sector's figure is higher`);

    summary.groups.forEach(group => {
      box.append('p').attr('class', 'ovb-rail-group').text(group.title);
      const list = box.append('ul').attr('class', 'ovb-rail-list');
      group.rows.forEach(r => {
        const li = list.append('li')
          .attr('class', 'ovb-rail-row').attr('data-measure', r.key)
          .attr('tabindex', 0).attr('role', 'button')
          .attr('aria-label', `${r.label}: higher at ${r.leader === 'Academic College'
            ? 'academic colleges' : 'universities'}. Opens ${r.see}.`);
        li.append('span')
          .attr('class', 'ovb-badge ' + (r.leader === 'Academic College' ? 'is-col' : 'is-uni'))
          .style('background', fillFor(r.leader, t));
        li.append('span').attr('class', 'ovb-rail-name').text(r.label);
        li.append('span').attr('class', 'ovb-rail-who')
          .style('color', inkFor(r.leader, t))
          .text(SECTOR_SHORT[r.leader]);
        li.on('click', () => opts.onPick && opts.onPick(r))
          .on('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opts.onPick && opts.onPick(r); }
          })
          .on('mouseenter', () => flag(r.key, true))
          .on('mouseleave', () => flag(r.key, false))
          .on('focus', () => flag(r.key, true))
          .on('blur', () => flag(r.key, false));
      });
    });

    box.append('p').attr('class', 'ovb-rail-note')
      .text('“Higher” is a direction, not a verdict — see the ? for why.');
  }

  /* Pointing at a line in the rail raises its panel, so the word and the
     evidence are never more than a glance apart. */
  function flag(key, on) {
    const el = document.querySelector(`#chart-overview .ovb-panel[data-measure="${key}"]`);
    if (el) el.classList.toggle('is-flagged', on);
  }

  function draw() {
    const host = d3.select(selector).html('');
    if (!summary) return;
    const board = host.append('div').attr('class', 'ovb-board');

    summary.groups.forEach(group => {
      group.rows.forEach(r => {
        const panel = board.append('div')
          .attr('class', `ovb-panel is-${group.form}`)
          .on('mousemove', e => showTip(e, tipFor(r)))
          .on('mouseleave', hideTip)
          .on('focus', function () {
            const b = this.getBoundingClientRect();
            showTipAt(b.left + 20, b.bottom, tipFor(r));
          })
          .on('blur', hideTip);
        wire(panel, r);
        panel.append('h4').attr('class', 'ovb-name').text(r.label);
        panel.append('p').attr('class', 'ovb-unit')
          .text(r.derived ? r.rawUnit + ' · derived' : r.rawUnit);
        const chart = panel.append('div').attr('class', 'ovb-chart');
        if (group.form === 'column') drawColumns(chart.node(), r);
        else drawDumbbell(chart.node(), r);
      });
    });

    drawRail(board.append('aside').attr('class', 'ovb-rail').node());
  }

  responsive(draw);
  return { render(s) { summary = s; draw(); } };
}

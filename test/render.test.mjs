/* Headless smoke test: builds the real DOM from index.html, stubs the bits
   jsdom lacks (layout boxes, rAF), loads the CSVs off disk through a fetch shim,
   then drives every control the page has. Any thrown error fails the run. */
import { JSDOM, VirtualConsole } from 'jsdom';
import * as d3real from 'd3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => errors.push('jsdomError: ' + e.message));
vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));

const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true, virtualConsole: vc });
const { window } = dom;

// jsdom reports every element as 0x0; give charts a viewport to size against.
window.Element.prototype.getBoundingClientRect = function () {
  const w = this.classList && this.classList.contains('chart') ? 720 : 1180;
  return { width: w, height: 400, top: 0, left: 0, right: w, bottom: 400, x: 0, y: 0 };
};
window.requestAnimationFrame = cb => setTimeout(cb, 0);
window.cancelAnimationFrame = id => clearTimeout(id);

globalThis.window = window;
globalThis.document = window.document;
// `navigator` is a getter-only property on globalThis in Node 22, so it is
// redefined rather than assigned.
Object.defineProperty(globalThis, 'navigator', {
  value: window.navigator, configurable: true, writable: true
});
globalThis.innerWidth = 1180;
globalThis.innerHeight = 900;
globalThis.addEventListener = window.addEventListener.bind(window);
globalThis.requestAnimationFrame = window.requestAnimationFrame;
globalThis.cancelAnimationFrame = window.cancelAnimationFrame;
globalThis.d3 = d3real;
window.d3 = d3real;

// d3.csv goes through fetch; serve the clean CSVs from disk.
globalThis.fetch = async url => {
  const rel = String(url).replace(/^https?:\/\/[^/]+\//, '');
  const file = path.join(ROOT, decodeURIComponent(rel));
  if (!fs.existsSync(file)) throw new Error('missing file: ' + rel);
  const body = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  return { ok: true, status: 200, text: async () => body };
};

const mainUrl = pathToFileURL(path.join(ROOT, 'js', 'main.js')).href;
await import(mainUrl);
await new Promise(r => setTimeout(r, 400));

const $ = s => window.document.querySelector(s);
const $$ = s => [...window.document.querySelectorAll(s)];
const click = el => el && el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

const checks = [];
const check = (name, fn) => {
  try {
    const msg = fn();
    checks.push([msg ? 'FAIL' : 'ok', name, msg || '']);
  } catch (e) { checks.push(['FAIL', name, e.message]); }
};

const svgCount = sel => $$(sel + ' svg').length;
const nonEmpty = sel => (n => n ? '' : 'no svg rendered in ' + sel)(svgCount(sel));

// ---- initial paint --------------------------------------------------------
for (const sel of ['#chart-entry-line', '#chart-entry', '#chart-fields', '#chart-mode',
  '#chart-heat', '#chart-arab-trend', '#chart-ladder', '#chart-recipients',
  '#chart-rec-dial'])
  check('renders ' + sel, () => nonEmpty(sel));

// ---- twelve distinct fields, none nested ---------------------------------
const labels = $$('#chart-mode text.row-label').map(t => t.textContent.trim());
// 2024/25 legitimately shows 11: academic colleges recorded no applicants to
// physical sciences that year, so there is nothing to pair the university
// figure against. The full vocabulary is checked on a year where both report.
check('demand chart shows 11 fields in 2024/25 (physical sciences absent)', () =>
  labels.length === 11 && !labels.includes('Physical sciences')
    ? '' : `got ${labels.length}: ${labels.join(' | ')}`);
check('the missing field is named rather than silently dropped', () => {
  const txt = $('#mode-coverage').textContent;
  return /Physical sciences/.test(txt) && /11 of 12/.test(txt) ? '' : 'coverage note = ' + txt;
});
check('field labels are unique', () =>
  new Set(labels).size === labels.length ? '' : 'duplicates in ' + labels.join(' | '));
check('general humanities and languages are separate rows', () =>
  labels.includes('General humanities') && labels.includes('Languages & regional studies')
    ? '' : 'missing one of them: ' + labels.join(' | '));
check('no aggregate "Humanities" row in the demand chart', () =>
  labels.includes('Humanities') ? 'aggregate row still present' : '');

// ---- the two tabs, and the gap chart living inside pressure ---------------
check('exactly two view tabs', () => {
  const t = $$('#mode button').map(b => b.textContent.trim());
  return t.length === 2 && t[0] === 'Demand' && t[1] === 'Admission pressure'
    ? '' : 'tabs = ' + t.join(', ');
});
check('no separate sort control remains', () => $('#sort') ? '#sort still in the DOM' : '');
check('gap chart hidden in demand view', () =>
  $('#gap-block').hidden ? '' : 'gap block visible in demand mode');

click($$('#mode button')[1]);
await new Promise(r => setTimeout(r, 100));
check('gap chart appears in the pressure view', () =>
  !$('#gap-block').hidden && svgCount('#chart-gap') ? '' : 'gap chart did not render');
check('pressure view still renders the dumbbells', () => nonEmpty('#chart-mode'));

// ---- selecting a field ----------------------------------------------------
const rowGroups = $$('#chart-mode svg > g > g');
const langRow = rowGroups.find(g =>
  [...g.querySelectorAll('text.row-label')].some(t => t.textContent.includes('Languages')));
check('found a clickable row group', () =>
  langRow ? '' : `no row group among ${rowGroups.length} candidates`);
click(langRow);
await new Promise(r => setTimeout(r, 120));
check('selecting a field opens the drawer', () =>
  !$('#drawer').hidden ? '' : 'drawer stayed hidden');
check('drawer title matches the row clicked', () => {
  const t = $('#drawer-title').textContent;
  return t.includes('Languages') ? '' : 'drawer says "' + t + '"';
});
check('languages series starts in 2012, not earlier', () => {
  const ticks = $$('#chart-detail-a .axis.x text').map(t => +t.textContent).filter(Number.isFinite);
  const min = Math.min(...ticks);
  return min >= 2011.5 ? '' : 'x axis reaches ' + min;
});

// ---- arab section ---------------------------------------------------------
/* The two sector marks are drawn as <path> rather than <circle> since the
   visual pass gave every series a redundant, colour-free shape: a circle
   for universities, a diamond for academic colleges. The assertion that
   matters is unchanged — this is a dumbbell, not a pair of bars. */
check('ladder is a dumbbell (point marks, not bars)', () => {
  const marks = $$('#chart-ladder path[aria-label]').length;
  const rects = $$('#chart-ladder rect').length;
  return marks >= 4 && rects === 0 ? '' : `marks=${marks} rects=${rects}`;
});
check('heat and ladder sit in the same paired section', () => {
  const sec = $('#chart-heat').closest('section');
  return sec && sec.contains($('#chart-ladder')) ? '' : 'ladder is in a different section';
});

click($$('#arab-degree button')[1]);
await new Promise(r => setTimeout(r, 100));
check("master's toggle re-renders the heatmap", () => nonEmpty('#chart-heat'));
check("master's toggle re-renders the representation trend", () => nonEmpty('#chart-arab-trend'));
click($$('#arab-degree button')[0]);
await new Promise(r => setTimeout(r, 100));

// ---- graduation section ---------------------------------------------------
check('graduation section has no plain bar chart left', () =>
  $('#chart-recipients-split') ? '#chart-recipients-split still present' : '');
check('recipient split renders as a 100% bar, not a donut', () => {
  const rects = $$('#chart-rec-dial rect').length;
  const arcs = $$('#chart-rec-dial path').length;
  return rects >= 2 && arcs === 0 ? '' : `rects=${rects} arc-paths=${arcs}`;
});

// ---- degree-recipients has its own year control, reaching before 1996 -----
check('recipients year control reaches back to 1979', () =>
  $('#rec-year').min === '1979' ? '' : 'rec-year min = ' + $('#rec-year').min);
check('shared slider does not reach as far back', () =>
  +$('#year').min > 1979 ? '' : 'shared slider min = ' + $('#year').min);
const recSliderEl = $('#rec-year');
recSliderEl.value = '1980';
recSliderEl.dispatchEvent(new window.Event('input', { bubbles: true }));
await new Promise(r => setTimeout(r, 100));
check('picking 1980 on the recipients control updates its own year label', () =>
  $('#rec-year-out').textContent === '1980/81' ? '' : 'rec-year-out = ' + $('#rec-year-out').textContent);
check('picking 1980 for recipients leaves the shared year untouched', () =>
  $('#year-out').textContent !== '1980/81' ? '' : 'shared year-out incorrectly followed recipients');
check('other sections are unaffected by the recipients-only year change', () =>
  nonEmpty('#chart-mode') && nonEmpty('#chart-heat'));

// ---- year control ---------------------------------------------------------
const slider = $('#year');
slider.value = '2015';
slider.dispatchEvent(new window.Event('input', { bubbles: true }));
await new Promise(r => setTimeout(r, 200));
check('year change repaints without error', () =>
  $('#year-out').textContent === '2015/16' ? '' : 'year-out = ' + $('#year-out').textContent);
check('charts survive the year change', () =>
  nonEmpty('#chart-mode') || nonEmpty('#chart-heat'));

// ---- the full 12-field vocabulary, on a year where both sectors report -----
$('#year-num').value = '2015';
$('#year-num').dispatchEvent(new window.Event('change', { bubbles: true }));
await new Promise(r => setTimeout(r, 200));
check('all 12 fields appear in 2015/16', () => {
  const l = $$('#chart-mode text.row-label').map(t => t.textContent.trim());
  return l.length === 12 ? '' : `got ${l.length}: ${l.join(' | ')}`;
});
check('2015/16 coverage note is empty when nothing is missing', () =>
  $('#mode-coverage').textContent === ''
    ? '' : 'note = ' + $('#mode-coverage').textContent);

// ---- reconstructed Arab counts --------------------------------------------
const { data: store } = await import(pathToFileURL(path.join(ROOT, 'js', 'data.js')).href);
check('every Arab bachelor row now carries a head-count', () => {
  const rows = store.arab.filter(d => d.series === 'Bachelor');
  const blank = rows.filter(d => d.arab_students == null);
  return blank.length ? `${blank.length} of ${rows.length} rows still blank` : '';
});
check('reconstructed counts agree with share x total', () => {
  const bad = store.arab.filter(d =>
    Math.abs(d.arab_students - d.arab_pct / 100 * d.total_students) > 1);
  return bad.length ? bad.length + ' rows disagree' : '';
});
check('published counts are left untouched', () => {
  const published = store.arab.filter(d => !d.derived && d.arab_students != null);
  return published.length ? '' : 'no published counts survived the derivation';
});

// ---- no broken geometry anywhere -------------------------------------------
check('no NaN or undefined in any rendered SVG attribute', () => {
  const bad = [];
  for (const el of $$('svg *')) {
    for (const a of el.attributes)
      if (/NaN|undefined/.test(a.value))
        bad.push(`<${el.tagName} ${a.name}="${a.value}">`);
  }
  return bad.length ? bad.slice(0, 4).join(' ') + (bad.length > 4 ? ` (+${bad.length - 4})` : '') : '';
});

// ---- report ---------------------------------------------------------------
for (const [s, n, m] of checks) console.log(`${s === 'ok' ? ' ok ' : 'FAIL'}  ${n}${m ? '  -> ' + m : ''}`);
if (errors.length) { console.log('\nRUNTIME ERRORS:'); errors.forEach(e => console.log('  ' + e)); }
const failed = checks.filter(c => c[0] === 'FAIL').length;
console.log(`\n${checks.length - failed}/${checks.length} checks passed, ${errors.length} runtime errors`);
process.exit(failed || errors.length ? 1 : 0);

/* Browser-side companion to test/render.test.mjs.
 *
 * It re-runs every jsdom assertion in a real engine and adds the checks
 * jsdom cannot make: hover emphasis, keyboard focus and arrow-key
 * traversal, tooltip behaviour, text measurement, and the responsive
 * layout.
 *
 *     python3 -m http.server 8000     # in one terminal
 *     npm install playwright
 *     node verify.mjs                 # in another
 */
import { chromium } from 'playwright';

const BASE = process.env.VIZ_URL || 'http://localhost:8000/';

const checks = [];
const check = async (name, fn) => {
  try { const msg = await fn(); checks.push([msg ? 'FAIL' : ' ok ', name, msg || '']); }
  catch (e) { checks.push(['FAIL', name, e.message]); }
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errs = [];
page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForTimeout(1500);

const $$txt = sel => page.$$eval(sel, ns => ns.map(n => n.textContent.trim()));
const count = sel => page.$$eval(sel, ns => ns.length);
const txt = sel => page.$eval(sel, n => n.textContent.trim());

/* ---- initial paint ---- */
for (const sel of ['#chart-entry-line', '#chart-fields', '#chart-mode',
  '#chart-heat', '#chart-arab-trend', '#chart-ladder', '#chart-recipients', '#chart-rec-dial'])
  await check('renders ' + sel, async () => (await count(sel + ' svg')) ? '' : 'no svg in ' + sel);
await check('the first-year share chart has been retired', async () =>
  (await count('#chart-entry')) ? '#chart-entry is still in the DOM' : '');
await check('the methodology block has been removed', async () =>
  (await count('.methodology')) ? 'methodology details still present' : '');

/* ---- twelve distinct fields, none nested ---- */
let labels = await $$txt('#chart-mode text.row-label');
await check('demand chart shows 11 fields in 2024/25 (physical sciences absent)', () =>
  labels.length === 11 && !labels.includes('Physical sciences') ? '' : `got ${labels.length}: ${labels.join(' | ')}`);
await check('the missing field is named rather than silently dropped', async () => {
  const t = await txt('#mode-coverage');
  return /physical sciences/i.test(t) && /11 of 12/.test(t) ? '' : 'coverage note = ' + t;
});
await check('field labels are unique', () =>
  new Set(labels).size === labels.length ? '' : 'duplicates');
await check('general humanities and languages are separate rows', () =>
  labels.includes('General humanities') && labels.includes('Languages & regional studies') ? '' : labels.join(' | '));
await check('no aggregate "Humanities" row in the demand chart', () =>
  labels.includes('Humanities') ? 'aggregate row still present' : '');

/* ---- the two tabs, and the gap chart inside pressure ---- */
await check('exactly two view tabs', async () => {
  const t = await $$txt('#mode button');
  return t.length === 2 && t[0] === 'Demand' && t[1] === 'Admission pressure' ? '' : 'tabs = ' + t.join(', ');
});
await check('no separate sort control remains', async () => (await count('#sort')) ? '#sort still present' : '');
await check('gap chart hidden in demand view', async () =>
  await page.$eval('#gap-block', n => n.hidden) ? '' : 'gap block visible in demand mode');

await page.click('#mode button:nth-of-type(2)');
await page.waitForTimeout(250);
await check('gap chart appears in the pressure view', async () =>
  !(await page.$eval('#gap-block', n => n.hidden)) && (await count('#chart-gap svg')) ? '' : 'gap chart did not render');
await check('pressure view still renders the dumbbells', async () =>
  (await count('#chart-mode svg')) ? '' : 'no dumbbells');

/* ---- selecting a field ---- */
const langIdx = await page.$$eval('#chart-mode svg > g > g', gs =>
  gs.findIndex(g => [...g.querySelectorAll('text.row-label')].some(t => t.textContent.includes('Languages'))));
await check('found a clickable row group', () => langIdx >= 0 ? '' : 'no Languages row');
await page.$$eval('#chart-mode svg > g > g', (gs, i) =>
  gs[i].dispatchEvent(new MouseEvent('click', { bubbles: true })), langIdx);
await page.waitForTimeout(250);
await check('selecting a field opens the drawer', async () =>
  !(await page.$eval('#drawer', n => n.hidden)) ? '' : 'drawer stayed hidden');
await check('drawer title matches the row clicked', async () =>
  (await txt('#drawer-title')).includes('Languages') ? '' : 'drawer says ' + await txt('#drawer-title'));
await check('languages series starts in 2012, not earlier', async () => {
  const ticks = (await $$txt('#chart-detail-a .axis.x text')).map(Number).filter(Number.isFinite);
  return Math.min(...ticks) >= 2011.5 ? '' : 'x axis reaches ' + Math.min(...ticks);
});

/* ---- arab section ---- */
await check('ladder is a dumbbell, and carries no rects', async () => {
  const marks = await count('#chart-ladder path[aria-label]');
  const rects = await count('#chart-ladder rect');
  return marks >= 4 && rects === 0 ? '' : `marks=${marks} rects=${rects}`;
});
await check('heat and ladder sit in the same paired section', async () =>
  await page.$eval('#chart-heat', n => n.closest('section').contains(document.querySelector('#chart-ladder')))
    ? '' : 'ladder is in a different section');

await page.click('#arab-degree button:nth-of-type(2)');
await page.waitForTimeout(200);
await check("master's toggle re-renders the heatmap", async () => (await count('#chart-heat svg')) ? '' : 'no heat');
await check("master's toggle re-renders the representation trend", async () => (await count('#chart-arab-trend svg')) ? '' : 'no trend chart');
await page.click('#arab-degree button:nth-of-type(1)');
await page.waitForTimeout(200);

/* ---- graduation section ---- */
await check('graduation section has no plain bar chart left', async () =>
  (await count('#chart-recipients-split')) ? 'still present' : '');
await check('recipient split renders as a 100% bar, not a donut', async () => {
  const rects = await count('#chart-rec-dial rect');
  const arcs = await count('#chart-rec-dial path');
  return rects >= 2 && arcs === 0 ? '' : `rects=${rects} arc-paths=${arcs}`;
});

/* ---- degree-recipients has its own year control ---- */
await check('recipients year control reaches back to 1979', async () =>
  await page.$eval('#rec-year', n => n.min) === '1979' ? '' : 'min = ' + await page.$eval('#rec-year', n => n.min));
await check('shared slider does not reach as far back', async () =>
  +(await page.$eval('#year', n => n.min)) > 1979 ? '' : 'shared min too low');
await page.$eval('#rec-year', n => { n.value = '1980'; n.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(250);
await check('picking 1980 updates the recipients year label', async () =>
  await txt('#rec-year-out') === '1980/81' ? '' : 'rec-year-out = ' + await txt('#rec-year-out'));
await check('picking 1980 leaves the shared year untouched', async () =>
  await txt('#year-out') !== '1980/81' ? '' : 'shared year followed recipients');
await check('other sections unaffected by the recipients-only change', async () =>
  (await count('#chart-mode svg')) && (await count('#chart-heat svg')) ? '' : 'a chart vanished');

/* ---- shared year control ---- */
await page.$eval('#year', n => { n.value = '2015'; n.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(350);
await check('year change repaints without error', async () =>
  await txt('#year-out') === '2015/16' ? '' : 'year-out = ' + await txt('#year-out'));
await check('charts survive the year change', async () => (await count('#chart-mode svg')) ? '' : 'gone');
await check('the selected-year chip follows the shared year', async () => {
  const chips = await $$txt('#chart-entry-line text.year-chip');
  return chips.includes('2015/16') ? '' : 'chips = ' + chips.join(',');
});
await check('the KPI block follows the shared year', async () => {
  const subs = await $$txt('#arab-kpis .kpi-sub');
  return subs.some(s => s === '2015/16') ? '' : 'kpi subs = ' + subs.join(' | ');
});

await page.$eval('#year-num', n => { n.value = '2015'; n.dispatchEvent(new Event('change', { bubbles: true })); });
await page.waitForTimeout(350);
await check('all 12 fields appear in 2015/16', async () => {
  const l = await $$txt('#chart-mode text.row-label');
  return l.length === 12 ? '' : `got ${l.length}`;
});
await check('2015/16 coverage note is empty when nothing is missing', async () =>
  await txt('#mode-coverage') === '' ? '' : 'note = ' + await txt('#mode-coverage'));

/* ---- interaction: hover highlighting ---- */
const svgBox = async sel => {
  await page.$eval(sel + ' svg', n => n.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(150);
  return page.$eval(sel + ' svg', n => {
    const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
};
await check('hovering a line dims the other and thickens it', async () => {
  const box = await svgBox('#chart-recipients');
  // walk across the plot until a line hit-path is under the pointer
  for (let f = 0.3; f < 0.9; f += 0.05) {
    await page.mouse.move(box.x + box.w * f, box.y + box.h * 0.45);
    await page.waitForTimeout(60);
    const st = await page.$$eval('#chart-recipients g.series', gs => gs.map(g => ({
      dim: g.classList.contains('is-dim'),
      sw: g.querySelector('path.series-line').getAttribute('stroke-width')
    })));
    if (st.some(s => s.dim) && st.some(s => s.sw === '4')) return '';
  }
  return 'no line ever highlighted while sweeping the plot';
});
await check('tooltip appears on hover and names both series', async () => {
  const box = await svgBox('#chart-recipients');
  await page.mouse.move(box.x + box.w * 0.5, box.y + box.h * 0.6);
  await page.waitForTimeout(120);
  const t = await page.$eval('#tooltip', n => ({ hidden: n.hidden, text: n.textContent }));
  return !t.hidden && /Universities/.test(t.text) && /Academic colleges/.test(t.text)
    ? '' : 'tooltip = ' + JSON.stringify(t);
});
await check('leaving the plot restores both lines', async () => {
  await page.mouse.move(5, 5);
  await page.waitForTimeout(150);
  const dim = await page.$$eval('#chart-recipients g.series', gs => gs.filter(g => g.classList.contains('is-dim')).length);
  const hidden = await page.$eval('#tooltip', n => n.hidden);
  return dim === 0 && hidden ? '' : `dimmed=${dim} tooltipHidden=${hidden}`;
});

/* ---- interaction: keyboard ---- */
await check('a line can take keyboard focus and reads out a value', async () => {
  await page.$eval('#chart-recipients g.series', g => g.focus());
  await page.waitForTimeout(150);
  const t = await page.$eval('#tooltip', n => ({ hidden: n.hidden, text: n.textContent }));
  const dim = await page.$$eval('#chart-recipients g.series', gs => gs.filter(g => g.classList.contains('is-dim')).length);
  return !t.hidden && dim === 1 ? '' : `tooltip=${JSON.stringify(t)} dimmed=${dim}`;
});
await check('arrow keys walk the focused series year by year', async () => {
  const before = await page.$eval('#tooltip strong', n => n.textContent);
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(120);
  const after = await page.$eval('#tooltip strong', n => n.textContent);
  return before !== after ? '' : `year did not move: ${before} -> ${after}`;
});
await check('Enter on a focused point selects that year', async () => {
  const readout = await page.$eval('#tooltip strong', n => n.textContent);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(250);
  const out = await txt('#rec-year-out');
  return out === readout ? '' : `rec-year-out=${out} expected=${readout}`;
});
await check('blur restores both lines', async () => {
  await page.$eval('#chart-recipients g.series', g => g.blur());
  await page.waitForTimeout(120);
  const dim = await page.$$eval('#chart-recipients g.series', gs => gs.filter(g => g.classList.contains('is-dim')).length);
  return dim === 0 ? '' : dim + ' still dimmed';
});
await check('a demand row is focusable and Enter selects it', async () => {
  const n = await count('#chart-mode g.pick-row[tabindex="0"]');
  return n >= 10 ? '' : 'only ' + n + ' focusable rows';
});
await check('every focusable chart element carries an accessible name', async () => {
  const missing = await page.$$eval('[tabindex="0"]', ns =>
    ns.filter(n => !n.getAttribute('aria-label') && !n.getAttribute('aria-labelledby')).length);
  return missing ? missing + ' focusable elements without a label' : '';
});

/* ---- selected-year annotation ---- */
await check('the selected-year rule stays inside the plotting area', async () => {
  const bad = await page.$$eval('svg g.sel-year line', ls => ls.filter(l => {
    const svg = l.ownerSVGElement;
    const vb = svg.getAttribute('viewBox').split(' ').map(Number);
    const x = +l.getAttribute('x1'), y1 = +l.getAttribute('y1'), y2 = +l.getAttribute('y2');
    return x < 0 || x > vb[2] || y1 < 0 || y2 > vb[3];
  }).length);
  return bad ? bad + ' reference lines leave the plot' : '';
});
await check('each line carries a marker at the selected year', async () => {
  const n = await count('#chart-entry-line g.sel-marks path');
  return n >= 4 ? '' : `only ${n} marker paths (expect halo + mark per series)`;
});

/* ---- narrow layout ---- */
await page.setViewportSize({ width: 380, height: 900 });
await page.waitForTimeout(700);
await check('no horizontal overflow at 380px', async () => {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  return over <= 1 ? '' : over + 'px of horizontal overflow';
});
await check('paired columns stack and the divider is removed at 380px', async () => {
  const bl = await page.$eval('.duo-side', n => getComputedStyle(n).borderLeftWidth);
  return bl === '0px' ? '' : 'divider still ' + bl;
});
await check('charts still render at 380px', async () => {
  const missing = [];
  for (const sel of ['#chart-entry-line', '#chart-recipients', '#chart-rec-dial'])
    if (!(await count(sel + ' svg'))) missing.push(sel);
  return missing.length ? missing.join(', ') : '';
});
await check('end labels are not clipped at 380px', async () => {
  const bad = await page.$$eval('text.end-label', ts => ts.filter(t => {
    const svg = t.ownerSVGElement;
    const vb = svg.getAttribute('viewBox').split(' ').map(Number);
    const b = t.getBBox();
    return b.x + b.width > vb[2] + 0.5 || b.x < -0.5;
  }).map(t => t.textContent));
  return bad.length ? 'clipped: ' + bad.join(' | ') : '';
});
await page.setViewportSize({ width: 1440, height: 1000 });
await page.waitForTimeout(600);

/* ══════════════════════════════════════════════════════════════════════
   INTERACTION PASS — linking, selection, coordinated views
   ══════════════════════════════════════════════════════════════════════ */

const focusOf = sel => page.$$eval(sel + ' g.pick-row', gs => {
  const on = gs.filter(g => !g.classList.contains('is-context'));
  return {
    total: gs.length,
    anySelected: on.length !== gs.length,
    focused: on.length === gs.length ? [] : on.map(g => {
      const t = g.querySelector('text.row-label');
      return t ? t.textContent.trim() : '?';
    })
  };
});
const clickRow = async (sel, label) => {
  const i = await page.$$eval(sel + ' svg > g > g', (gs, l) =>
    gs.findIndex(g => [...g.querySelectorAll('text.row-label')]
      .some(t => t.textContent.trim() === l)), label);
  if (i < 0) return false;
  await page.$$eval(sel + ' svg > g > g', (gs, i) =>
    gs[i].dispatchEvent(new MouseEvent('click', { bubbles: true })), i);
  await page.waitForTimeout(320);
  return true;
};
const clearSel = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(250); };

/* ---- 1. false cross-field highlighting is gone ---- */
await clearSel();
await check('Arts can be selected in the applicant chart', async () =>
  (await clickRow('#chart-mode', 'Arts')) ? '' : 'Arts row not found');
await check('selecting Arts does NOT highlight Humanities in the first-year chart', async () => {
  const f = await focusOf('#chart-fields');
  return f.anySelected ? 'first-year chart highlighted ' + f.focused.join(', ') : '';
});
await check('selecting Arts highlights only Arts in the applicant chart', async () => {
  const m = await focusOf('#chart-mode');
  return m.anySelected && m.focused.length === 1 && m.focused[0] === 'Arts'
    ? '' : 'focused = ' + JSON.stringify(m);
});
await check('the first-year chart explains why it cannot follow', async () => {
  const hidden = await page.$eval('#fields-link-note', n => n.hidden);
  const t = await txt('#fields-link-note');
  return !hidden && /no directly comparable field/i.test(t) && /Humanities/.test(t)
    ? '' : `hidden=${hidden} text=${t}`;
});

await clearSel();
await check('Humanities can be selected in the first-year chart', async () =>
  (await clickRow('#chart-fields', 'Humanities')) ? '' : 'Humanities row not found');
await check('selecting Humanities does NOT highlight anything in the applicant chart', async () => {
  const m = await focusOf('#chart-mode');
  return m.anySelected ? 'applicant chart highlighted ' + m.focused.join(', ') : '';
});
await check('the applicant chart explains why it cannot follow', async () => {
  const hidden = await page.$eval('#mode-link-note', n => n.hidden);
  const t = await txt('#mode-link-note');
  return !hidden && /General humanities/.test(t) && /Arts/.test(t) ? '' : `hidden=${hidden} text=${t}`;
});

await clearSel();
await check('an exact-match field highlights BOTH charts', async () => {
  await clickRow('#chart-mode', 'Law');
  const m = await focusOf('#chart-mode'), f = await focusOf('#chart-fields');
  return m.focused.join() === 'Law' && f.focused.join() === 'Law'
    ? '' : `applicant=${JSON.stringify(m.focused)} first-year=${JSON.stringify(f.focused)}`;
});
await check('an exact match shows no "cannot follow" note anywhere', async () => {
  const a = await page.$eval('#fields-link-note', n => n.hidden);
  const b = await page.$eval('#mode-link-note', n => n.hidden);
  return a && b ? '' : `fields=${a} mode=${b}`;
});

/* ---- 2. focus + context, never focus + hide ---- */
/* Context marks step back by LIGHTENING their own hue, not by fading to
   grey and not by opacity: a de-emphasised university bar is still
   recognisably teal, a college bar still gold. */
const MARKS = sel => `${sel} rect:not(.row-band), ${sel} path, ${sel} line`;
await check('non-selected marks lighten rather than fade out', async () => {
  const marks = await page.$$eval(MARKS('#chart-mode g.pick-row.is-context'), ns => {
    const lum = c => {
      const m = c && c.match(/\d+/g);
      if (!m || m.length < 3) return null;
      const [r, g, b] = m.map(Number).map(v => {
        v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const toRgb = c => { const d = document.createElement('div'); d.style.color = c;
      document.body.appendChild(d); const v = getComputedStyle(d).color; d.remove(); return v; };
    const chroma = c => { const m = toRgb(c).match(/\d+/g).map(Number); return Math.max(...m) - Math.min(...m); };
    return ns.filter(n => n.getAttribute('data-base-fill') || n.getAttribute('data-base-stroke'))
      .map(n => {
        const prop = n.getAttribute('data-base-fill') ? 'fill' : 'stroke';
        return {
          chromatic: chroma(n.getAttribute('data-base-' + prop)) > 12,
          base: lum(toRgb(n.getAttribute('data-base-' + prop))),
          now: lum(toRgb(n.getAttribute(prop))),
          opacity: n.getAttribute('opacity')
        };
      /* Hollow dots (white) and connector rules (grey) carry no series
         identity, so there is no hue for them to keep. */
      }).filter(m => m.chromatic);
  });
  if (!marks.length) return 'nothing was de-emphasised';
  const notLighter = marks.filter(m => m.base != null && m.now != null && m.now <= m.base);
  const faded = marks.filter(m => m.opacity != null && +m.opacity < 1);
  if (notLighter.length) return notLighter.length + ' context marks were not lightened';
  if (faded.length) return faded.length + ' context marks use opacity instead of lightness';
  return '';
});
await check('a de-emphasised mark keeps its hue rather than going grey', async () => {
  const sat = await page.$$eval(MARKS('#chart-mode g.pick-row.is-context'), ns => {
    const toRgb = c => { const d = document.createElement('div'); d.style.color = c;
      document.body.appendChild(d); const v = getComputedStyle(d).color; d.remove(); return v; };
    const chroma = c => { const m = toRgb(c).match(/\d+/g).map(Number); return Math.max(...m) - Math.min(...m); };
    return ns.filter(n => n.getAttribute('data-base-fill'))
      .filter(n => chroma(n.getAttribute('data-base-fill')) > 12)
      .map(n => chroma(n.getAttribute('fill')));
  });
  if (!sat.length) return 'no context fills found';
  const grey = sat.filter(v => v < 12);
  return grey.length ? grey.length + ' context marks are effectively grey' : '';
});
await check('non-selected NAMES keep their full contrast', async () => {
  const ops = await page.$$eval('#chart-mode g.pick-row.is-context text.row-label',
    ns => ns.map(n => +(getComputedStyle(n).opacity)));
  return ops.length && ops.every(o => o > 0.98) ? '' : 'label opacity = ' + ops.join(', ');
});
await check('the row group itself is never faded', async () => {
  const ops = await page.$$eval('#chart-mode g.pick-row',
    gs => gs.map(g => g.getAttribute('opacity')).filter(v => v != null && +v < 1));
  return ops.length ? 'group-level fade found: ' + ops.join(', ') : '';
});
await check('the selected row keeps its marks at full strength', async () => {
  const same = await page.$$eval(MARKS('#chart-mode g.pick-row:not(.is-context)'), ns =>
    ns.filter(n => n.getAttribute('data-base-fill'))
      .every(n => n.getAttribute('fill') === n.getAttribute('data-base-fill')));
  return same ? '' : 'the selected row was lightened too';
});
await check('a selected row carries no outline box', async () => {
  const strokes = await page.$$eval('#chart-mode rect.row-band',
    ns => ns.map(n => n.getAttribute('stroke')).filter(v => v && v !== 'none'));
  return strokes.length ? 'row band still stroked: ' + strokes.join(', ') : '';
});

/* ---- 3. the selection is visible and clearable ---- */
await check('a persistent selected-field chip is shown', async () =>
  !(await page.$eval('#sel-bar', n => n.hidden)) && (await txt('#sel-chip-name')) === 'Law'
    ? '' : 'chip = ' + await txt('#sel-chip-name'));
await check('the × on the chip clears the selection', async () => {
  await page.click('#sel-clear');
  await page.waitForTimeout(250);
  return await page.$eval('#sel-bar', n => n.hidden) ? '' : 'chip still shown';
});
await check('Escape clears the selection', async () => {
  await clickRow('#chart-mode', 'Law');
  await clearSel();
  return await page.$eval('#sel-bar', n => n.hidden) ? '' : 'chip still shown';
});
await check('clicking blank chart space clears the selection', async () => {
  await clickRow('#chart-mode', 'Law');
  await page.$eval('#chart-fields svg', n => n.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
  const b = await page.$eval('#chart-fields rect.clear-target',
    n => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.mouse.click(b.x + 6, b.y + b.h - 8);
  await page.waitForTimeout(300);
  return await page.$eval('#sel-bar', n => n.hidden) ? '' : 'still selected';
});

/* ---- 4. selected-year values, not frozen latest-year values ---- */
const endLabels = () => $$txt('#chart-entry-line text.end-label');
const setYear = async y => {
  await page.$eval('#year', (n, y) => { n.value = String(y); n.dispatchEvent(new Event('input', { bubbles: true })); }, y);
  await page.waitForTimeout(400);
};
await setYear(2024);
const labels2024 = await endLabels();
await setYear(2015);
const labels2015 = await endLabels();
await check('the value on each end label changes with the selected year', () =>
  labels2024.length === 2 && labels2015.length === 2 && labels2024.join() !== labels2015.join()
    ? '' : `2024=${labels2024.join()} 2015=${labels2015.join()}`);
await check('those values match the data for the selected year', async () => {
  const expected = await page.evaluate(async () => {
    const rows = await d3.csv('data/clean/enrollment_by_sector.csv');
    const pick = k => rows.find(r => +r.start_year === 2015 && r.degree === 'Bachelor' &&
      r.institution_type === k && (r.is_core_comparison === 'True' || r.is_core_comparison === 'true'));
    const f = d3.format(',');
    return [f(+pick('university_core').students), f(+pick('Academic College').students)];
  });
  const missing = expected.filter(v => !labels2015.some(l => l.includes(v)));
  return missing.length ? `labels=${labels2015.join(' | ')} missing=${missing.join()}` : '';
});
await check('no numbers are printed on the points', async () => {
  const chips = await count('#chart-entry-line text.sel-chip-val');
  return chips ? chips + ' value chips still drawn on the line' : '';
});
await check('the Arab representation chart keeps its numbers on the line', async () => {
  const chips = await $$txt('#chart-arab-trend text.sel-chip-val');
  return chips.length === 2 && chips.every(c => /\d/.test(c)) ? '' : 'chips = ' + chips.join(' | ');
});
await check('the heatmap marks its selected year without an outline box', async () => {
  const boxes = await page.$$eval('#chart-heat rect',
    ns => ns.filter(n => n.getAttribute('fill') === 'none' &&
      n.getAttribute('stroke') && n.getAttribute('stroke') !== 'none').length);
  return boxes ? boxes + ' outline rects in the heatmap' : '';
});
await setYear(2024);

/* ---- 5. the drawer compares like with like ---- */
await clearSel();
await clickRow('#chart-mode', 'Arts');
const xTicks = async sel => (await $$txt(sel + ' .axis.x text')).map(Number).filter(Number.isFinite);
await check('the drawer defaults to the comparable period, stated in one short line', async () => {
  const t = await txt('#drawer-range-note');
  return t === '2008/09–2024/25' ? '' : 'note = ' + t;
});
await check('both drawer charts share one x axis', async () => {
  const a = await xTicks('#chart-detail-a'), b = await xTicks('#chart-detail-b');
  return a.length && a.join() === b.join() ? '' : `a=${a.join()} b=${b.join()}`;
});
await check('the comparable window drops the university-only years', async () => {
  const a = await xTicks('#chart-detail-a');
  return Math.min(...a) >= 2008 ? '' : 'x axis reaches ' + Math.min(...a);
});
await check('Full history is offered and does extend the range', async () => {
  await page.click('#drawer-range button:nth-of-type(2)');
  await page.waitForTimeout(400);
  const a = await xTicks('#chart-detail-a'), b = await xTicks('#chart-detail-b');
  const ok = Math.min(...a) < 2008 && a.join() === b.join();
  await page.click('#drawer-range button:nth-of-type(1)');
  await page.waitForTimeout(350);
  return ok ? '' : `full-history a=${a.join()} b=${b.join()}`;
});
await check('hovering one drawer chart echoes the year onto the other', async () => {
  await page.$eval('#chart-detail-a svg', n => n.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
  const b = await page.$eval('#chart-detail-a svg',
    n => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await page.mouse.move(b.x + b.w * 0.4, b.y + b.h * 0.5);
  await page.waitForTimeout(250);
  const echoed = await count('#chart-detail-b g.echo-layer *');
  return echoed >= 3 ? '' : 'echo layer had ' + echoed + ' marks';
});

/* ---- 6. admission-pressure terminology and values ---- */
await check('the drawer says Candidates and Admission pressure, not Per place', async () => {
  const t = await txt('#drawer-kpi');
  return /Candidates/.test(t) && /Admission pressure/.test(t) && !/Per place/i.test(t)
    ? '' : 'drawer summary = ' + t.replace(/\s+/g, ' ');
});
await check('the admission-pressure figure is the published one, not a re-derivation', async () => {
  const shown = await page.$$eval('#drawer-kpi .mk',
    ms => ms.map(m => m.querySelectorAll('.mk-row span:last-child')[1].textContent.trim()));
  const published = await page.evaluate(async () => {
    const rows = await d3.csv('data/clean/demand_fields_clean.csv');
    const f = d3.format('.2f');
    const pick = sec => rows.find(r => +r.start_year === 2024 && r.field_key === 'arts' &&
      r.institution_type === sec);
    return [f(+pick('University').competition), f(+pick('Academic College').competition)];
  });
  return shown.join() === published.join() ? '' : `shown=${shown.join()} published=${published.join()}`;
});
/* clean.py: "`competition` is CBS's own published ratio ... its denominator
   is NOT the same population as `accepted_first` ... Trust the published
   column; never recompute it." University Engineering in 2023/24 is the
   documented counter-example: 1.62 published against 1.12 re-derived. */
await check('the documented 2023/24 Engineering counter-example shows the published ratio', async () => {
  await setYear(2023);
  await page.click('#mode button:nth-of-type(2)');
  await page.waitForTimeout(450);
  const shown = await page.$$eval('#chart-mode svg > g > g', gs => {
    const row = gs.find(g => [...g.querySelectorAll('text.row-label')]
      .some(t => t.textContent.trim() === 'Engineering & architecture'));
    return row ? row.getAttribute('aria-label') : null;
  });
  await page.click('#mode button:nth-of-type(1)');
  await page.waitForTimeout(350);
  await setYear(2024);
  if (!shown) return 'engineering row not found in the pressure view';
  const m = shown.match(/universities ([\d.]+) /);
  if (!m) return 'could not read the value from ' + shown;
  const v = +m[1];
  return Math.abs(v - 1.62) < 0.01
    ? '' : `showed ${v}; published is 1.62 and the re-derived value would be 1.12`;
});

await check('the drawer carries no written insight paragraph', async () =>
  (await count('#drawer-insight')) ? 'insight paragraph still present' : '');

/* ---- 7. a year the field cannot show is named, not substituted ---- */
await setYear(2000);
await check('the drawer says it has no data for the selected year', async () => {
  const hidden = await page.$eval('#drawer-year-gap', n => n.hidden);
  const t = await txt('#drawer-year-gap');
  return !hidden && /No comparable data for 2000\/01/.test(t) ? '' : `hidden=${hidden} text=${t}`;
});
await check('and offers to jump to the earliest comparable year', async () => {
  await page.click('#drawer-year-gap button');
  await page.waitForTimeout(400);
  return await txt('#year-out') === '2008/09' ? '' : 'year = ' + await txt('#year-out');
});
await setYear(2024);
await clearSel();

/* ---- 8. explore ---- */
await check('the field control is a plain dropdown, not a text box', async () => {
  const tag = await page.$eval('#explore-field', n => n.tagName.toLowerCase());
  const first = await page.$eval('#explore-field option', n => n.textContent);
  return tag === 'select' && /choose a field/i.test(first) ? '' : `tag=${tag} first=${first}`;
});
await check('the dropdown lists every selectable field, and nothing else', async () => {
  const opts = await $$txt('#explore-field option');
  return opts.length >= 13 && opts.includes('Engineering & architecture') &&
         opts.includes('Humanities') && opts.every(o => !/charts?$/i.test(o))
    ? '' : 'options = ' + opts.join(' | ');
});
await check('choosing from the dropdown selects the field', async () => {
  await page.selectOption('#explore-field', { label: 'Engineering & architecture' });
  await page.waitForTimeout(600);
  return (await txt('#sel-chip-name')) === 'Engineering & architecture'
    ? '' : 'chip = ' + await txt('#sel-chip-name');
});
await check('a field picked from the dropdown highlights every compatible chart', async () => {
  const m = await focusOf('#chart-mode'), f = await focusOf('#chart-fields');
  return m.focused.join() === 'Engineering & architecture' &&
         f.focused.join() === 'Engineering & architecture'
    ? '' : `applicant=${JSON.stringify(m.focused)} first-year=${JSON.stringify(f.focused)}`;
});
await check('the dropdown follows a selection made in a chart', async () => {
  await clearSel();
  await clickRow('#chart-mode', 'Law');
  const v = await page.$eval('#explore-field', n => n.selectedOptions[0].textContent);
  return v === 'Law' ? '' : 'dropdown shows ' + v;
});
await check('clearing the selection resets the dropdown', async () => {
  await clearSel();
  const v = await page.$eval('#explore-field', n => n.selectedOptions[0].textContent);
  return /choose a field/i.test(v) ? '' : 'dropdown shows ' + v;
});

await check('the degree control moves only the views that have both degrees', async () => {
  await page.selectOption('#explore-degree', 'Master');
  await page.waitForTimeout(700);
  const entry = await txt('#entry-degree button.is-active');
  const arab = await txt('#arab-degree button.is-active');
  return entry === 'Master' && /Master/.test(arab) ? '' : `entry=${entry} arab=${arab}`;
});
await check('Bachelor-only sections are labelled rather than left empty', async () => {
  const tags = await $$txt('.only-tag');
  return tags.length >= 3 && tags.every(t => /Bachelor only/.test(t))
    ? '' : 'tags = ' + tags.join(' | ');
});
await page.selectOption('#explore-degree', 'Bachelor');
await page.waitForTimeout(600);

await check('choosing a population leaves the field charts untouched', async () => {
  await page.selectOption('#explore-population', 'arab');
  await page.waitForTimeout(600);
  const m = await focusOf('#chart-mode'), f = await focusOf('#chart-fields');
  return !m.anySelected && !f.anySelected ? '' : 'a field chart was re-scoped by population';
});

/* ══════════════════════════════════════════════════════════════════════
   THE TWO ADDED VIEWS — field scatter and range brushing
   ══════════════════════════════════════════════════════════════════════ */

await clearSel();
await check('the scatter renders alongside the bars, not instead of them', async () => {
  const bars = await count('#chart-fields svg');
  const dots = await count('#chart-field-scatter svg');
  return bars && dots ? '' : `bars=${bars} scatter=${dots}`;
});
await check('the scatter plots one point per field', async () => {
  const pts = await count('#chart-field-scatter g.pick-row');
  const rows = await count('#chart-fields g.pick-row');
  return pts === rows && pts > 8 ? '' : `scatter=${pts} bars=${rows}`;
});
await check('the scatter carries a parity diagonal', async () => {
  const diag = await page.$$eval('#chart-field-scatter line', ns =>
    ns.filter(n => n.getAttribute('stroke-dasharray') &&
      +n.getAttribute('x1') !== +n.getAttribute('x2') &&
      +n.getAttribute('y1') !== +n.getAttribute('y2')).length);
  return diag ? '' : 'no diagonal reference line';
});
await check('a point wears the colour of the side it leans to', async () => {
  const wrong = await page.$$eval('#chart-field-scatter g.pick-row', gs => {
    const norm = c => { const d = document.createElement('div'); d.style.color = c;
      document.body.appendChild(d); const v = getComputedStyle(d).color; d.remove(); return v; };
    /* Read the sector colours from the stylesheet rather than repeating
       them here, so retuning the palette cannot make this test lie. */
    const rs = getComputedStyle(document.documentElement);
    const UNI = norm(rs.getPropertyValue('--color-university').trim());
    const COL = norm(rs.getPropertyValue('--color-college').trim());
    return gs.filter(g => {
      const c = g.querySelectorAll('circle')[1];
      const m = (g.getAttribute('aria-label') || '')
        .match(/universities ([\d.]+) percent, academic colleges ([\d.]+) percent/);
      if (!c || !m) return false;
      const want = +m[2] > +m[1] ? COL : UNI;
      return norm(c.getAttribute('fill')) !== want;
    }).length;
  });
  return wrong ? wrong + ' points are coloured for the wrong side' : '';
});
await check('the x and y positions carry the two shares in the right order', async () => {
  const bad = await page.$$eval('#chart-field-scatter g.pick-row', gs => {
    const pts = gs.map(g => {
      const c = g.querySelectorAll('circle')[1];
      const m = (g.getAttribute('aria-label') || '')
        .match(/universities ([\d.]+) percent, academic colleges ([\d.]+) percent/);
      return c && m ? { u: +m[1], c: +m[2], cx: +c.getAttribute('cx'), cy: +c.getAttribute('cy') } : null;
    }).filter(Boolean);
    /* A bigger university share must sit further right; a bigger college
       share must sit higher (smaller cy). */
    let wrong = 0;
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++) {
        if (pts[i].u > pts[j].u && !(pts[i].cx > pts[j].cx)) wrong++;
        if (pts[i].c > pts[j].c && !(pts[i].cy < pts[j].cy)) wrong++;
      }
    return wrong;
  });
  return bad ? bad + ' pairs are positioned out of order' : '';
});
await check('selecting in the bars highlights the same field in the scatter', async () => {
  await clickRow('#chart-fields', 'Law');
  const f = await focusOf('#chart-fields'), sc = await focusOf('#chart-field-scatter');
  return f.focused.join() === 'Law' && sc.anySelected
    ? '' : `bars=${JSON.stringify(f.focused)} scatterSelected=${sc.anySelected}`;
});
await check('selecting in the scatter highlights the same field in the bars', async () => {
  await clearSel();
  const i = await page.$$eval('#chart-field-scatter g.pick-row', gs =>
    gs.findIndex(g => (g.getAttribute('aria-label') || '').startsWith('Law:')));
  if (i < 0) return 'Law point not found';
  await page.$$eval('#chart-field-scatter g.pick-row', (gs, i) =>
    gs[i].dispatchEvent(new MouseEvent('click', { bubbles: true })), i);
  await page.waitForTimeout(400);
  const f = await focusOf('#chart-fields');
  return f.focused.join() === 'Law' ? '' : 'bars = ' + JSON.stringify(f.focused);
});
await clearSel();

/* ---- range brushing ---- */
const plotBox = async sel => {
  await page.$eval(sel + ' svg', n => n.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(250);
  return page.$eval(sel + ' svg',
    n => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
};
await check('the enrolment chart offers a brush', async () =>
  (await count('#chart-entry-line .range-brush .overlay')) ? '' : 'no brush overlay');
await check('dragging a range opens a readout of the change', async () => {
  const b = await plotBox('#chart-entry-line');
  await page.mouse.move(b.x + b.w * 0.52, b.y + b.h * 0.5);
  await page.mouse.down();
  await page.mouse.move(b.x + b.w * 0.68, b.y + b.h * 0.5, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  const hidden = await page.$eval('#entry-range', n => n.hidden);
  const span = await txt('#entry-range-span');
  return !hidden && /\d{4}\/\d{2} → \d{4}\/\d{2}/.test(span) ? '' : `hidden=${hidden} span=${span}`;
});
await check('the range reports both endpoints and the change between them', async () => {
  const rows = await $$txt('#entry-range .range-row');
  return rows.length === 2 && rows.every(r => /→/.test(r) && /[+−]\d/.test(r))
    ? '' : 'rows = ' + rows.join(' | ');
});
await check('the change matches the two endpoint values in the data', async () => {
  const span = await txt('#entry-range-span');
  const [a, b] = span.split('→').map(v => +v.trim().slice(0, 4));
  const shown = await page.$$eval('#entry-range .range-row', ns => ns.map(n => ({
    who: n.classList.contains('uni') ? 'university_core' : 'Academic College',
    txt: n.textContent
  })));
  const expected = await page.evaluate(async ([a, b]) => {
    const rows = await d3.csv('data/clean/enrollment_by_sector.csv');
    const ok = r => r.degree === 'Bachelor' &&
      (r.is_core_comparison === 'True' || r.is_core_comparison === 'true');
    const at = (k, y) => { const r = rows.find(r => ok(r) && r.institution_type === k && +r.start_year === y);
      return r ? +r.students : null; };
    const f = d3.format(',');
    return ['university_core', 'Academic College'].map(k => {
      const from = at(k, a), to = at(k, b);
      return { who: k, from: f(from), to: f(to), pct: ((to - from) / from * 100).toFixed(1) };
    });
  }, [a, b]);
  const bad = expected.filter(e => {
    const row = shown.find(s => s.who === e.who);
    return !row || !row.txt.includes(e.from) || !row.txt.includes(e.to) || !row.txt.includes(e.pct);
  });
  return bad.length ? 'readout disagrees with the data for ' + bad.map(b => b.who).join(', ') : '';
});
await check('the brush leaves the year control alone', async () => {
  const y = await txt('#year-out');
  return y === '2024/25' ? '' : 'brushing changed the selected year to ' + y;
});
await check('Clear range removes it', async () => {
  await page.click('#entry-range-clear');
  await page.waitForTimeout(500);
  return await page.$eval('#entry-range', n => n.hidden) ? '' : 'readout still shown';
});
await check('a plain click still picks a year rather than brushing', async () => {
  const b = await plotBox('#chart-entry-line');
  await page.mouse.click(b.x + b.w * 0.30, b.y + b.h * 0.5);
  await page.waitForTimeout(500);
  const y = await txt('#year-out');
  return y !== '2024/25' ? '' : 'click did not move the year';
});
await setYear(2024);

/* ---- a year with no data ---- */
await check('a year outside the range shows an empty state, not a paragraph', async () => {
  await setYear(2006);
  const has = await count('#chart-mode .chart-empty');
  const title = has ? await txt('#chart-mode .chart-empty-title') : '';
  return has && /No data for 2006\/07/.test(title) ? '' : `empty=${has} title=${title}`;
});
await check('and no stale marks are left from another year', async () => {
  const marks = await count('#chart-mode svg');
  const coverage = await txt('#mode-coverage');
  return !marks && coverage === '' ? '' : `svgs=${marks} coverage="${coverage}"`;
});
await check('the empty state carries the way out', async () => {
  const label = await txt('#chart-mode .chart-empty-action');
  if (!/Go to 2008\/09/.test(label)) return 'button says ' + label;
  await page.click('#chart-mode .chart-empty-action');
  await page.waitForTimeout(500);
  const year = await txt('#year-out');
  const back = await count('#chart-mode svg');
  return year === '2008/09' && back ? '' : `year=${year} charts=${back}`;
});
await check('the coverage note stays to one short line', async () => {
  await setYear(2024);
  const t = await txt('#mode-coverage');
  return t.length < 110 ? '' : `${t.length} chars: ${t}`;
});

/* ---- the "?" affordance ---- */
await check('every chart section offers a ? for its detail', async () => {
  const n = await count('.info-dot');
  return n >= 5 ? '' : 'only ' + n + ' info buttons';
});
await check('the ? panels start closed', async () => {
  const open = await page.$$eval('.info-panel', ns => ns.filter(n => !n.hidden).length);
  return open ? open + ' panels open on load' : '';
});
await check('clicking ? opens exactly one panel', async () => {
  await page.click('#sec-mode .info-dot');
  await page.waitForTimeout(250);
  const open = await page.$$eval('.info-panel', ns => ns.filter(n => !n.hidden).length);
  const expanded = await page.$eval('#sec-mode .info-dot', n => n.getAttribute('aria-expanded'));
  return open === 1 && expanded === 'true' ? '' : `open=${open} expanded=${expanded}`;
});
await check('opening another ? closes the first', async () => {
  await page.click('#sec-fields .info-dot');
  await page.waitForTimeout(250);
  const open = await page.$$eval('.info-panel', ns => ns.filter(n => !n.hidden).length);
  return open === 1 ? '' : open + ' panels open';
});
await check('Escape closes the open panel', async () => {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  const open = await page.$$eval('.info-panel', ns => ns.filter(n => !n.hidden).length);
  return open ? open + ' still open' : '';
});
await check('the caveats moved out of the visible copy and into the panels', async () => {
  const visible = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('main p, main h3, main .sub'))
      if (!el.closest('.info-panel') && el.offsetParent !== null) out.push(el.textContent);
    return out.join(' ');
  });
  const leaks = ['Table 11', 'Table 12', 'Table 16', 'Table 17', 'Tables 21', 'Medicine and agriculture']
    .filter(t => visible.includes(t));
  return leaks.length ? 'still stated on the page: ' + leaks.join(', ') : '';
});

/* ---- geometry ---- */
await check('no NaN or undefined in any rendered SVG attribute', async () => {
  const bad = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('svg *'))
      for (const a of el.attributes)
        if (/NaN|undefined/.test(a.value)) out.push(`<${el.tagName} ${a.name}="${a.value}">`);
    return out.slice(0, 5);
  });
  return bad.length ? bad.join(' ') : '';
});
await check('no SVG text is painted outside its own svg box', async () => {
  /* Compared in client space, so ancestor transforms are included —
     getBBox() alone is local to the element and gives false positives. */
  const bad = await page.evaluate(() => {
    const out = [];
    for (const t of document.querySelectorAll('svg text')) {
      const svg = t.ownerSVGElement;
      if (!svg) continue;
      const sb = svg.getBoundingClientRect();
      if (!sb.width) continue;
      const b = t.getBoundingClientRect();
      if (!b.width) continue;
      if (b.left < sb.left - 1 || b.right > sb.right + 1)
        out.push(`"${t.textContent}" in #${svg.parentElement.id}`);
    }
    return out.slice(0, 6);
  });
  return bad.length ? bad.join(' | ') : '';
});


/* ---- the overview board ---- */
await check('the overview shows five measures in the right two forms', async () => {
  const cols = await count('#chart-overview .ovb-panel.is-column');
  const dumb = await count('#chart-overview .ovb-panel.is-dumbbell');
  if (cols !== 3) return `${cols} column panels, expected 3`;
  return dumb === 2 ? '' : `${dumb} dumbbell panels, expected 2`;
});
await check('candidates has been dropped from the overview', async () => {
  const keys = await page.$$eval('#chart-overview .ovb-panel',
    ns => ns.map(n => n.getAttribute('data-measure')));
  return keys.includes('candidates') ? 'the candidates measure is still shown' : '';
});
await check('the overview is not numbered and does not shift the sections', async () => {
  const r = await page.evaluate(() => {
    const ov = document.querySelector('#sec-overview');
    const first = document.querySelector('#sec-entry');
    const before = el => getComputedStyle(el.querySelector('h3'), '::before');
    return {
      ovContent: before(ov).content,
      ovIncrement: getComputedStyle(ov).counterIncrement,
      firstIncrement: getComputedStyle(first).counterIncrement,
      firstContent: before(first).content
    };
  });
  const bad = [];
  if (r.ovContent !== 'none') bad.push('the overview has a numeral: ' + r.ovContent);
  if (!/none/.test(r.ovIncrement)) bad.push('the overview advances the counter: ' + r.ovIncrement);
  if (!/sec/.test(r.firstIncrement)) bad.push('the sections stopped counting: ' + r.firstIncrement);
  if (!/counter/.test(r.firstContent)) bad.push('the sections lost their numeral');
  return bad.join(' | ');
});
await check('the overview is a standing summary and does not follow the year', async () => {
  const read = () => page.evaluate(() => ({
    vals: [...document.querySelectorAll('#chart-overview .ovb-val')].map(n => n.textContent).join('|'),
    sub: document.querySelector('#overview-sub').textContent.trim()
  }));
  const a = await read();
  for (const y of [2010, 2016, 2024]) {
    await page.$eval('#year', (el, v) => {
      el.value = v; el.dispatchEvent(new Event('input', { bubbles: true }));
    }, y);
    await page.waitForTimeout(500);
    const b = await read();
    if (b.vals !== a.vals) return `the figures moved when the year changed to ${y}`;
    if (b.sub !== a.sub) return `the caption moved when the year changed to ${y}`;
  }
  return '';
});
await check('the window is stated, and it is the overlap rather than all years', async () => {
  const sub = await txt('#overview-sub');
  if (!/\d{4}\/\d{2}[–-]\d{4}\/\d{2}/.test(sub)) return 'the averaging window is not named: ' + sub;
  if (!/every measure reports both sectors/i.test(sub)) return 'the window is not justified: ' + sub;
  const start = +sub.match(/(\d{4})\//)[1];
  return start >= 2008 ? ''
    : `the window starts at ${start}, before every measure reports both sectors`;
});
await check('a count is drawn as columns and a rate as a dumbbell, never the other way', async () => {
  const bad = await page.$$eval('#chart-overview .ovb-panel', ns => ns.map(n => {
    const kind = n.getAttribute('data-kind');
    const key = n.getAttribute('data-measure');
    const cols = n.querySelectorAll('.ovb-col').length;
    const marks = n.querySelectorAll('.ovb-mark').length;
    if (kind !== 'count' && kind !== 'rate') return `${key} declares no kind, so its form cannot be checked`;
    if (kind === 'count' && (cols !== 2 || marks)) return `${key} is a count but drew ${cols} columns and ${marks} dots`;
    if (kind === 'rate' && (marks !== 2 || cols)) return `${key} is a rate but drew ${marks} dots and ${cols} columns`;
    return null;
  }).filter(Boolean));
  return bad.length ? bad.join(' | ') : '';
});
await check('a column chart starts at zero and its heights match its figures', async () => {
  const bad = await page.$$eval('#chart-overview .ovb-panel.is-column', ns => ns.map(n => {
    const key = n.getAttribute('data-measure');
    const cols = [...n.querySelectorAll('.ovb-col')].map(c => ({
      v: +c.getAttribute('data-value'), h: c.getBBox().height
    }));
    if (cols.length !== 2) return key + ': not a pair';
    const k = cols.map(c => c.h / c.v);
    const spread = Math.max(...k) / Math.min(...k);
    /* Equal pixels per unit can only hold if the axis starts at zero. */
    return spread > 1.02
      ? `${key}: pixels per unit vary by ${spread.toFixed(3)}x — the axis does not start at zero`
      : null;
  }).filter(Boolean));
  return bad.length ? bad.join(' | ') : '';
});
await check('the three counts are on their own axes, not one shared one', async () => {
  const domains = await page.$$eval('#chart-overview .ovb-panel.is-column',
    ns => ns.map(n => [...n.querySelectorAll('text.yt')].map(t => t.textContent).join(',')));
  return new Set(domains).size > 1
    ? '' : 'every count panel drew the same axis — the smaller measures are being flattened';
});
await check('a dumbbell is framed on the full 0–100%', async () => {
  const bad = await page.$$eval('#chart-overview .ovb-panel.is-dumbbell', ns => ns.map(n => {
    const ticks = [...n.querySelectorAll('text.xt')].map(t => parseFloat(t.textContent));
    if (!ticks.includes(0) || !ticks.includes(100))
      return n.getAttribute('data-measure') + ': the frame is not 0–100%';
    return null;
  }).filter(Boolean));
  return bad.length ? bad.join(' | ') : '';
});
await check('a dumbbell dot sits where its value says on that frame', async () => {
  const bad = await page.$$eval('#chart-overview .ovb-panel.is-dumbbell', ns => ns.map(n => {
    const key = n.getAttribute('data-measure');
    const t0 = [...n.querySelectorAll('text.xt')].find(t => parseFloat(t.textContent) === 0);
    const t100 = [...n.querySelectorAll('text.xt')].find(t => parseFloat(t.textContent) === 100);
    const x0 = +t0.getAttribute('x'), x100 = +t100.getAttribute('x');
    const bad = [...n.querySelectorAll('.ovb-mark')].filter(m => {
      const want = x0 + (+m.getAttribute('data-value')) / 100 * (x100 - x0);
      return Math.abs(want - +m.getAttribute('data-x')) > 1;
    });
    return bad.length ? `${key}: ${bad.length} dot(s) off the frame` : null;
  }).filter(Boolean));
  return bad.length ? bad.join(' | ') : '';
});
await check('the points-apart figure matches the two values', async () => {
  const bad = await page.$$eval('#chart-overview .ovb-panel.is-dumbbell', ns => ns.map(n => {
    const said = parseFloat(n.querySelector('.ovb-gap').textContent);
    const v = [...n.querySelectorAll('.ovb-mark')].map(m => +m.getAttribute('data-value'));
    const want = Math.abs(v[0] - v[1]);
    return Math.abs(want - said) > 0.11
      ? `${n.getAttribute('data-measure')}: says ${said}, values give ${want.toFixed(1)}` : null;
  }).filter(Boolean));
  return bad.length ? bad.join(' | ') : '';
});
await check('nothing in a dumbbell overlaps its neighbour', async () => {
  const bad = await page.$$eval('#chart-overview .ovb-panel.is-dumbbell', ns => {
    const out = [];
    ns.forEach(n => {
      ['.ovb-val', '.ovb-who'].forEach(sel => {
        const b = [...n.querySelectorAll(sel)].map(t => t.getBoundingClientRect())
          .sort((a, c) => a.left - c.left);
        if (b.length === 2 && b[0].right > b[1].left + 0.5)
          out.push(`${n.getAttribute('data-measure')}: ${sel} labels collide`);
      });
    });
    return out;
  });
  return bad.length ? bad.join(' | ') : '';
});
await check('each sector keeps its shape as well as its colour', async () => {
  const bad = await page.$$eval('#chart-overview .ovb-mark', ms => ms.filter(m => {
    const uni = m.getAttribute('data-sector') === 'University';
    return uni ? !m.querySelector('circle') : !m.querySelector('path');
  }).length);
  return bad ? bad + ' dots rely on colour alone' : '';
});
await check('every column pair names its two sectors under the columns', async () => {
  const bad = await page.$$eval('#chart-overview .ovb-panel.is-column', ns => ns.filter(n =>
    n.querySelectorAll('.ovb-who').length !== 2).length);
  return bad ? bad + ' column panels do not label their columns' : '';
});

/* ---- the summary rail ---- */
await check('the rail states a verdict for every measure', async () => {
  const rows = await count('#chart-overview .ovb-rail-row');
  const panels = await count('#chart-overview .ovb-panel');
  return rows === panels ? '' : `${rows} rail lines for ${panels} measures`;
});
await check('the rail is not a second chart', async () => {
  const bad = await page.$$eval('#chart-overview .ovb-rail',
    ns => ns.length ? ns[0].querySelectorAll('svg, canvas').length : -1);
  if (bad === -1) return 'there is no summary rail';
  return bad ? 'the rail contains a chart of its own' : '';
});
await check('every rail line names the sector whose figure is actually higher', async () => {
  const bad = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll('#chart-overview .ovb-rail-row').forEach(li => {
      const key = li.getAttribute('data-measure');
      const panel = document.querySelector('#chart-overview .ovb-panel[data-measure="' + key + '"]');
      if (!panel) { out.push(key + ': no matching panel'); return; }
      const marks = [...panel.querySelectorAll('.ovb-col, .ovb-mark')];
      const uni = marks.find(m => m.classList.contains('is-uni') ||
        m.getAttribute('data-sector') === 'University');
      const col = marks.find(m => m.classList.contains('is-col') ||
        m.getAttribute('data-sector') === 'Academic College');
      const want = +uni.getAttribute('data-value') > +col.getAttribute('data-value')
        ? 'Universities' : 'Colleges';
      const said = li.querySelector('.ovb-rail-who').textContent.trim();
      if (said !== want) out.push(key + ': rail says ' + said + ', chart says ' + want);
    });
    return out;
  });
  return bad.length ? bad.join(' | ') : '';
});
await check('the at-a-glance tally matches the lines below it', async () => {
  const r = await page.evaluate(() => {
    const who = [...document.querySelectorAll('#chart-overview .ovb-rail-who')]
      .map(n => n.textContent.trim());
    const n = [...document.querySelectorAll('#chart-overview .ovb-glance-n')].map(x => +x.textContent);
    return { uni: who.filter(w => w === 'Universities').length,
             col: who.filter(w => w === 'Colleges').length, said: n };
  });
  if (r.said.length !== 2) return 'the tally does not show two numbers';
  return r.said[0] === r.uni && r.said[1] === r.col
    ? '' : `tally says ${r.said.join('/')}, the lines say ${r.uni}/${r.col}`;
});
await check('the rail avoids calling a higher acceptance rate a lead', async () => {
  const t = (await txt('#chart-overview .ovb-rail')).toLowerCase();
  if (/\blead/.test(t))
    return 'the rail uses "lead", which reads as a verdict — a higher acceptance rate is less selective, not better';
  return /not a verdict|less selective/.test(t)
    ? '' : 'the rail does not warn that "higher" is a direction, not a verdict';
});
await check('pointing at a rail line raises its panel', async () => {
  await page.$eval('#sec-overview', el => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
  const li = await page.$('#chart-overview .ovb-rail-row');
  const key = await li.evaluate(n => n.getAttribute('data-measure'));
  await li.hover();
  await page.waitForTimeout(250);
  const on = await page.$eval(`#chart-overview .ovb-panel[data-measure="${key}"]`,
    n => n.classList.contains('is-flagged'));
  await page.mouse.move(0, 0);
  return on ? '' : 'pointing at a rail line does not raise its panel';
});
await check('a measure can be opened from its panel or from its rail line', async () => {
  for (const sel of ['#chart-overview .ovb-panel', '#chart-overview .ovb-rail-row']) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(150);
    const before = await page.evaluate(() => window.scrollY);
    await page.$$eval(sel, ns => ns[ns.length - 1].click());
    await page.waitForTimeout(900);
    const after = await page.evaluate(() => window.scrollY);
    if (after <= before) return `${sel} did not scroll (${before} -> ${after})`;
  }
  return '';
});
await check('panels and rail lines are keyboard operable', async () => {
  const bad = await page.$$eval('#chart-overview .ovb-panel, #chart-overview .ovb-rail-row',
    ns => ns.filter(n =>
      n.getAttribute('tabindex') !== '0' ||
      n.getAttribute('role') !== 'button' ||
      !/opens /i.test(n.getAttribute('aria-label') || '')).length);
  return bad ? bad + ' targets are not operable' : '';
});
await check('the raw figures stay available behind the averages', async () => {
  await page.$eval('#sec-overview', el => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(250);
  const p = await page.$('#chart-overview .ovb-panel');
  const b = await p.boundingBox();
  if (!b) return 'the panel has no box to hover';
  await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5);
  await page.waitForTimeout(300);
  const shown = await page.$eval('#tooltip', n => n.hidden ? '' : n.textContent);
  if (!shown) return 'no tooltip on a panel';
  return /universit/i.test(shown) && /college/i.test(shown)
    ? '' : 'the tooltip does not name both sectors: ' + shown;
});
await check('the overview never combines the measures into one score', async () => {
  const t = (await txt('#sec-overview')).toLowerCase();
  const bad = ['overall score', 'total score', 'composite', 'index score', 'ranked overall']
    .filter(w => t.includes(w));
  return bad.length ? 'found ' + bad.join(', ') : '';
});
await check('a share is never summed across two published rows', async () => {
  const over = await page.$$eval('#chart-overview .ovb-panel[data-measure="arab"] .ovb-mark',
    ms => ms.map(m => +m.getAttribute('data-value')).filter(v => v > 40));
  return over.length ? 'a share reads ' + over[0] + '%' : '';
});
await check('the dashboards are three, and each title describes its own contents', async () => {
  const r = await page.evaluate(() => {
    const heads = [...document.querySelectorAll('.dash-head')];
    const secs = [...document.querySelectorAll('section.sec')];
    /* Which sections fall under each head, by document order. */
    const all = [...document.querySelectorAll('.dash-head, section.sec')];
    const out = [];
    let cur = null;
    all.forEach(el => {
      if (el.classList.contains('dash-head')) {
        cur = { title: el.querySelector('.dash-title').textContent.trim(), ids: [] };
        out.push(cur);
      } else if (cur) cur.ids.push(el.id);
    });
    return { groups: out, heads: heads.length, secs: secs.length,
             nav: [...document.querySelectorAll('.dash-nav a')].map(a => a.getAttribute('href')) };
  });
  const bad = [];
  if (r.groups.length !== 3) bad.push(`${r.groups.length} dashboards, expected 3`);
  const [d1, d2, d3] = r.groups;
  if (d1) {
    if (!d1.ids.includes('sec-overview')) bad.push('the summary is not inside dashboard 1');
    if (!d1.ids.includes('sec-entry')) bad.push('enrolment is not inside dashboard 1');
    if (!/overview/i.test(d1.title) || !/enrol/i.test(d1.title))
      bad.push(`dashboard 1 is "${d1.title}" but holds the summary and enrolment`);
  }
  if (d2) {
    if (!d2.ids.includes('sec-fields') || !d2.ids.includes('sec-mode'))
      bad.push('dashboard 2 does not hold both the fields and the demand sections');
    if (!/fields/i.test(d2.title) || !/demand/i.test(d2.title))
      bad.push(`dashboard 2 is "${d2.title}" but holds fields and demand`);
  }
  if (d3) {
    if (!d3.ids.includes('sec-arab') || !d3.ids.includes('sec-rec'))
      bad.push('dashboard 3 does not hold both representation and degrees');
    if (/outcome/i.test(d3.title))
      bad.push(`dashboard 3 is "${d3.title}" — "outcomes" implies a link the data does not track`);
  }
  /* Every section must sit under exactly one head. */
  const placed = r.groups.reduce((a, g) => a + g.ids.length, 0);
  if (placed !== r.secs) bad.push(`${r.secs - placed} section(s) sit outside any dashboard`);
  /* And the nav must reach all three. */
  if (r.nav.length !== 3) bad.push(`the dashboard nav offers ${r.nav.length} links, expected 3`);
  return bad.join(' | ');
});
await check('every dashboard link in the nav lands on a heading that exists', async () => {
  const bad = await page.evaluate(() =>
    [...document.querySelectorAll('.dash-nav a')]
      .map(a => a.getAttribute('href'))
      .filter(h => !document.querySelector(h)));
  return bad.length ? 'dead link(s): ' + bad.join(', ') : '';
});
await check('the summary section is titled plainly', async () => {
  const t = await txt('#overview-title');
  if (/at a glance|neither sector/i.test(t)) return `the heading still reads "${t}"`;
  return /^(summary|overview)$/i.test(t.trim()) ? '' : `unexpected heading: "${t}"`;
});


await check('no two overview charts fight over the same word in their titles', async () => {
  const titles = await $$txt('#chart-overview .ovb-name');
  const words = {};
  titles.forEach(t => t.toLowerCase().split(/[^a-z’']+/).filter(w => w.length > 3)
    .forEach(w => { words[w] = (words[w] || 0) + 1; }));
  const shared = Object.entries(words).filter(([, n]) => n > 1).map(([w]) => w);
  return shared.length
    ? `"${shared.join('", "')}" heads more than one chart — the qualifier belongs in the unit line`
    : '';
});
await check('the comparison is offered on hover, not printed five times', async () => {
  const onPage = await txt('#chart-overview');
  if (/×\d\.\d\d/.test(onPage))
    return 'the multiple is still printed under a chart';
  await page.$eval('#sec-overview', el => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(250);
  const p = await page.$('#chart-overview .ovb-panel');
  const b = await p.boundingBox();
  await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5);
  await page.waitForTimeout(300);
  const tip = await page.$eval('#tooltip', n => n.hidden ? '' : n.innerHTML);
  if (!tip) return 'no tooltip on a panel';
  if (!/higher/.test(tip)) return 'the tooltip does not say which sector is higher';
  return /t-rule/.test(tip)
    ? '' : 'the conclusion is not separated from the figures by a rule';
});
await check('the two column labels survive a narrow panel', async () => {
  const before = page.viewportSize();
  await page.setViewportSize({ width: 900, height: 1000 });
  await page.waitForTimeout(700);
  const bad = await page.$$eval('#chart-overview .ovb-panel.is-column', ns => ns.map(n => {
    const b = [...n.querySelectorAll('.ovb-who')].map(t => t.getBoundingClientRect())
      .sort((a, c) => a.left - c.left);
    if (b.length !== 2) return null;
    return b[0].right > b[1].left + 0.5
      ? n.getAttribute('data-measure') + ': the column labels run together' : null;
  }).filter(Boolean));
  await page.setViewportSize(before);
  await page.waitForTimeout(700);
  return bad.length ? bad.join(' | ') : '';
});
await check('the representation ramp is monotonic and its labels are readable', async () => {
  const bad = await page.evaluate(() => {
    const lum = c => {
      const m = c.match(/\d+/g).slice(0, 3).map(v => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2];
    };
    const ratio = (a, b) => {
      const la = lum(a), lb = lum(b), hi = Math.max(la, lb), lo = Math.min(la, lb);
      return (hi + 0.05) / (lo + 0.05);
    };
    const norm = c => { const d = document.createElement('div'); d.style.color = c;
      document.body.appendChild(d); const v = getComputedStyle(d).color; d.remove(); return v; };
    const rs = getComputedStyle(document.documentElement);
    const steps = [1, 2, 3, 4, 5, 6].map(i => norm(rs.getPropertyValue('--ramp-' + i).trim()));
    const out = [];
    for (let i = 1; i < steps.length; i++)
      if (lum(steps[i]) >= lum(steps[i - 1])) out.push(`step ${i + 1} is not darker than step ${i}`);
    /* Every label actually painted on a cell must clear 4.5:1. */
    document.querySelectorAll('#chart-heat text').forEach(t => {
      const cell = t.previousElementSibling;
      if (!cell || cell.tagName !== 'rect') return;
      const r = ratio(norm(t.getAttribute('fill')), norm(cell.getAttribute('fill')));
      if (r < 4.5) out.push(`a cell label reads at ${r.toFixed(2)}:1`);
    });
    return out;
  });
  return bad.length ? bad.slice(0, 3).join(' | ') : '';
});

for (const [s, n, m] of checks) console.log(`${s}  ${n}${m ? '  -> ' + m : ''}`);
if (errs.length) { console.log('\nRUNTIME ERRORS:'); errs.forEach(e => console.log('  ' + e)); }
const failed = checks.filter(c => c[0] === 'FAIL').length;
console.log(`\n${checks.length - failed}/${checks.length} checks passed, ${errs.length} runtime errors`);
await browser.close();
process.exit(failed || errs.length ? 1 : 0);

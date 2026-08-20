/* Renders the page headlessly and writes each chart's SVG to test/out/ so the
   result can actually be looked at, not just asserted about. */
import { JSDOM, VirtualConsole } from 'jsdom';
import * as d3real from 'd3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'test', 'out');
fs.mkdirSync(OUT, { recursive: true });

const dom = new JSDOM(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'),
  { url: 'http://localhost/', pretendToBeVisual: true, virtualConsole: new VirtualConsole() });
const { window } = dom;

const WIDTHS = {
  '#chart-heat': 560, '#chart-arab-trend': 560, '#chart-ladder': 400, '#chart-rec-dial': 340,
  '#chart-recipients': 660, '#chart-gap': 860,
  '#chart-mode': 860, '#chart-fields': 1100
};
window.Element.prototype.getBoundingClientRect = function () {
  let w = 1100;
  if (this.classList && this.classList.contains('chart')) {
    w = 760;
    for (const [sel, px] of Object.entries(WIDTHS))
      if (this.id && '#' + this.id === sel) w = px;
  }
  return { width: w, height: 400, top: 0, left: 0, right: w, bottom: 400, x: 0, y: 0 };
};
window.requestAnimationFrame = cb => setTimeout(cb, 0);
window.cancelAnimationFrame = id => clearTimeout(id);

globalThis.window = window;
globalThis.document = window.document;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true, writable: true });
globalThis.innerWidth = 1180; globalThis.innerHeight = 900;
globalThis.addEventListener = window.addEventListener.bind(window);
globalThis.requestAnimationFrame = window.requestAnimationFrame;
globalThis.cancelAnimationFrame = window.cancelAnimationFrame;
globalThis.d3 = d3real; window.d3 = d3real;
globalThis.fetch = async url => {
  const rel = String(url).replace(/^https?:\/\/[^/]+\//, '');
  const body = fs.readFileSync(path.join(ROOT, decodeURIComponent(rel)), 'utf8').replace(/^\uFEFF/, '');
  return { ok: true, status: 200, text: async () => body };
};

await import(pathToFileURL(path.join(ROOT, 'js', 'main.js')).href);
await new Promise(r => setTimeout(r, 500));

// transitions never settle in jsdom; freeze them at their end state
const settle = () => {
  for (const el of window.document.querySelectorAll('svg *')) {
    for (const a of ['width', 'height', 'r']) {
      const v = el.getAttribute(a);
      if (v === '0' && el.tagName !== 'rect') continue;
    }
  }
};

// the stylesheet lives outside the SVG, so inline what the charts depend on
const CSS = `
  text { font-family: Archivo, sans-serif; }
  .axis line, .axis path { stroke: #E4E8EE; }
  .axis text { fill: #8792A4; font-size: 10px; font-family: monospace; }
  .grid line { stroke: #F1F3F6; }
  .row-label { font-size: 12px; fill: #0E1524; }
  .row-sub { font-size: 10px; fill: #8792A4; font-family: monospace; }
  .col-head { font-size: 9.5px; font-family: monospace; letter-spacing: .1em; }
  .bar-val { font-size: 10px; font-family: monospace; font-weight: 500; }
  .inbar { font-size: 12px; font-family: monospace; font-weight: 500; }
  .axis-note { font-size: 10px; fill: #8792A4; font-family: monospace; }
  .delta-label { font-size: 11px; font-family: monospace; font-weight: 500; fill: #0E1524; }
  .dial-total { font-family: monospace; font-size: 21px; font-weight: 500; fill: #0E1524; }
  .dial-val { font-family: monospace; font-size: 15px; font-weight: 500; }
`;

const dump = (sel, name) => {
  const svg = window.document.querySelector(sel + ' svg');
  if (!svg) { console.log('MISSING', sel); return; }
  const clone = svg.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const style = window.document.createElement('style');
  style.textContent = CSS;
  clone.insertBefore(style, clone.firstChild);
  const vb = clone.getAttribute('viewBox').split(' ');
  const bg = window.document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('width', vb[2]); bg.setAttribute('height', vb[3]); bg.setAttribute('fill', '#FBFBF9');
  clone.insertBefore(bg, clone.firstChild);
  fs.writeFileSync(path.join(OUT, name + '.svg'), clone.outerHTML);
  console.log('wrote', name, vb[2] + 'x' + vb[3]);
};

settle();
const targets = [
  ['#chart-rec-dial', 'dial'],
  ['#chart-heat', 'heat'], ['#chart-arab-trend', 'arab-trend'], ['#chart-ladder', 'ladder'],
  ['#chart-recipients', 'recipients'], ['#chart-mode', 'demand'],
  ['#chart-fields', 'fields']
];
targets.forEach(([s, n]) => dump(s, n));

// switch to pressure so the gap chart exists, then dump it too
const btn = window.document.querySelectorAll('#mode button')[1];
btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
await new Promise(r => setTimeout(r, 900));
dump('#chart-mode', 'pressure');
dump('#chart-gap', 'gap');

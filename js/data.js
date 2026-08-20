/* ══════════════════════════════════════════════════════════════
   data.js — shared layer. Loads once, owns all state.
   The comparison is University vs Academic College only. Colleges
   of education and the Open University are filtered out at load
   time so they can never leak into a denominator downstream.
   ══════════════════════════════════════════════════════════════ */

export const SECTORS = ['University', 'Academic College'];

/* ── State ────────────────────────────────────────────────
   There are TWO field selections, not one, because there are two field
   vocabularies in the source tables and they are not the same thing:

     state.field      a key in the applicant vocabulary (Tables 21/22)
     state.specField  a key in the first-year vocabulary (Table 12)

   They are only ever set together when the crosswalk says the two
   categories are the same population (`exact_match`). Where it does
   not, the selection stays in the chart the user made it in, and the
   other chart is left alone rather than highlighting a lookalike. */
export const state = {
  year: 2024,
  field: null,          // applicant-vocabulary key (Tables 21/22)
  specField: null,      // first-year-vocabulary key (Table 12)
  origin: null,         // 'demand' | 'spec' | 'explore' — where the pick came from
  drawerRange: 'comparable',   // 'comparable' | 'full'
  sort: 'demand'
};

const listeners = new Set();
export const on = cb => { listeners.add(cb); return () => listeners.delete(cb); };
export function set(key, value) {
  if (state[key] === value) return;
  state[key] = value;
  listeners.forEach(cb => cb(key, value));
}

/** Set both field keys at once and notify once, so no chart can ever
 *  repaint against a half-applied selection. */
export function setSelection({ field = null, specField = null, origin = null }) {
  if (state.field === field && state.specField === specField && state.origin === origin) return;
  state.field = field;
  state.specField = specField;
  state.origin = origin;
  listeners.forEach(cb => cb('field', field));
}
export const clearSelection = () => setSelection({});

/* ── Formatters ─────────────────────────────────────────── */
export const fmt = {
  num: d3.format(','),
  pct: d3.format('.1f'),
  ratio: d3.format('.2f')
};
export const academicYear = y => `${y}/${String(y + 1).slice(2)}`;

/* ── Load ───────────────────────────────────────────────── */
const nums = (row, cols) => {
  cols.forEach(c => { row[c] = row[c] === '' || row[c] == null ? null : +row[c]; });
  return row;
};
const isTrue = v => v === 'True' || v === 'true' || v === true;

export const data = {};

export async function load(base = 'data/clean/') {
  const [demand, spec, entrants, enrol, ladder, degShare, arab, womenTime, grads, crosswalk] = await Promise.all([
    d3.csv(base + 'demand_fields_clean.csv', d => nums(d, ['start_year', 'applicants', 'accepted_first', 'competition', 'applicants_share'])),
    d3.csv(base + 'field_specialization.csv', d => nums(d, ['start_year', 'freshmen', 'sector_share'])),
    d3.csv(base + 'entrants_by_sector.csv', d => nums(d, ['start_year', 'entrants'])),
    d3.csv(base + 'enrollment_by_sector.csv', d => nums(d, ['start_year', 'students'])),
    d3.csv(base + 'arab_degree_ladder.csv', d => nums(d, ['start_year', 'total_students', 'arab_students', 'arab_pct'])),
    d3.csv(base + 'degree_share.csv', d => nums(d, ['start_year', 'graduates', 'degree_share'])),
    d3.csv(base + 'arab_representation_clean.csv', d => nums(d, ['start_year', 'total_students', 'arab_students', 'arab_pct'])),
    // Table 20: 50 years of women among degree recipients — UNIVERSITIES ONLY.
    // No table reports sex by institution type over time, so this is context,
    // never a sector comparison. Not currently wired to a chart.
    d3.csv(base + 'women_recipients_time.csv', d => nums(d, ['start_year', 'recipients', 'women', 'women_pct'])),
    d3.csv(base + 'graduates_by_sector.csv', d => nums(d, ['start_year', 'graduates'])),
    // The published field crosswalk. It is the ONLY authority for which
    // categories in one table mean the same population as a category in
    // another — see buildFieldLinks() below.
    d3.csv(base + 'field_crosswalk.csv')
  ]);

  const two = d => SECTORS.includes(d.institution_type);

  /* Tables 21 and 22 do not describe the same field list.
     — Medicine and Agriculture are taught only at universities, so they are
       dropped: there is nothing to compare them against.
     — Languages & regional studies carries `excluded_from_comparison` from the
       cleaning step for 2008/09–2011/12, where colleges report nothing. The flag
       is set in preprocessing so the reason travels with the data instead of
       living as a magic number in the chart code. */
  const UNI_ONLY = new Set(['Medicine', 'Agriculture']);
  data.demand = demand.filter(d =>
    two(d) && d.competition != null &&
    !UNI_ONLY.has(d.field_en) &&
    !isTrue(d.excluded_from_comparison));

  /* Table 12: Medicine is dropped (university-only, no college row to compare
     against — verified against the raw table). Agriculture, unlike medicine,
     genuinely exists on both sides of Table 12 (288 university / 21 college
     first-year students in 2024/25) and stays in. Both the exclusion and the
     percentage-share denominator are decided in build_comparison.py, not
     here — this filter only has to agree with what Python already computed,
     never recompute or re-decide it. */
  data.spec = spec.filter(d => two(d) && d.field_key !== 'medicine');
  data.entrants = entrants.filter(two);

  /* enrollment_by_sector.csv (Table 1) no longer has a plain "University" row.
     It has two, on purpose — see build_enrollment.py:
       university_core             = University only.
       university_table11_aligned  = University + Academic Tracks under
                                      University Auspices, because Table 11
                                      (first-year students) has no separate row
                                      for those students at all, so its own
                                      "University" figure already includes them.
     `data.enrolled` (university_core) is the new Table 1 enrollment chart, both
     degrees. `data.enrolledAligned` (university_table11_aligned, Bachelor only)
     is ONLY for combining with Table 11 in the first-year-share chart, so that
     chart's numerator and denominator describe the same population. */
  data.enrolled = enrol
    .filter(d => isTrue(d.is_core_comparison))
    .map(d => ({ ...d, comparison_available: isTrue(d.comparison_available) }));
  data.enrolledAligned = enrol.filter(d =>
    d.degree === 'Bachelor' &&
    (d.institution_type === 'university_table11_aligned' || d.institution_type === 'Academic College'));
  data.ladder = ladder.map(d => ({
    ...d,
    not_offered: isTrue(d.not_offered),
    is_snapshot: isTrue(d.is_snapshot),
    derived: isTrue(d.arab_students_is_derived)
  }));
  data.degreeShare = degShare.filter(two);

  data.arab = arab
    .filter(d => isTrue(d.comparable_across_series) && ['University', 'Academic college'].includes(d.inst_key))
    .map(d => ({
      ...d,
      institution_type: d.inst_key === 'Academic college' ? 'Academic College' : 'University',
      // Table 16 stopped printing the head-count after 2011/12 and gives only the
      // percentage. Rebuilt in preprocessing from pct x sector total; flagged so
      // the tooltip can say the number is reconstructed rather than published.
      derived: isTrue(d.arab_students_is_derived)
    }));

  // only years where BOTH sectors report — colleges begin in 2008/09
  const uniYrs = new Set(data.demand.filter(d => d.institution_type === 'University').map(d => d.start_year));
  const colYrs = new Set(data.demand.filter(d => d.institution_type === 'Academic College').map(d => d.start_year));
  data.womenTime = womenTime;
  data.graduates = grads.filter(two);
  data.years = [...uniYrs].filter(y => colYrs.has(y)).sort(d3.ascending);

  data.fieldLabel = new Map(data.demand.map(d => [d.field_key, d.field_en]));
  data.specLabel = new Map(data.spec.map(d => [d.field_key, d.field_en]));
  /* Containment, kept only so a chart can *explain* a relationship in
     words. It is deliberately NOT used to drive highlighting — see
     buildFieldLinks(). */
  data.specOfField = new Map(data.demand.map(d => [d.field_key, d.spec_key]));
  data.fieldsOfSpec = d3.rollup(data.demand, v => [...new Set(v.map(d => d.field_key))],
    d => d.spec_key);

  buildFieldLinks(crosswalk);
  return data;
}

/* ══════════════════════════════════════════════════════════════════════
   THE FIELD CROSSWALK

   Two marks may only be linked because they describe the same analytical
   entity, never because their labels resemble one another. The applicant
   tables (21/22) and the first-year table (12) publish different field
   vocabularies, so a link between them has to be earned.

   Every pair is classified from data/clean/field_crosswalk.csv — the
   published mapping, not a guess made in the chart code:

     exact_match           one applicant field IS the Table 12 category.
                           Cross-highlighting is allowed.
     defensible_aggregate  the Table 12 category is exactly the union of
                           several applicant fields. Meaningful, but it is
                           not the same population as any one of them.
     partial_overlap       an applicant field is one part of a Table 12
                           category, with no way to isolate its share.
     no_match              the category does not appear in the other table.

   ONLY exact_match drives automatic highlighting. Everything else keeps
   the selection in the chart it was made in. This is why selecting Arts,
   Languages or General humanities no longer lights up Humanities: those
   three are parts of it, not it.
   ══════════════════════════════════════════════════════════════════════ */

export const LINK = {
  EXACT: 'exact_match',
  AGGREGATE: 'defensible_aggregate',
  PARTIAL: 'partial_overlap',
  NONE: 'no_match'
};

function buildFieldLinks(crosswalk) {
  /* Applicant-vocabulary rows of the published crosswalk, grouped by the
     Table 12 bucket each one falls into. */
  const demandRows = (crosswalk || []).filter(r => r.vocabulary === 'demand');
  const membersOf = d3.rollup(demandRows,
    v => [...new Set(v.map(d => d.field_key_l2))],
    d => d.field_key_spec);

  const specKeys = new Set(data.spec.map(d => d.field_key));
  const demandKeys = new Set(data.demand.map(d => d.field_key));

  /* demand key -> { spec, relationship, linkAllowed, siblings } */
  const fromDemand = new Map();
  /* spec key -> { demand, relationship, linkAllowed, members } */
  const fromSpec = new Map();

  for (const [specKey, members] of membersOf) {
    const inSpec = specKeys.has(specKey);
    /* One applicant field, carrying the same key, in a Table 12 bucket of
       its own: the two rows count the same population. */
    const exact = inSpec && members.length === 1 && members[0] === specKey;

    members.forEach(k => {
      fromDemand.set(k, exact
        ? { spec: specKey, relationship: LINK.EXACT, linkAllowed: true, siblings: [] }
        : {
            spec: inSpec ? specKey : null,
            relationship: inSpec ? LINK.PARTIAL : LINK.NONE,
            linkAllowed: false,
            siblings: members.filter(m => m !== k)
          });
    });

    if (inSpec)
      fromSpec.set(specKey, exact
        ? { demand: members[0], relationship: LINK.EXACT, linkAllowed: true, members }
        : { demand: null, relationship: LINK.AGGREGATE, linkAllowed: false, members });
  }

  /* Anything the crosswalk does not mention at all. */
  demandKeys.forEach(k => {
    if (!fromDemand.has(k))
      fromDemand.set(k, { spec: null, relationship: LINK.NONE, linkAllowed: false, siblings: [] });
  });
  specKeys.forEach(k => {
    if (!fromSpec.has(k))
      fromSpec.set(k, { demand: null, relationship: LINK.NONE, linkAllowed: false, members: [] });
  });

  data.linkFromDemand = fromDemand;
  data.linkFromSpec = fromSpec;
}

/** The Table 12 key that means the same population as this applicant
 *  field, or null when no exact match exists. */
export function specKeyFor(fieldKey) {
  const l = fieldKey && data.linkFromDemand.get(fieldKey);
  return l && l.linkAllowed ? l.spec : null;
}
/** The applicant-table key that means the same population as this Table 12
 *  category, or null when no exact match exists. */
export function fieldKeyFor(specKey) {
  const l = specKey && data.linkFromSpec.get(specKey);
  return l && l.linkAllowed ? l.demand : null;
}
export const demandLink = k => (k && data.linkFromDemand.get(k)) || null;
export const specLink = k => (k && data.linkFromSpec.get(k)) || null;

/** Why a selection does not cross over, for the chart that cannot
 *  follow it. Kept to one short line: what the reader needs is that the
 *  categories differ, not a citation. */
export function linkExplanation(fieldKey, specKey) {
  if (fieldKey) {
    const l = demandLink(fieldKey);
    if (l && l.relationship === LINK.PARTIAL) {
      const bucket = data.specLabel.get(l.spec) || l.spec;
      return `No directly comparable field here — this chart counts ` +
             `${data.fieldLabel.get(fieldKey)} inside ${bucket}.`;
    }
    return 'No directly comparable field here.';
  }
  if (specKey) {
    const l = specLink(specKey);
    if (l && l.relationship === LINK.AGGREGATE) {
      const parts = l.members.map(k => data.fieldLabel.get(k) || k);
      return `No directly comparable field here — this chart splits ` +
             `${data.specLabel.get(specKey) || specKey} into ${parts.join(', ')}.`;
    }
    return 'No directly comparable field here.';
  }
  return '';
}

/* ── Selectors ──────────────────────────────────────────── */

/** One row per field. Every field_key now maps to exactly one field, so this is
 *  a lookup rather than an aggregation — but it is still written as a rollup so
 *  that a future table with repeated keys fails loudly instead of silently
 *  dropping rows. */
function collapse(rows) {
  return d3.rollup(rows, v => {
    const applicants = d3.sum(v, d => d.applicants);
    const accepted = d3.sum(v, d => d.accepted_first);
    return {
      field_key: v[0].field_key,
      field_en: v[0].field_en,
      spec_key: v[0].spec_key,
      applicants,
      accepted_first: accepted,
      /* Admission pressure is READ from the cleaned table, not derived
         here. One key is one row, so the published value is the value;
         the ratio is only computed in the (currently impossible) case of
         several rows sharing a key, where a published figure for the
         combination does not exist. */
      competition: v.length === 1
        ? v[0].competition
        : (accepted ? applicants / accepted : null),
      competition_is_published: v.length === 1,
      applicants_share: d3.sum(v, d => d.applicants_share)
    };
  }, d => d.field_key);
}

export function pairedDemand(year = state.year) {
  const uni = collapse(data.demand.filter(d => d.start_year === year && d.institution_type === 'University'));
  const col = collapse(data.demand.filter(d => d.start_year === year && d.institution_type === 'Academic College'));
  return [...col.keys()].filter(k => uni.has(k)).map(k => {
    const u = uni.get(k), c = col.get(k);
    return {
      field_key: k, field_en: u.field_en,
      uniD: u.applicants_share, colD: c.applicants_share,
      uniC: u.competition, colC: c.competition,
      uniA: u.applicants, colA: c.applicants,
      gap: u.competition - c.competition,
      // a ratio built on a handful of places is noise; the chart draws these hollow
      small: Math.min(u.applicants, c.applicants) < 200
    };
  }).filter(d => d.uniC != null && d.colC != null);
}

/** Field composition of each sector. Both sides already sum to 100 (less
 *  medicine and agriculture, dropped upstream in load()).
 *  Table 12's "humanities" still covers three demand fields internally —
 *  `members` says so only so the chart knows not to make it clickable. */
export function pairedSpec(year = state.year) {
  const rows = data.spec.filter(d => d.start_year === year);
  const uni = new Map(rows.filter(d => d.institution_type === 'University').map(d => [d.field_key, d]));
  const col = new Map(rows.filter(d => d.institution_type === 'Academic College').map(d => [d.field_key, d]));
  return [...new Set([...uni.keys(), ...col.keys()])].map(k => {
    const u = uni.get(k), c = col.get(k);
    return {
      field_key: k, field_en: (u || c).field_en,
      uni: u ? u.sector_share : 0, col: c ? c.sector_share : 0,
      uniN: u ? u.freshmen : 0, colN: c ? c.freshmen : 0,
      members: data.fieldsOfSpec.get(k) || []
    };
  }).filter(d => d.uni > 0 || d.col > 0);
}

/** Full history for one field, split by sector. */
export function fieldSeries(fieldKey, { range } = {}) {
  return SECTORS.map(sector => {
    const values = data.demand
      .filter(d => d.field_key === fieldKey && d.institution_type === sector)
      .filter(d => !range || (d.start_year >= range.start && d.start_year <= range.end))
      .map(d => ({
        start_year: d.start_year,
        applicants: d.applicants,
        accepted_first: d.accepted_first,
        competition: d.competition,
        applicants_share: d.applicants_share
      }))
      .sort((a, b) => a.start_year - b.start_year);
    return { sector, values };
  }).filter(s => s.values.length);
}

/** The window in which BOTH sectors report this field.
 *
 *  A side-by-side comparison that runs further back on one side than the
 *  other invites the reader to compare a period only one sector has. The
 *  drawer therefore defaults to this intersection:
 *
 *      start = max(first university year, first college year)
 *      end   = min(last  university year, last  college year)
 *
 *  `full` keeps the union, for the explicit "Full history" mode.
 *  `trimmed` says whether the two differ, so the UI can be honest about
 *  what it is holding back. */
export function comparableRange(fieldKey) {
  const per = SECTORS.map(sector => {
    const yrs = data.demand
      .filter(d => d.field_key === fieldKey && d.institution_type === sector)
      .map(d => d.start_year);
    return yrs.length ? { sector, start: d3.min(yrs), end: d3.max(yrs), n: yrs.length } : null;
  }).filter(Boolean);

  if (per.length < 2) {
    const only = per[0];
    return only
      ? { start: only.start, end: only.end, full: { start: only.start, end: only.end },
          trimmed: false, bothSectors: false, per }
      : null;
  }

  const start = d3.max(per, p => p.start);
  const end = d3.min(per, p => p.end);
  const full = { start: d3.min(per, p => p.start), end: d3.max(per, p => p.end) };
  return {
    start, end, full, per,
    bothSectors: true,
    trimmed: start > full.start || end < full.end,
    droppedStart: start > full.start ? full.start : null,
    droppedEnd: end < full.end ? full.end : null
  };
}

/* ══════════════════════════════════════════════════════════════════════
   THE OVERVIEW

   A standing summary of the whole study, not a view of one year. It answers
   the question the page opens with — who comes out ahead — and the honest
   answer is that neither does: each sector leads on three of the six
   measures, and which three is the finding.

   WHY 2008/09 ONWARDS AND NOT "ALL YEARS".
   Averaging each measure over its own full history looks more generous with
   the data and is badly wrong. The six series start in six different years:
   degrees run from 1979, enrolment from 1984, representation from 1999,
   candidates only from 2008. Academic colleges barely existed before the
   mid-1990s, so a bachelor-enrolment average that reaches back to 1984 is
   mostly averaging an era with one sector in it, while the candidates
   average is not. Done that way the summary reports universities ahead on
   five of six — an artefact of the windows, not a fact about the sectors.
   Two measures flip outright: bachelor enrolment and Arab representation
   both read "universities lead" on all-years and "colleges lead" today.

   So the window is the intersection: the years in which EVERY measure
   reports both sectors. One window, one era, six comparable averages.
   It is computed from the data rather than written down here, so it
   follows the tables if they are extended.
   ══════════════════════════════════════════════════════════════════════ */

const UNI_ENROL_KEY = 'university_core';

/** year → [universities, colleges] for one measure. */
function pairSeries(rows, uniKey, valueOf, { mode = 'sum' } = {}) {
  const out = new Map();
  rows.forEach(d => {
    const k = d.institution_type === uniKey ? 'u'
      : d.institution_type === 'Academic College' ? 'c' : null;
    if (!k) return;
    const at = out.get(d.start_year) || { u: [], c: [] };
    at[k].push(valueOf(d));
    out.set(d.start_year, at);
  });
  const val = list => !list.length ? null
    : mode === 'one' ? (list.length === 1 ? list[0] : null)
    : d3.sum(list);
  const pairs = new Map();
  out.forEach((v, y) => {
    const u = val(v.u), c = val(v.c);
    if (u != null && c != null) pairs.set(y, [u, c]);
  });
  return pairs;
}

/** Sector-wide admission pressure per year: total candidates over total
 *  accepted-and-enrolled. An aggregate of the counts, never a re-derivation
 *  of the published per-field ratio, and never an average of those ratios —
 *  which would weight a 200-applicant field like a 20,000-applicant one. */
function pressureSeries() {
  const by = d3.rollup(
    data.demand.filter(d => d.applicants != null && d.accepted_first),
    v => ({ a: d3.sum(v, d => d.applicants), k: d3.sum(v, d => d.accepted_first) }),
    d => d.start_year, d => d.institution_type);
  const out = new Map();
  by.forEach((sectors, y) => {
    const u = sectors.get('University'), c = sectors.get('Academic College');
    if (u && c && u.k && c.k) out.set(y, [u.a / u.k, c.a / c.k]);
  });
  return out;
}

/** Sector-wide acceptance rate per year: accepted-and-enrolled over
 *  candidates. The counts are summed before dividing, which is the only
 *  correct way to aggregate a rate — averaging the per-field rates would
 *  weight a 200-candidate field like a 20,000-candidate one. */
function acceptanceSeries() {
  const by = d3.rollup(
    data.demand.filter(d => d.applicants && d.accepted_first != null),
    v => ({ a: d3.sum(v, d => d.applicants), k: d3.sum(v, d => d.accepted_first) }),
    d => d.start_year, d => d.institution_type);
  const out = new Map();
  by.forEach((sectors, y) => {
    const u = sectors.get('University'), c = sectors.get('Academic College');
    if (u && c && u.a && c.a) out.set(y, [u.k / u.a * 100, c.k / c.a * 100]);
  });
  return out;
}

let _summary;

/* ══════════════════════════════════════════════════════════════════════
   TWO DENOMINATORS, AND WHY THAT IS THE POINT

   Every row in the overview is drawn on a 0–100% axis, but the 100% does
   not mean the same thing in both halves, and pretending it did would be
   the error the chart exists to avoid.

     SHARE OF THE COMBINED TOTAL — for counts. Denominator is
     universities + academic colleges. Every bachelor student in the two
     sectors is at one or the other, so the pair really does split 100%
     and 50% really is an even split.

     RATE WITHIN EACH SECTOR — for rates. Denominator is that sector's own
     population. An acceptance rate and an Arab share are properties OF a
     sector, not slices of a shared pie: both sectors could accept 90% of
     their candidates. Forcing these into U + C = 100% would produce a
     number with no referent at all.

   The two halves are therefore separated in the chart, each labelled with
   its own denominator.
   ══════════════════════════════════════════════════════════════════════ */
export function overviewSummary() {
  if (_summary) return _summary;

  const series = {
    bachelor: pairSeries(data.enrolled.filter(d => d.degree === 'Bachelor'),
      UNI_ENROL_KEY, d => d.students),
    master: pairSeries(data.enrolled.filter(d => d.degree === 'Master'),
      UNI_ENROL_KEY, d => d.students),
    degrees: pairSeries(data.graduates, 'University', d => d.graduates),
    acceptance: acceptanceSeries(),
    /* series, not degree: Table 16 publishes an all-students AND a freshman
       bachelor row per sector, and a share may never be summed. */
    arab: pairSeries(data.arab.filter(d => d.series === 'Bachelor'),
      'University', d => d.arab_pct, { mode: 'one' })
  };

  const keys = Object.keys(series);
  let common = new Set(series[keys[0]].keys());
  keys.slice(1).forEach(k => { common = new Set([...common].filter(y => series[k].has(y))); });
  const years = [...common].sort(d3.ascending);
  const win = { start: years[0], end: years[years.length - 1], n: years.length };

  const mean = key => {
    const s = series[key];
    return [d3.mean(years, y => s.get(y)[0]), d3.mean(years, y => s.get(y)[1])];
  };

  /* A count is plotted as itself. It used to be converted to a share of
     the two sectors combined, which was true but threw the quantity away:
     "55.7% of the two" and "93,124 students a year" are not equally
     informative, and a paired column can carry the second. */
  const countRow = (key, label, raw, extra) => {
    const [u, c] = mean(key);
    return {
      key, label, kind: 'count',
      uni: u, col: c, rawUni: u, rawCol: c, rawUnit: raw,
      leader: c > u ? 'Academic College' : u > c ? 'University' : null,
      times: Math.max(u, c) / Math.min(u, c),
      ...extra
    };
  };

  /* A rate stays a rate, measured inside its own sector. */
  const rateRow = (key, label, raw, extra) => {
    const [u, c] = mean(key);
    return {
      key, label, kind: 'rate',
      uni: u, col: c, rawUni: u, rawCol: c, rawUnit: raw,
      leader: c > u ? 'Academic College' : u > c ? 'University' : null,
      times: Math.max(u, c) / Math.min(u, c),
      points: Math.max(u, c) - Math.min(u, c),
      ...extra
    };
  };

  /* Grouped by theme, because that is how the page's sections are
     organised and how a reader looks for a measure. The denominator is
     still the harder constraint, so a theme never straddles one: the
     acceptance rate sits with representation rather than with candidates,
     because it is a rate and candidates is a share, and putting them on
     one axis under one heading would invite them to be read as the same
     kind of number. The heading of each group names its denominator. */
  /* Two groups, and the split is the denominator, not the topic. Counts
     are drawn as paired columns because a column's height IS the quantity
     and the pair sits on one axis; rates are drawn as dumbbells on a
     0–100% axis because what matters about them is where each sector sits
     between nothing and everything, and how far apart the two are. */
  const groups = [
    {
      key: 'scale', title: 'Scale & output', kind: 'count', form: 'column',
      note: 'yearly average, in people',
      rows: [
        /* "Bachelor" appeared in two of the three titles and read as the
           subject rather than the qualifier. The degree level moves to the
           unit line under each title, where it belongs. */
        countRow('bachelor', 'Undergraduates', 'bachelor students enrolled',
          { target: 'sec-entry', see: 'Enrollment by Institution Type' }),
        countRow('master', 'Master’s students', 'master students enrolled',
          { target: 'sec-entry', see: 'Enrollment by Institution Type' }),
        countRow('degrees', 'Degrees awarded', 'bachelor degrees, each year',
          { target: 'sec-rec', see: 'Where Students Are Graduating From' })
      ]
    },
    {
      key: 'access', title: 'Access & representation', kind: 'rate', form: 'dumbbell',
      note: 'each sector measured against its own population',
      rows: [
        rateRow('acceptance', 'Acceptance rate', 'of candidates accepted and enrolled',
          { target: 'sec-mode', see: 'Demand & Admission Pressure', derived: true }),
        rateRow('arab', 'Arab representation', 'of bachelor students',
          { target: 'sec-arab', see: 'Where Arab Students Are Represented' })
      ]
    }
  ];

  const all = groups.flatMap(g => g.rows);
  const tally = {
    uni: all.filter(r => r.leader === 'University').length,
    col: all.filter(r => r.leader === 'Academic College').length,
    total: all.length
  };

  return (_summary = { window: win, groups, tally });
}

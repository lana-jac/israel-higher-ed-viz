# University vs College — Israeli Higher Education

Interactive comparison of Israel's universities and academic colleges, built on
CBS tables 1–23 (תשפ"ה / 2024–25).

## Run

    python3 -m http.server 8000

then open <http://localhost:8000>. The charts fetch CSVs, so opening
`index.html` from the file system will not work.

## Layout

    index.html            page structure
    css/style.css         design system
    js/data.js            loading, shared state, selectors
    js/compare.js         chart components
    js/main.js            wiring
    data/source/          CBS tables as downloaded, plus extracted CSVs
    data/clean/           analysis-ready CSVs (generated)
    preprocessing/        the scripts that generate data/clean
    test/                 headless render suite

## Design system

One palette carries all meaning. **Universities are always teal
(`#0A6E8C`); academic colleges are always gold (`#B8790A`)** — in every
chart, in the legend, in the KPI rules. Red is reserved for errors.
The `-dark` variants (`#053C4D`, `#6B4400`) are used wherever a
sector colour becomes small text on white, where they clear 11.9:1 and
8.6:1. Where a sector colour is the *background* instead, the pattern
flips to keep both readable: white type on the teal (5.8:1) and dark
ink on the gold (4.9:1) — gold clears AA for large text with white on
it, but not for small text, so small text on gold stays dark ink.

Colour is never the only cue. Every series also carries a shape —
**circle for universities, diamond for academic colleges** — used for
point markers and repeated in the legend swatches, so the two series stay
separable in greyscale, under colour blindness, and in forced-colors
mode. (The pair measures ΔE 23.1 under protanopia, so the shape is
belt-and-braces rather than a rescue.)

All chart styling lives in `:root` custom properties in `css/style.css`
— colours, line widths (`--line-width`, `--line-width-active`), dim
opacity, marker and halo radii, reference-line weight, bar radius.
`compare.js` reads them at draw time via `theme()`; nothing is hard-coded
in the drawing code except fallbacks for the headless test environment.
(An earlier version of this project trialled a second "statistical
bulletin" visual register behind a Design A/B switch; it was dropped
after review, and `theme()` now just keeps the drawing code in sync
with the one design's CSS custom properties rather than switching
between two.)

## Rebuilding the data

    cd preprocessing
    python3 build_crosswalk.py     # field vocabularies -> keys
    python3 clean.py               # demand, freshmen, women, Arab representation
    python3 build_sector.py        # entrants and graduates by sector
    python3 build_enrollment.py    # bachelor enrolment by sector
    python3 build_women_time.py    # Table 20, universities only
    python3 build_comparison.py    # specialisation, degree ladder, degree shares

Order matters: `clean.py` needs the crosswalk, `build_comparison.py` needs the
output of `clean.py` and `build_sector.py`.

## Tests

    npm install
    node test/render.test.mjs      # headless, jsdom
    node test/dump.mjs             # writes each chart to test/out/*.svg

The render suite builds the real page in jsdom, drives every control, and fails
on any runtime error, any missing chart, or any NaN in rendered SVG geometry.

The visual pass added interaction behaviour that jsdom cannot exercise —
hover emphasis, keyboard focus on a line, tooltip placement, text
measurement, and the responsive layout. Those are covered by a
browser-based suite that re-runs every jsdom assertion plus many more:

    node verify.mjs                # Playwright, needs the local server running

It checks hover dimming and line thickening, keyboard focus and
arrow-key traversal, that Enter on a focused point selects that year,
that a year change moves the line marker, the KPI values and the
comparison bar together, that no SVG text is painted outside its own chart at
either 1440px or 380px, and that nothing overflows horizontally on
mobile.

## Linking rules

Two visual marks are linked only when they represent the same analytical
entity — the same academic year, the same institution type, the same
degree level, or a field pair the published crosswalk marks as an exact
match. A label similarity is never sufficient evidence.

`data/clean/field_crosswalk.csv` is the only authority for field links.
`js/data.js` classifies every pair from it at load time:

| relationship | meaning | cross-highlights |
|---|---|---|
| `exact_match` | one applicant field IS the Table 12 category | yes |
| `defensible_aggregate` | the Table 12 category is exactly the union of several applicant fields | no |
| `partial_overlap` | an applicant field is one part of a Table 12 category | no |
| `no_match` | the category does not appear in the other table | no |

Table 12 publishes one **Humanities** row covering what Tables 21–22
split into **General humanities**, **Languages & regional studies** and
**Arts**. Those four are therefore `defensible_aggregate` / `partial_overlap`
and never cross-highlight; the chart that cannot follow the selection
says so in words. Every other field pair is an exact match and does.

The same rule blocks a population × field filter: Tables 16–17 report
Arab students by institution type and degree level, never by field, so
there is no joint distribution to filter the field charts with. The
Explore control navigates to the representation section instead, and
says why.

## The two field views

Section 02 shows the same rows twice, because they answer different
questions. The **mirrored bars** answer "how big is this field on each
side" — precise, one field at a time. The **scatter** puts university
share on x and college share on y with a parity diagonal, and answers
"which side is this field's home" in one look: distance from the
diagonal is how lopsided a field is, the side it falls on says which
way. Business & management and Law sit well above the line; biological
and physical sciences sit near zero on the college axis.

Colour in the scatter follows the institution palette rather than
inventing a third hue — gold for a field that leans to colleges, teal
for one that leans to universities. Position carries the magnitude;
colour only repeats the direction the diagonal already shows. Selecting
a point selects the same field in the bars, and the other way round.

## Range brushing

The year control answers "how many in this year". Dragging across the
enrolment timeline answers "how much did this change between these
years" — a question a single-year dashboard cannot ask at all. The
brush snaps to whole years and the readout reports both endpoints and
the change between them, computed from those two values with nothing
fitted or smoothed. A drag that collapses to a point is treated as a
click on that year, so picking a single year still works exactly as
before.

## Coordinated views

- **One selected year** drives every chart that has the dimension. Where
  a chart cannot show the selected year it says so and offers to move the
  dashboard to the nearest year it can — it never draws a different
  year's value under the selected year's heading.
- **One selected field**, held in a persistent chip, clearable by its ×,
  by Escape, or by clicking blank chart space.
- **Focus + context**: a selection drops the other rows to 0.45 opacity
  rather than hiding them, because the point of selecting a field is to
  see where it sits relative to the rest.
- **The value on a line's end label is the selected year's value**, not a
  frozen latest-year figure. Numbers are not printed on the points — that
  crowds a busy plot — except in the Arab representation trend, where
  reading a share off the line year by year is the whole job.
- **A year a chart cannot show gets an empty state**, in the chart's own
  place, carrying a button to the nearest year it can — never a stale
  render from another year sitting under the new year's heading.
- **Selection is shown by emphasis, not by a box.** The chosen marks keep
  full saturation while the others step back by lightening their own hue
  — a de-emphasised university bar is still teal, a college bar still
  gold, never grey. Row names keep full contrast throughout, because
  fading a label with its bar makes the chart look broken rather than
  backgrounded.
- **The two drawer charts are one reading**: same comparable window, same
  x axis, same selected-year marker, and hovering either echoes the year
  onto the other.

## Explanations

Definitions, caveats and provenance sit behind a **?** button on each
section rather than in permanent paragraphs beside the charts. Source
tables are not named in the visible copy; where a caveat changes how a
chart should be read, it is in that section's panel. One panel is open
at a time, and Escape closes it.

## Terminology

**Admission pressure** is candidates per accepted-and-enrolled student, as
published by CBS. It is read from `demand_fields_clean.csv`, never
re-derived in the chart code. It reflects how many places were on offer,
not academic selectivity. The older "per place" wording has been removed.

## Accessibility notes

- Every interactive element has default, hover, keyboard-focus,
  active/selected and (where relevant) disabled states. Focus is never
  removed, only replaced: `outline: 3px solid rgba(18,101,127,.3)` on
  HTML elements, and an equivalent 2px teal ring drawn as a stroke on
  SVG rows, since a CSS outline on an SVG `<g>` is not painted
  consistently across browsers.
- Selection is never signalled by colour alone. It also changes line
  width, opacity, marker presence, outline or text weight.
- Time-series lines are focusable. Focus emphasises the series and reads
  out its value; arrow keys walk it year by year; Enter selects the year
  for the dashboard. The heatmap works the same way.
- Tooltips enhance and never gate: every value they show is also
  reachable from a direct label, an axis, or the accessible name of the
  mark.

## Methodological constraints

These are properties of the source tables, not choices that can be tuned:

- **Applicants are not first-year students.** Tables 21–22 count applicants by
  first-preference field; tables 11–12 count people who enrolled. There is no
  valid conversion between them, and none is computed.
- **Applicants per place is not selectivity.** It reflects how many places were
  on offer. Fields with under 200 applicants are drawn hollow because the ratio
  rests on very few places.
- **Arab representation exists only at institution-type level**, never by field.
- **Bachelor and master's are separate populations** measured in the same year.
  The degree-level dumbbell is not a cohort moving up.
- **Graduates per entrant is not a completion rate.** Nothing here divides
  graduates by the students who started.

## Data decisions worth knowing

- **Twelve demand fields, none nested.** Tables 21–22 publish 14 fields; medicine
  and agriculture are dropped because academic colleges do not teach them. Every
  remaining field has its own key.
- **Field specialisation (Table 12) drops the same two fields, and cannot split
  Humanities.** Medicine (university-only) and agriculture are excluded from the
  field-composition chart for the same reason as above. Table 12 also reports
  Humanities as one row, where the applicant tables split it into General
  humanities, Languages, and Arts — that row is shown plainly rather than
  flagged as a bucket, and it has no single applicant field to link to. The
  percentages still divide by every first-year student in the sector,
  agriculture and medicine included, so the visible rows do not sum to
  exactly 100%.
- **A year can show eleven fields.** A field is drawn only where both sectors
  report it. Academic colleges recorded no applicants to physical sciences in
  2023/24 or 2024/25, and none to languages & regional studies before 2012/13.
  The chart names what is missing rather than quietly dropping it.
- **Languages & regional studies starts in 2012/13** on both sides. The rows stay
  in the denominator, so no other field's share moves.
- **Arab head-counts before 2023/24 are reconstructed.** Table 16 prints only the
  percentage and the sector total for those years. The count is rebuilt as
  share × total, which reproduces the printed figure exactly on the two years
  where CBS publishes both. Every reconstructed cell is flagged and the tooltip
  says so. The shares themselves are as published.
- **Colleges of education and the Open University are excluded throughout**,
  including from every denominator, in every year.

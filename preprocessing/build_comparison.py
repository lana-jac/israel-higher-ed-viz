import pandas as pd
from paths import S, C
SECTORS = ['University', 'Academic College']

# ── 1. FIELD SPECIALISATION ────────────────────────────────────
# Table 12: first-year students by field and sector.
# Normalised WITHIN each sector, so each sector-year sums to 100.
# This answers "of all the people starting at a university, what share picked
# engineering?" — which is comparable across sectors of very different size.
#
# Medicine is excluded from BOTH the display and the denominator: it has no
# comparable Academic College row in Table 12 at all, so a university-only
# figure can't be compared to anything. Agriculture, unlike medicine, DOES
# exist on both sides of Table 12 (verified against the raw table: 288
# university / 21 college first-year students in 2024/25) — there's no reason
# to drop a field that both sectors actually report, so it stays in.
#
# For 1996/97-1999/2000, the table's own footnote says the university total
# includes some students of unknown field, which do not appear as any field
# row. We normalise against the sum of the classified field rows (not the
# table's own printed total), which is the only total we can attribute to a
# specific institution type consistently across all years. That means the
# visible shares for those four years describe "share of classified first-year
# students", not "share of all first-year students" — a small population is
# outside both the numerator and the denominator for those years only.
f = pd.read_csv(C + 'freshmen_fields_clean.csv')
f = f[(f.is_total == False) & (f.institution_type.isin(SECTORS))]
f['comparable_field'] = f.field_key != 'medicine'
tot = f[f.comparable_field].groupby(['start_year', 'institution_type']).freshmen.transform('sum')
f['sector_share'] = pd.NA
f.loc[f.comparable_field, 'sector_share'] = f.loc[f.comparable_field, 'freshmen'] / tot * 100
f[['start_year', 'institution_type', 'field_key', 'field_en', 'freshmen', 'sector_share', 'comparable_field']] \
 .sort_values(['start_year', 'institution_type', 'field_key']) \
 .to_csv(C + 'field_specialization.csv', index=False)
chk = f[f.comparable_field].groupby(['start_year', 'institution_type']).sector_share.sum().round(1)
print('field_specialization: sector-year sums (medicine excluded, agriculture included) ->', sorted(chk.unique()))

# ── 2. ARAB DEGREE LADDER ──────────────────────────────────────
# Bachelor and Master come from Tables 16-17 as percentages already.
# Doctorate exists only as a 2024/25 snapshot: Table 15 gives Arab counts but no
# denominator, so the total comes from Table 1. Academic colleges award NO
# doctorates at all (0 students enrolled), which is a structural absence, not a
# gap in the data — it is flagged so the chart can say so rather than show 0%.
a = pd.read_csv(C + 'arab_representation_clean.csv')
a = a[(a.comparable_across_series == True) &
      (a.inst_key.isin(['University', 'Academic college']))]
lad = a[a.series.isin(['Bachelor', 'Master'])][
    ['start_year', 'series', 'inst_key', 'total_students', 'arab_students', 'arab_pct',
     'arab_students_is_derived']].copy()
lad = lad.rename(columns={'series': 'degree'})
lad['institution_type'] = lad.inst_key.replace({'Academic college': 'Academic College'})
lad['is_snapshot'] = False
lad['not_offered'] = False

snap = pd.read_csv(S + 'arab_snapshot.csv')
enrol = pd.read_csv(S + 'system_enrollment.csv')
doc_tot = enrol[(enrol.degree == 'Doctorate') & (enrol.start_year == 2024)] \
    .set_index('institution_type').students
doc_arab = snap[(snap.degree == 'Doctorate') & (snap.cohort == 'All Students')] \
    .set_index('institution_type').arab_students

rows = [dict(start_year=2024, degree='Doctorate', institution_type='University',
             total_students=float(doc_tot['University']),
             arab_students=float(doc_arab['University']),
             arab_pct=float(doc_arab['University']) / float(doc_tot['University']) * 100,
             is_snapshot=True, not_offered=False, arab_students_is_derived=False),
        dict(start_year=2024, degree='Doctorate', institution_type='Academic College',
             total_students=0.0, arab_students=None, arab_pct=None,
             is_snapshot=True, not_offered=True, arab_students_is_derived=False)]

out = pd.concat([lad.drop(columns=['inst_key']), pd.DataFrame(rows)], ignore_index=True)
out.sort_values(['degree', 'institution_type', 'start_year']) \
   .to_csv(C + 'arab_degree_ladder.csv', index=False)

print('\ndegree ladder, 2024/25:')
print(out[out.start_year == 2024][
    ['degree', 'institution_type', 'arab_students', 'total_students', 'arab_pct', 'not_offered']]
    .round(1).to_string(index=False))

# ── 3. DEGREE RECIPIENT SHARES ─────────────────────────────────
# Denominator is universities + academic colleges ONLY, for every year of the
# series. Colleges of education and the Open University are excluded throughout,
# never in one period and not another.
g = pd.read_csv(C + 'graduates_by_sector.csv')
g = g[g.institution_type.isin(SECTORS)]
t = g.groupby('start_year').graduates.transform('sum')
g['degree_share'] = g.graduates / t * 100
g[['start_year', 'institution_type', 'graduates', 'degree_share']] \
 .sort_values(['start_year', 'institution_type']) \
 .to_csv(C + 'degree_share.csv', index=False)
print('\ndegree_share sums ->', sorted(g.groupby('start_year').degree_share.sum().round(1).unique()))
cross = g.pivot(index='start_year', columns='institution_type', values='degree_share')
print('college share:', cross.loc[[1990, 2000, 2011, 2023], 'Academic College'].round(1).to_dict())

import pandas as pd, numpy as np
from paths import S, C

cw = pd.read_csv(C + 'field_crosswalk.csv')
sc = pd.read_csv(C + 'subject_crosswalk.csv')
log = []


def mp(vocab):
    m = cw[cw.vocabulary == vocab]
    return (dict(zip(m.field_he, m.field_key_l2)),
            dict(zip(m.field_he, m.field_key_l1)),
            dict(zip(m.field_he, m.field_en_clean)),
            dict(zip(m.field_he, m.field_key_spec)))


# ---------- 1. demand (universities + colleges) ----------
d = pd.read_csv(S + 'demand_fields.csv')
l2, l1, en, spec = mp('demand')
d['field_key'] = d.field_he.map(l2)
d['field_group'] = d.field_he.map(l1)
d['field_en'] = d.field_he.map(en)
d['spec_key'] = d.field_he.map(spec)
assert d.field_key.notna().all()

# field_key is now ONE key per field. Nothing is nested inside anything else, so
# the label on a row is the whole of what the row counts.
per_cell = d.groupby(['start_year', 'institution_type']).field_key.nunique()
assert (d.groupby(['start_year', 'institution_type', 'field_key']).size() == 1).all(), \
    'a field key must appear at most once per sector-year'

# suppressed / structurally-absent cells must be NaN, not 0
bad = (d.accepted_first <= 0) | (d.applicants.isna()) | (d.applicants <= 0)
log.append(f'demand: blanked {int(bad.sum())} rows where accepted_first<=0 or applicants missing/zero')
d.loc[bad, ['applicants', 'accepted_first', 'competition']] = np.nan
# `competition` is CBS's own published ratio — "candidates per accepted-and-
# enrolled student" — and its denominator is NOT the same population as
# `accepted_first` ("accepted to first preference"): a student can be accepted
# to their first-preference field and not enroll, or the reverse. The two only
# coincide when there's no such gap; verified against the raw table, 2023/24
# for universities is a real counter-example — the published Engineering ratio
# is 1.62, applicants/accepted_first computes 1.12, a 45% error. Trust the
# published column; never recompute it.

# normalised demand: share of that year's applicants within the same institution
# type, computed over the COMPARABLE field universe only (medicine and
# agriculture excluded — neither is taught at academic colleges, so they don't
# exist as rows on that side at all; but they DO exist on the university side,
# and leaving them in that side's denominator only would understate every
# other university field's share relative to its college counterpart — an
# asymmetric normalisation masquerading as a fair one). Excluded fields are
# dropped from the denominator here, before any share is computed, not hidden
# from the chart afterward with the denominator left untouched.
MED_AG = {'medicine', 'agriculture'}
d['comparable_field'] = ~d.field_key.isin(MED_AG)
comparable_tot = d[d.comparable_field].groupby(['start_year', 'institution_type']).applicants.transform('sum')
d['applicants_share'] = np.nan
d.loc[d.comparable_field, 'applicants_share'] = d.loc[d.comparable_field, 'applicants'] / comparable_tot * 100
log.append(f'demand: normalised applicants_share over the comparable field set only '
           f'({int((~d.comparable_field).sum())} medicine/agriculture rows excluded from every denominator)')

# ── Coverage gap: languages & regional studies ────────────────────────
# Academic colleges report no applicants at all for this field from 2008/09 to
# 2011/12 — the cells are blank, which is a reporting gap and not a real zero.
# The field is therefore withheld from the sector comparison until 2012/13, on
# BOTH sides: showing the university figure against nothing would read as a
# collapse in college demand that never happened. The rows stay in the file, and
# stay in the denominator, so the other fields' shares are unaffected.
LANG_FROM = 2012
d['excluded_from_comparison'] = (d.field_key == 'languages') & (d.start_year < LANG_FROM)
d['exclusion_reason'] = np.where(
    d.excluded_from_comparison,
    f'colleges report no applicants before {LANG_FROM}/{str(LANG_FROM + 1)[2:]}', '')
log.append(f'demand: withheld {int(d.excluded_from_comparison.sum())} languages rows '
           f'before {LANG_FROM} from the sector comparison (both sectors)')

d = d.sort_values(['institution_type', 'field_he', 'start_year'])
first = d.groupby(['institution_type', 'field_he']).applicants.transform('first')
d['applicants_index'] = d.applicants / first * 100
d.to_csv(C + 'demand_fields_clean.csv', index=False, encoding='utf-8-sig')

comparable = d[~d.excluded_from_comparison]
n_fields = comparable[comparable.competition.notna()] \
    .groupby(['start_year', 'institution_type']).field_key.nunique()
log.append(f'demand: comparable fields per sector-year range '
           f'{int(n_fields.min())}-{int(n_fields.max())}')

# ---------- 2. subjects (universities only) ----------
s = pd.read_csv(S + 'demand_subjects.csv').drop(columns=['broad_field_he', 'broad_field_en'])
s = s.merge(sc, on='subject_en', how='left')
assert s.field_key_l2.notna().all()
s = s.rename(columns={'field_key_l2': 'field_key'})
s['institution_type'] = 'University'
s['competition'] = s.applicants / s.accepted_first.replace(0, np.nan)
s.to_csv(C + 'demand_subjects_clean.csv', index=False, encoding='utf-8-sig')

# ---------- 3. freshmen ----------
f = pd.read_csv(S + 'freshmen_fields.csv')
l2, l1, en, spec = mp('freshmen')
f['field_key'] = f.field_he.map(l2)
f['field_group'] = f.field_he.map(l1)
f['field_en'] = f.field_he.map(en)
assert f.field_key.notna().all()
f['is_total'] = f.institution_type.eq('All Institutions')
log.append(f'freshmen: flagged {int(f.is_total.sum())} All-Institutions rows with is_total=true')
f.to_csv(C + 'freshmen_fields_clean.csv', index=False, encoding='utf-8-sig')

# ---------- 4. women ----------
w = pd.read_csv(S + 'women_fields.csv')
l2, l1, en, spec = mp('women')
w['field_key'] = w.field_he.map(l2)
w['field_group'] = w.field_he.map(l1)
w['field_en'] = w.field_he.map(en)
assert w.field_key.notna().all()
z = (w.students.isna()) | (w.students <= 0)
log.append(f'women: blanked {int(z.sum())} rows with zero/NaN students (were showing as 0% women)')
w.loc[z, ['students', 'women', 'women_pct']] = np.nan
w['is_total_inst'] = w.institution_type.eq('All Institutions')
w['is_total_degree'] = w.degree.eq('All')
w.to_csv(C + 'women_fields_clean.csv', index=False, encoding='utf-8-sig')

# ---------- 5. arab ----------
a = pd.read_csv(S + 'arab_representation.csv')
harm = {'University': 'University', 'University Direct': 'University (direct)',
        'Academic Track under University Auspices': 'University-affiliated track',
        'Academic College': 'Academic college', 'Academic College - Total': 'Academic college',
        'Academic College - PBC Funded': 'Academic college (PBC-funded)',
        'Private College': 'Private college', 'College of Education': 'College of education',
        'All Institutions': 'All institutions'}
a['inst_key'] = a.institution_type.map(harm)
# comparable across all three series only for these:
comparable_inst = {'University', 'Academic college', 'College of education', 'All institutions'}
a['comparable_across_series'] = a.inst_key.isin(comparable_inst)
a['series'] = a.degree.where(a.cohort == 'All Students', 'Freshman')

# ── Reconstructing the Arab head-count ────────────────────────────────
# Table 16 (bachelor, all students) publishes a head-count only for 2023/24 and
# 2024/25. Every earlier year gives the percentage and the sector total but not
# the count, so the tooltip had a blank where a number belonged for 24 of the 26
# years. The count is recoverable exactly: on the two years where CBS publishes
# both, pct x total reproduces the printed figure to the unit, which confirms the
# percentage is Arab students over that same sector total and not a differently
# based rate. It is reconstructed, not measured, so every derived cell is
# flagged and the chart says so.
derivable = a.arab_students.isna() & a.arab_pct.notna() & a.total_students.notna()
a['arab_students_is_derived'] = derivable
a.loc[derivable, 'arab_students'] = (a.arab_pct / 100 * a.total_students).round()

check = a[a.arab_pct.notna() & a.total_students.notna() & ~a.arab_students_is_derived].copy()
check['recomputed'] = (check.arab_pct / 100 * check.total_students).round()
max_err = (check.recomputed - check.arab_students).abs().max()
log.append(f'arab: derived {int(derivable.sum())} head-counts from pct x total; '
           f'largest disagreement on the {len(check)} published counts = {max_err:g}')
assert max_err <= 1, 'published counts do not reproduce from pct x total — do not derive'

a.to_csv(C + 'arab_representation_clean.csv', index=False, encoding='utf-8-sig')
log.append('arab: added inst_key harmonising 9 raw labels to 7; '
           'comparable_across_series flags the 4 usable in small multiples')

# ---------- 6. long master table for D3 ----------
parts = []
parts.append(d.assign(metric='applicants', value=d.applicants)[['start_year', 'institution_type', 'field_key', 'metric', 'value']])
parts.append(d.assign(metric='accepted_first', value=d.accepted_first)[['start_year', 'institution_type', 'field_key', 'metric', 'value']])
parts.append(d.assign(metric='competition', value=d.competition)[['start_year', 'institution_type', 'field_key', 'metric', 'value']])
parts.append(f[~f.is_total].assign(metric='freshmen', value=f.freshmen)[['start_year', 'institution_type', 'field_key', 'metric', 'value']])
wb_ = w[(w.degree == 'Bachelor')]
parts.append(wb_.assign(metric='women_pct_bachelor', value=wb_.women_pct)[['start_year', 'institution_type', 'field_key', 'metric', 'value']])
parts.append(wb_.assign(metric='students_bachelor', value=wb_.students)[['start_year', 'institution_type', 'field_key', 'metric', 'value']])
long = pd.concat(parts, ignore_index=True).dropna(subset=['value'])
long.to_csv(C + 'master_long.csv', index=False, encoding='utf-8-sig')

print('\n'.join('- ' + x for x in log))
print('\nmaster_long:', long.shape, '| metrics:', long.metric.unique().tolist())

# demand joins to the women table through spec_key, because the women table
# really does publish humanities as one bucket.
j = (d[(d.start_year == 2024) & (d.institution_type == 'University')]
     .merge(w[(w.degree == 'Bachelor') & (w.institution_type == 'University')],
            left_on='spec_key', right_on='field_key', how='inner', suffixes=('_d', '_w')))
print('demand x women join for 2024 universities: rows =', len(j))
print('\ndemand fields:', d[['field_key', 'field_en']].drop_duplicates().shape[0])
print(d[['field_key', 'field_en', 'spec_key']].drop_duplicates().to_string(index=False))

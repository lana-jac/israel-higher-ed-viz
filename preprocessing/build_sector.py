import pandas as pd, re
from openpyxl import load_workbook
from paths import S
from paths import C as O

def sheet(t):
    wb = load_workbook(f'{S}לוח-{t}-תשפה.xlsx', read_only=True, data_only=True)
    return [list(r) for r in wb.active.iter_rows(values_only=True)]

def num(v):
    if v is None: return None
    s = str(v).replace(',', '').strip()
    if s in ('', '-', '..', '...'): return None
    try: return float(s)
    except: return None

def yr(v):
    """'2016/17' or '99/2000' -> 2016 / 1999"""
    if not isinstance(v, str): return None
    s = v.strip()
    m = re.match(r'^(\d{4})/', s)
    if m: return int(m.group(1))
    if s.startswith('99/'): return 1999
    return None

# ── Table 11: freshmen by institution type ────────────────────
rows = []
for r in sheet(11):
    y = yr(r[5] if len(r) > 5 else None)
    if y is None: continue
    rows.append(dict(start_year=y, total=num(r[1]), University=num(r[2]),
                     **{'Academic College': num(r[3]), 'College of Education': num(r[4])}))
fr = pd.DataFrame(rows).dropna(subset=['University'])
fr = fr.melt(id_vars=['start_year', 'total'], var_name='institution_type', value_name='entrants')
fr = fr.dropna(subset=['entrants'])
fr['entrants_share'] = fr.entrants / fr.total * 100
fr[['start_year', 'institution_type', 'entrants', 'entrants_share']] \
  .sort_values(['start_year', 'institution_type']) \
  .to_csv(O + 'entrants_by_sector.csv', index=False)

# ── Table 19: bachelor recipients by institution type ─────────
# The Open University is in Table 19 but NOT in Table 11, so it is kept in a
# separate column and excluded from every entrants-vs-graduates comparison.
rows = []
for r in sheet(19):
    y = yr(r[8] if len(r) > 8 else None)
    if y is None: continue
    rows.append(dict(start_year=y, ba_total=num(r[2]), University=num(r[3]),
                     open_university=num(r[4]),
                     **{'College of Education': num(r[5]), 'Academic College': num(r[6])}))
g = pd.DataFrame(rows).dropna(subset=['University'])
long = g.melt(id_vars=['start_year', 'ba_total', 'open_university'],
              var_name='institution_type', value_name='graduates').dropna(subset=['graduates'])
long['excludes_open_university'] = True
long[['start_year', 'institution_type', 'graduates', 'excludes_open_university']] \
  .sort_values(['start_year', 'institution_type']) \
  .to_csv(O + 'graduates_by_sector.csv', index=False)

# ── Joined: graduates(Y+3) against entrants(Y) ────────────────
# NOT a completion rate. Cohorts are not tracked, the lag differs by sector, and
# colleges of education award degrees to people who never appear as first-years —
# which is why their value exceeds 100%. Read it as an indicator only.
LAG = 3
j = fr.merge(long.assign(entry_year=lambda d: d.start_year - LAG),
             left_on=['start_year', 'institution_type'],
             right_on=['entry_year', 'institution_type'], suffixes=('', '_g'))
j['grad_year'] = j.start_year + LAG
j['graduates_per_100_entrants'] = j.graduates / j.entrants * 100
j['is_reliable'] = j.institution_type != 'College of Education'
j[['start_year', 'grad_year', 'institution_type', 'entrants', 'graduates',
   'graduates_per_100_entrants', 'is_reliable']] \
  .sort_values(['start_year', 'institution_type']) \
  .to_csv(O + 'throughput_by_sector.csv', index=False)

for f in ['entrants_by_sector', 'graduates_by_sector', 'throughput_by_sector']:
    d = pd.read_csv(O + f + '.csv')
    print(f, d.shape, '| years', int(d.start_year.min()), '-', int(d.start_year.max()))
print()
print(pd.read_csv(O + 'throughput_by_sector.csv').tail(9).round(1).to_string(index=False))

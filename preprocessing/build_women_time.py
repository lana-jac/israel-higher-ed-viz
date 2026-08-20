import pandas as pd, re
from openpyxl import load_workbook
from paths import S
from paths import C as O

wb = load_workbook(S + 'לוח-20-תשפה.xlsx', read_only=True, data_only=True)
rows = [list(r) for r in wb.active.iter_rows(values_only=True)]

# Row 5 carries the academic years; each degree block has a total row followed by
# a "of which: women" row.
years = []
for j, v in enumerate(rows[5]):
    if isinstance(v, str) and '/' in v:
        s = v.strip()
        m = re.match(r'^(\d{4})/', s)
        years.append((j, int(m.group(1)) if m else 1999))

blocks = {'Bachelor': (20, 21), 'Master': (33, 34), 'Doctorate': (46, 47)}

def num(v):
    if v is None: return None
    t = str(v).replace(',', '').strip()
    if t in ('', '-', '..', '...'): return None
    try: return float(t)
    except: return None

recs = []
for degree, (tot_i, wom_i) in blocks.items():
    for j, yr in years:
        t, w = num(rows[tot_i][j]), num(rows[wom_i][j])
        if t and w is not None:
            recs.append(dict(start_year=yr, degree=degree, recipients=t,
                             women=w, women_pct=w / t * 100))

df = pd.DataFrame(recs).sort_values(['degree', 'start_year'])
# Table 20 covers UNIVERSITIES ONLY. There is no equivalent sex breakdown for
# colleges in any year, so this series is context, never a sector comparison.
df['institution_type'] = 'University'
df.to_csv(O + 'women_recipients_time.csv', index=False)

print(df.groupby('degree').start_year.agg(['min', 'max', 'count']).to_string())
print()
b = df[df.degree == 'Bachelor'].set_index('start_year')
picks = [y for y in (1974, 1990, 2000, 2010, 2023) if y in b.index]
print(b.loc[picks, ['recipients', 'women', 'women_pct']].round(1).to_string())

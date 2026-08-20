import pandas as pd
from paths import S
from paths import C as O

s = pd.read_csv(S + 'system_enrollment.csv')

# Table 1 covers Bachelor, Master, Doctorate and Diploma. The project only
# compares Bachelor and Master between universities and academic colleges.
s = s[s.degree.isin(['Bachelor', 'Master'])].copy()

# ── University: two DIFFERENT populations, kept as two DIFFERENT rows ──
# "Academic Track under University Auspices" was a transitional arrangement
# (0 students from the mid-2010s on). Earlier preprocessing folded it into
# University everywhere, which is wrong in one specific place: Table 11 (first-
# year students) has no separate row for it at all, so Table 11's own
# "University" figure already, silently, includes those students. Table 1
# does break it out — so merging it away here throws away information Table 11
# never had a choice about.
#
# `university_core`            = University only. This is what "University"
#                                 should mean everywhere the project displays
#                                 Table 1 on its own — the new enrollment chart.
# `university_table11_aligned` = University + Academic Track under University
#                                 Auspices. Use ONLY when Table 1 is joined to
#                                 Table 11 (the first-year-share chart), so the
#                                 numerator (Table 11, tracks included whether
#                                 asked for or not) and the denominator (Table 1)
#                                 describe the same population.
uni = s[s.institution_type.isin(['University', 'Academic Track under University Auspices'])]
core = (s[s.institution_type == 'University']
        .groupby(['start_year', 'degree'], as_index=False).students.sum())
core['institution_type'] = 'university_core'
aligned = (uni.groupby(['start_year', 'degree'], as_index=False).students.sum())
aligned['institution_type'] = 'university_table11_aligned'

college = (s[s.institution_type == 'Academic College']
           .groupby(['start_year', 'degree'], as_index=False).students.sum())
college['institution_type'] = 'Academic College'

# Kept, not dropped: College of Education and the Open University are real
# rows a reader might look for. They are flagged so nothing downstream sums
# them into a comparison by accident, not hidden from the source data.
other = (s[s.institution_type.isin(['College of Education', 'Open University'])]
         .groupby(['start_year', 'degree', 'institution_type'], as_index=False).students.sum())

g = pd.concat([core, aligned, college, other], ignore_index=True)
g['is_core_comparison'] = g.institution_type.isin(['university_core', 'Academic College'])

# Master's comparison is only valid from 1998/99 — Academic Colleges have no
# Master's enrollment in Table 1 before that year (verified: their first
# non-zero Master's row is 1998/99; University Master's data goes back to
# 1984/85, same as everything else in the table, but there is nothing on the
# college side to compare it against before 1998/99).
MASTER_FROM = 1998
g['comparison_available'] = ~((g.degree == 'Master') & (g.start_year < MASTER_FROM))

g.sort_values(['degree', 'start_year', 'institution_type']).to_csv(
    O + 'enrollment_by_sector.csv', index=False)

print(g.shape, '| years', g.start_year.min(), '-', g.start_year.max())
for deg in ['Bachelor', 'Master']:
    p = g[(g.degree == deg) & g.is_core_comparison].pivot(
        index='start_year', columns='institution_type', values='students')
    yrs = [y for y in [1984, 1996, 1998, 2005, 2015, 2024] if y in p.index]
    print(f'\n{deg} (university_core vs Academic College):')
    print(p.loc[yrs].to_string())

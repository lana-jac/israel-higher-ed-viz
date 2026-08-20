import pandas as pd
from paths import C

# CBS hierarchy confirmed from Table 10 (which shows the sub-totals explicitly):
#   humanities_total = general humanities + languages + education + arts + special programmes
#   social_total     = social sciences + business & management + law
#   health_total     = medicine + para-medical
#   natsci_total     = math/stat/CS + physical + biological
# L1 = the 7 groups used in Table 9 (field_trends)
# L2 = the field key each row is drawn and joined on
# spec_key = the coarser vocabulary of Tables 12 & 14 (freshmen, women)
#
# ── REVISION: the demand vocabulary is no longer collapsed ──────────────
# Tables 21-22 report 14 fields. Three of them — general humanities, languages
# & regional studies, and arts — used to share one key, "humanities". That made
# the field list ambiguous: the label read "General humanities" but the row was
# an aggregate of three, and selecting it opened the languages series. Every
# demand field now carries its OWN key, so no field contains another. That gives
# 12 comparable fields (14 minus medicine and agriculture, which colleges do not
# teach).
#
# The freshmen and women tables genuinely publish humanities as one bucket, so
# they keep the coarse key. `field_key_spec` records which coarse bucket a demand
# field belongs to, which is how the two vocabularies are still joined without
# pretending they are the same list.

rows = [
    # vocabulary, field_he_as_written, field_key (L2), spec_key, L1 group, english
    ('demand', 'מדעי הרוח הכלליים',                'humanities_general', 'humanities',  'humanities',   'General humanities'),
    ('demand', 'שפות, ספרויות ולימודים רגיונליים', 'languages',          'humanities',  'humanities',   'Languages & regional studies'),
    ('demand', 'אמנות, אומנויות ואמנות שימושית',   'arts',               'humanities',  'humanities',   'Arts'),
    ('demand', 'חינוך והכשרה להוראה',              'education',          'education',   'humanities',   'Education & teacher training'),
    ('demand', 'מדעי החברה',                       'social',             'social',      'social',       'Social sciences'),
    ('demand', 'עסקים ומדעי הניהול',               'business',           'business',    'social',       'Business & management'),
    ('demand', 'משפטים',                           'law',                'law',         'law',          'Law'),
    ('demand', 'רפואה',                            'medicine',           'medicine',    'health',       'Medicine'),
    ('demand', 'מקצועות עזר רפואיים',              'paramedical',        'paramedical', 'health',       'Para-medical'),
    ('demand', 'מתמטיקה, סטטיסטיקה ומדעי המחשב',   'math_cs',            'math_cs',     'natsci',       'Math, statistics & CS'),
    ('demand', 'המדעים הפיזיקליים',                'physical',           'physical',    'natsci',       'Physical sciences'),
    ('demand', 'המדעים הביולוגיים',                'biological',         'biological',  'natsci',       'Biological sciences'),
    ('demand', 'חקלאות',                           'agriculture',        'agriculture', 'agriculture',  'Agriculture'),
    ('demand', 'הנדסה ואדריכלות',                  'engineering',        'engineering', 'engineering',  'Engineering & architecture'),

    ('freshmen', 'מדעי הרוח',                      'humanities',   'humanities',   'humanities',   'Humanities'),
    ('freshmen', 'חינוך והכשרה להוראה',            'education',    'education',    'humanities',   'Education & teacher training'),
    ('freshmen', 'מדעי החברה',                     'social',       'social',       'social',       'Social sciences'),
    ('freshmen', 'עסקים ומדעי הניהול',             'business',     'business',     'social',       'Business & management'),
    ('freshmen', 'משפטים',                         'law',          'law',          'law',          'Law'),
    ('freshmen', 'רפואה',                          'medicine',     'medicine',     'health',       'Medicine'),
    ('freshmen', 'מקצועות עזר רפואיים',            'paramedical',  'paramedical',  'health',       'Para-medical'),
    ('freshmen', 'מתמטיקה סטטיסטיקה ומדעי המחשב',  'math_cs',      'math_cs',      'natsci',       'Math, statistics & CS'),
    ('freshmen', 'המדעים הפיסיקליים',              'physical',     'physical',     'natsci',       'Physical sciences'),
    ('freshmen', 'המדעים הביולוגיים',              'biological',   'biological',   'natsci',       'Biological sciences'),
    ('freshmen', 'חקלאות',                         'agriculture',  'agriculture',  'agriculture',  'Agriculture'),
    ('freshmen', 'הנדסה ואדריכלות',                'engineering',  'engineering',  'engineering',  'Engineering & architecture'),

    ('women', 'מדעי הרוח',                         'humanities',   'humanities',   'humanities',   'Humanities'),
    ('women', 'חינוך',                             'education',    'education',    'humanities',   'Education'),
    ('women', 'מדעי החברה',                        'social',       'social',       'social',       'Social sciences'),
    ('women', 'עסקים ומדעי הניהול',                'business',     'business',     'social',       'Business & management'),
    ('women', 'משפטים',                            'law',          'law',          'law',          'Law'),
    ('women', 'רפואה',                             'medicine',     'medicine',     'health',       'Medicine'),
    ('women', 'מקצועות עזר רפואיים',               'paramedical',  'paramedical',  'health',       'Para-medical'),
    ('women', 'מתמטיקה, סטטיסטיקה ומדעי המחשב',    'math_cs',      'math_cs',      'natsci',       'Math, statistics & CS'),
    ('women', 'המדעים הפיסיקליים',                 'physical',     'physical',     'natsci',       'Physical sciences'),
    ('women', 'המדעים הביולוגיים',                 'biological',   'biological',   'natsci',       'Biological sciences'),
    ('women', 'חקלאות',                            'agriculture',  'agriculture',  'agriculture',  'Agriculture'),
    ('women', 'הנדסה ואדריכלות',                   'engineering',  'engineering',  'engineering',  'Engineering & architecture'),

    # Table 9 is already at L1. NOTE: its social bucket EXCLUDES law.
    ('field_trends', 'מדעי הרוח',          'humanities_l1',  'humanities_l1',  'humanities',  'Humanities (incl. education & arts)'),
    ('field_trends', 'מדעי החברה ומנע"ס',  'social_l1',      'social_l1',      'social',      'Social sciences, business & management'),
    ('field_trends', 'משפטים',             'law_l1',         'law_l1',         'law',         'Law'),
    ('field_trends', 'רפואה וע.רפואה',     'health_l1',      'health_l1',      'health',      'Medicine & para-medical'),
    ('field_trends', 'מתמטיקה ומדעי הטבע', 'natsci_l1',      'natsci_l1',      'natsci',      'Mathematics & natural sciences'),
    ('field_trends', 'חקלאות',             'agriculture_l1', 'agriculture_l1', 'agriculture', 'Agriculture'),
    ('field_trends', 'הנדסה ואדריכלות',    'engineering_l1', 'engineering_l1', 'engineering', 'Engineering & architecture'),
]
cw = pd.DataFrame(rows, columns=['vocabulary', 'field_he', 'field_key_l2',
                                 'field_key_spec', 'field_key_l1', 'field_en_clean'])
cw.to_csv(C + 'field_crosswalk.csv', index=False, encoding='utf-8-sig')

# subject -> field, for Table 23. Now targets the split demand keys as well, so a
# subject never lands in a bucket that no longer exists.
subj = [
    ('History', 'humanities_general'), ('Hebrew lang. & lit.', 'languages'),
    ('Other lang.& lit.', 'languages'), ('Regional studies', 'languages'),
    ('Education', 'education'), ('History of art', 'arts'),
    ('Economics', 'social'), ('Sociology', 'social'), ('Political science', 'social'),
    ('Psychology', 'social'), ('Social work', 'social'), ('Geography', 'social'),
    ('Communication', 'social'),
    ('Business administration', 'business'), ('Accounting', 'business'),
    ('General & public admin.', 'business'),
    ('Law', 'law'),
    ('General medicine', 'medicine'), ('Pharmaceutics', 'paramedical'),
    ('Nursing', 'paramedical'), ('Occupational therapy', 'paramedical'),
    ('Physiotherapy', 'paramedical'),
    ('Mathematics', 'math_cs'), ('Statistics', 'math_cs'), ('Computer science', 'math_cs'),
    ('Chemistry', 'physical'), ('Physics', 'physical'), ('Biology', 'biological'),
    ('Civil engineering', 'engineering'), ('Mechanical engineering', 'engineering'),
    ('Electronic engineering', 'engineering'), ('Industrial & management eng.', 'engineering'),
    ('Architecture & town planning', 'engineering'), ('Biotechnological engineering', 'engineering'),
    ('General studies', 'other'),   # was wrongly filed under Engineering
]
pd.DataFrame(subj, columns=['subject_en', 'field_key_l2']).to_csv(
    C + 'subject_crosswalk.csv', index=False, encoding='utf-8-sig')

dem = cw[cw.vocabulary == 'demand']
assert dem.field_key_l2.is_unique, 'demand keys must be one-to-one with fields'
print('crosswalk rows:', len(cw), '| subjects:', len(subj))
print('demand keys:', len(dem), 'unique ->', dem.field_key_l2.nunique())
print(cw.groupby('vocabulary').size().to_dict())

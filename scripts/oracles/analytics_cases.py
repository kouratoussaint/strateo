"""Oracle indépendant (Python, datetime) : python3 -I scripts/oracles/analytics_cases.py tests/fixtures/analytics/cases.json"""
import json, math, sys
from datetime import datetime, timezone, timedelta, date

def ms(s):  # 'YYYY-MM-DDTHH:MM' UTC
    return int(datetime.strptime(s, '%Y-%m-%dT%H:%M').replace(tzinfo=timezone.utc).timestamp() * 1000)

E = date(1970, 1, 1)
def dayn(d): return (date.fromisoformat(d) - E).days

FORMATS = ['image', 'carousel', 'video', 'reel', 'story', 'text', 'link', 'other']
COMP = ['reactions', 'comments', 'shares', 'saves']

def oracle(posts, period, offset=0, complete=False, comps=COMP):
    s, e = date.fromisoformat(period['start']), date.fromisoformat(period['end'])
    days = (e - s).days + 1
    inside, outside, undated = [], 0, 0
    for p in posts:
        if p['publishedAtMs'] is None: undated += 1; continue
        local = datetime.fromtimestamp(p['publishedAtMs'] / 1000, timezone.utc) + timedelta(minutes=offset)
        if not (s <= local.date() <= e): outside += 1; continue
        m = p.get('metrics', {})
        vals = [m.get(c) for c in comps]
        inter = None if any(v is None for v in vals) else sum(vals)
        inside.append(dict(id=p['id'], ms=p['publishedAtMs'], local=local, fmt=p['format'], inter=inter, reach=m.get('reach')))
    inside.sort(key=lambda x: (x['ms'], x['id']))
    n = len(inside)
    wd = [0] * 7; hr = [0] * 24; fc = {f: 0 for f in FORMATS}
    for p in inside:
        wd[p['local'].weekday()] += 1; hr[p['local'].hour] += 1; fc[p['fmt']] += 1
    M = {}
    def nd(r): return {'reason': r}
    if not complete:
        for k in ['post_count', 'posting_frequency', 'active_weeks_ratio', 'longest_gap_days', 'days_since_last_post', 'interval_variation']:
            M[k] = nd('incomplete_post_list')
    else:
        M['post_count'] = n
        M['posting_frequency'] = n / days * 7
        blocks = math.ceil(days / 7)
        M['active_weeks_ratio'] = len({(p['local'].date() - s).days // 7 for p in inside}) / blocks * 100
        if n == 0:
            M['longest_gap_days'] = days; M['days_since_last_post'] = nd('no_posts')
        else:
            ds = [p['local'].date() for p in inside]
            gaps = [(ds[0] - s).days, (e - ds[-1]).days] + [(ds[i] - ds[i-1]).days - 1 for i in range(1, n)]
            M['longest_gap_days'] = max(gaps); M['days_since_last_post'] = (e - ds[-1]).days
        if n < 3: M['interval_variation'] = nd('insufficient_posts')
        else:
            iv = [(inside[i]['ms'] - inside[i-1]['ms']) / 86400000 for i in range(1, n)]
            mean = sum(iv) / len(iv)
            M['interval_variation'] = nd('zero_denominator') if mean == 0 else math.sqrt(sum((x - mean) ** 2 for x in iv) / len(iv)) / mean * 100
    M['format_diversity'] = nd('no_posts') if n == 0 else (1 - sum((fc[f] / n) ** 2 for f in FORMATS)) * 100
    missing = any(p['inter'] is None for p in inside)
    tot = sum(p['inter'] or 0 for p in inside)
    M['interactions_total'] = nd('incomplete_post_list') if not complete else nd('missing_component') if missing else tot
    M['mean_interactions_per_post'] = nd('no_posts') if n == 0 else nd('missing_component') if missing else tot / n
    if n == 0: M['mean_engagement_rate_reach_per_post'] = nd('no_posts')
    elif missing: M['mean_engagement_rate_reach_per_post'] = nd('missing_component')
    elif any(p['reach'] is None for p in inside): M['mean_engagement_rate_reach_per_post'] = nd('missing_value')
    elif any(p['reach'] == 0 for p in inside): M['mean_engagement_rate_reach_per_post'] = nd('zero_denominator')
    else: M['mean_engagement_rate_reach_per_post'] = sum(p['inter'] / p['reach'] * 100 for p in inside) / n
    byf = {}
    for f in FORMATS:
        g = [p for p in inside if p['fmt'] == f]
        if not g: continue
        byf[f] = nd('missing_component') if any(p['inter'] is None for p in g) else sum(p['inter'] for p in g) / len(g)
    return dict(postCount=n, outsidePeriodCount=outside, undatedCount=undated, weekdayCounts=wd, hourCounts=hr,
                formatCounts=fc, metrics=M, interactionsByFormat=byf)

def post(id, when, fmt, r=None, c=None, s=None, sv=None, reach=None, drop=()):
    m = dict(reactions=r, comments=c, shares=s, saves=sv, reach=reach)
    return dict(id=id, publishedAtMs=None if when is None else ms(when), format=fmt, metrics={k: v for k, v in m.items() if k not in drop})

NOV = {'start': '2026-11-01', 'end': '2026-11-30'}
base = [
    post('p1', '2026-11-02T08:00', 'image', 10, 2, 1, 0, 100),
    post('p2', '2026-11-05T19:30', 'video', 20, 5, 3, 2, 400),
    post('p3', '2026-11-12T12:00', 'image', 4, 0, 0, 1, 50),
    post('p4', '2026-11-26T07:15', 'carousel', 30, 10, 5, 5, 500),
    post('p5', '2026-10-31T23:00', 'image', 1, 1, 1, 1, 10),
    post('p6', None, 'text', 1, 1, 1, 1, 10),
]
missing = [dict(p) for p in base]; missing[2] = post('p3', '2026-11-12T12:00', 'image', 4, 0, None, 1, 50)
subset = [post(p['id'], None if p['publishedAtMs'] is None else datetime.fromtimestamp(p['publishedAtMs']/1000, timezone.utc).strftime('%Y-%m-%dT%H:%M'),
               p['format'], p['metrics']['reactions'], p['metrics']['comments'], None, None, p['metrics']['reach']) for p in base]
edge = [
    post('a', '2026-10-31T23:30', 'reel', 5, 5, 0, 0, 40),     # 1er nov. en UTC+1
    post('b', '2026-11-30T23:30', 'reel', 5, 5, 0, 0, 40),     # 1er déc. en UTC+1 → hors période
    post('c', '2026-11-15T22:59', 'story', 1, 0, 0, 0, 0),     # portée nulle
]
same = [post('z', '2026-11-10T10:00', 'text', 1, 0, 0, 0, 10), post('y', '2026-11-10T10:00', 'text', 2, 0, 0, 0, 10),
        post('x', '2026-11-10T10:00', 'link', 3, 0, 0, 0, None)]
leap = [post('l1', '2024-02-28T00:00', 'image', 1, 1, 1, 1, 10), post('l2', '2024-02-29T12:00', 'image', 1, 1, 1, 1, 10),
        post('l3', '2024-03-01T23:59', 'video', 2, 2, 2, 2, 20)]

cases = []
def add(id, desc, posts, opts):
    o = oracle(posts, opts['period'], opts.get('utcOffsetMinutes', 0), opts.get('postsComplete', False), opts.get('interactionComponents', COMP))
    cases.append(dict(id=id, description=desc, posts=posts, options=opts, expected=o))
add('complete', 'Liste complète de novembre (UTC)', base, {'period': NOV, 'postsComplete': True})
add('sample', 'Échantillon : volume et rythme N/D', base, {'period': NOV})
add('missing-component', 'Partages manquants sur une publication', missing, {'period': NOV, 'postsComplete': True})
add('components-subset', 'Composantes réactions + commentaires', subset, {'period': NOV, 'postsComplete': True, 'interactionComponents': ['reactions', 'comments']})
add('offset-utc+1', 'Décalage +60 min : bords de période', edge, {'period': NOV, 'postsComplete': True, 'utcOffsetMinutes': 60})
add('offset-utc-5', 'Décalage −300 min', edge, {'period': NOV, 'postsComplete': True, 'utcOffsetMinutes': -300})
add('empty-complete', 'Aucune publication (liste complète)', [], {'period': NOV, 'postsComplete': True})
add('same-instant', 'Trois publications au même instant, portée manquante', same, {'period': NOV, 'postsComplete': True})
add('leap-year', 'Année bissextile, période de 7 jours', leap, {'period': {'start': '2024-02-26', 'end': '2024-03-03'}, 'postsComplete': True})
add('one-day', 'Période d’un jour', leap, {'period': {'start': '2024-02-29', 'end': '2024-02-29'}, 'postsComplete': True})

errors = [
    dict(id='duplicate-id', posts=[base[0], base[0]], options={'period': NOV}),
    dict(id='negative-metric', posts=[post('n', '2026-11-02T08:00', 'image', -1, 0, 0, 0, 1)], options={'period': NOV}),
    dict(id='bad-date', posts=[], options={'period': {'start': '2026-02-30', 'end': '2026-03-01'}}),
    dict(id='end-before-start', posts=[], options={'period': {'start': '2026-11-02', 'end': '2026-11-01'}}),
    dict(id='offset-out-of-range', posts=[], options={'period': NOV, 'utcOffsetMinutes': 900}),
    dict(id='unknown-format', posts=[dict(id='u', publishedAtMs=0, format='gif')], options={'period': NOV}),
    dict(id='fractional-timestamp', posts=[dict(id='f', publishedAtMs=1.5, format='image')], options={'period': NOV}),
    dict(id='empty-components', posts=[], options={'period': NOV, 'interactionComponents': []}),
    dict(id='unknown-component', posts=[], options={'period': NOV, 'interactionComponents': ['likes']}),
    dict(id='empty-id', posts=[dict(id='', publishedAtMs=0, format='image')], options={'period': NOV}),
]

def acct(id, inp):
    def rate(a, b):
        if a is None or b is None: return {'reason': 'missing_value'}
        if b == 0: return {'reason': 'zero_denominator'}
        return a / b * 100
    def growth(a, b):
        if a is None or b is None: return {'reason': 'missing_value'}
        if a == 0: return {'reason': 'zero_denominator'}
        return (b - a) / a * 100
    return dict(id=id, input=inp, expected={
        'engagement_rate_reach': rate(inp.get('interactions'), inp.get('reach')),
        'engagement_rate_followers': rate(inp.get('interactions'), inp.get('followersEnd')),
        'audience_growth': growth(inp.get('followersStart'), inp.get('followersEnd'))})
account = [
    acct('nominal', {'period': NOV, 'followersStart': 1000, 'followersEnd': 1100, 'reach': 5000, 'interactions': 250}),
    acct('decline', {'period': NOV, 'followersStart': 1200, 'followersEnd': 1080, 'reach': 0, 'interactions': 40}),
    acct('zero-start', {'period': NOV, 'followersStart': 0, 'followersEnd': 35, 'interactions': 12}),
    acct('all-missing', {'period': NOV}),
]

def gr(id, cur, prev, tol=None):
    dc = (date.fromisoformat(cur['period']['end']) - date.fromisoformat(cur['period']['start'])).days + 1
    dp = (date.fromisoformat(prev['period']['end']) - date.fromisoformat(prev['period']['start'])).days + 1
    t = 0.1 if tol is None else tol
    if abs(dc - dp) / max(dc, dp) > t + 1e-9: exp = {'reason': 'non_comparable_period'}
    elif cur['value'] is None or prev['value'] is None: exp = {'reason': 'missing_value'}
    elif prev['value'] == 0: exp = {'reason': 'zero_denominator'}
    else: exp = (cur['value'] - prev['value']) / prev['value'] * 100
    d = dict(id=id, current=cur, previous=prev, expected=exp)
    if tol is not None: d['durationTolerance'] = tol
    return d
OCT = {'start': '2026-10-01', 'end': '2026-10-31'}
growth = [
    gr('nominal', {'period': NOV, 'value': 120}, {'period': OCT, 'value': 100}),
    gr('decline', {'period': NOV, 'value': 45}, {'period': OCT, 'value': 60}),
    gr('limit-ok', {'period': {'start': '2026-01-01', 'end': '2026-01-31'}, 'value': 10}, {'period': {'start': '2026-02-01', 'end': '2026-02-28'}, 'value': 8}),
    gr('too-different', {'period': {'start': '2026-01-01', 'end': '2026-01-31'}, 'value': 10}, {'period': {'start': '2026-02-01', 'end': '2026-02-27'}, 'value': 8}),
    gr('custom-tolerance', {'period': {'start': '2026-01-01', 'end': '2026-01-31'}, 'value': 10}, {'period': {'start': '2026-02-01', 'end': '2026-02-27'}, 'value': 8}, 0.2),
    gr('previous-zero', {'period': NOV, 'value': 5}, {'period': OCT, 'value': 0}),
    gr('current-missing', {'period': NOV, 'value': None}, {'period': OCT, 'value': 3}),
]

dates = [dict(date=d, day=dayn(d), weekday=date.fromisoformat(d).weekday()) for d in
         ['1970-01-01', '1970-01-05', '1999-12-31', '2000-02-29', '2000-03-01', '2024-02-29', '2026-12-01', '2100-03-01', '9999-12-31']]
timestamps = []
for when, off in [('2026-12-01T00:00', 0), ('2026-12-01T00:00', -1), ('2026-11-30T23:59', 1), ('2026-12-01T05:30', -330), ('1970-01-01T00:00', 0), ('1970-01-01T00:00', -720)]:
    t = ms(when)
    local = datetime.fromtimestamp(t / 1000, timezone.utc) + timedelta(minutes=off)
    timestamps.append(dict(ms=t, utcOffsetMinutes=off, day=(local.date() - E).days, hour=local.hour))

out = dict(description='Cas de référence du moteur de statistiques, valeurs attendues calculées par un oracle Python indépendant (datetime).',
           posts=cases, errors=errors, account=account, growth=growth, dates=dates, timestamps=timestamps)
json.dump(out, open(sys.argv[1], 'w'), ensure_ascii=False, indent=1)
open(sys.argv[1], 'a').write('\n')
print(len(cases), 'cas posts,', len(errors), 'erreurs,', len(account), 'comptes,', len(growth), 'croissances')

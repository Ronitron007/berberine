import json, sys, collections, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
d = json.load(open('all.json'))
def owned(f):
    b = os.path.basename(f)
    if f.startswith('berberine/'): return 'berberine'
    if f.startswith('tools/'): return 'tools'
    if f.startswith('apps/desktop/src/') and '/' not in f[len('apps/desktop/src/'):] and (b.startswith('berberine-') or b == 'preload-widget-bar.ts') and b.endswith('.ts'): return 'desktop-src'
    if f.startswith('apps/desktop/tests/') and '/' not in f[len('apps/desktop/tests/'):] and b.startswith('berberine-') and b.endswith('.ts'): return 'desktop-tests'
    return None
rows = [dict(r, area=owned(r['file'])) for r in d['rows'] if owned(r['file'])]
json.dump(rows, open('owned.json', 'w'))
uses = collections.Counter(r['use'] for r in rows)
print(len(rows)); print(uses.most_common(40))
byfile = collections.Counter(r['file'] for r in rows)
print(len(byfile), 'files'); 
for f, n in byfile.most_common(25): print(n, f)

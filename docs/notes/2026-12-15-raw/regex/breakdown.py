import json, sys, collections, os
d = json.load(open(sys.argv[1]))
rows = d['rows']
def owned(f):
    b = os.path.basename(f)
    if f.startswith('berberine/'): return 'berberine/'
    if f.startswith('tools/'): return 'tools/'
    if f.startswith('apps/desktop/src/') and '/' not in f[len('apps/desktop/src/'):] and (b.startswith('berberine-') or b == 'preload-widget-bar.ts') and b.endswith('.ts'): return 'apps/desktop/src/berberine-*'
    if f.startswith('apps/desktop/tests/') and '/' not in f[len('apps/desktop/tests/'):] and b.startswith('berberine-') and b.endswith('.ts'): return 'apps/desktop/tests/berberine-*'
    return None
def is_test(f):
    b = os.path.basename(f)
    return '.test.' in b or '.spec.' in b or '/tests/' in f or '/test/' in f or '/__tests__/' in f or '/fixtures/' in f
top = collections.Counter(); own = collections.Counter(); owntest = collections.Counter(); kinds = collections.Counter(); files_top = collections.defaultdict(set)
for r in rows:
    f = r['file']; o = owned(f)
    t = f.split('/')[0] if '/' in f else '(root)'
    if o:
        own[o] += 1
        if is_test(f): owntest[o] += 1
    else:
        top[t] += 1; files_top[t].add(f)
    kinds[r['kind']] += 1
print('TOTAL', len(rows), 'files parsed', d['files'])
print('KINDS', dict(kinds))
print('OWNED (gate scope):', sum(own.values()))
for k, v in own.most_common(): print('  ', k, v, 'of which in test files:', owntest[k])
print('REST:', sum(top.values()))
for k, v in top.most_common(): print('  ', k, v, 'in', len(files_top[k]), 'files')

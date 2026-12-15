import json, os
ROOT = '/home/claude/berberine'
rows = json.load(open('owned.json'))
rows.sort(key=lambda r: (r['file'], r['line'], r['col']))
for i, r in enumerate(rows): r['id'] = i + 1
json.dump(rows, open('owned-ids.json', 'w'))
n = len(rows); k = 3; size = (n + k - 1) // k
cache = {}
for c in range(k):
    part = rows[c*size:(c+1)*size]
    with open(f'chunk{c+1}.txt', 'w') as out:
        for r in part:
            if r['file'] not in cache: cache[r['file']] = open(os.path.join(ROOT, r['file']), encoding='utf8', errors='replace').read().split('\n')
            L = cache[r['file']]; a = max(0, r['line'] - 4); b = min(len(L), r['line'] + 2)
            out.write(f"### id {r['id']} | {r['file']}:{r['line']}:{r['col']} | {r['kind']} | use: {r['use']}\nregex: {r['text']}\ncontext:\n")
            for j in range(a, b): out.write(f"{'>>' if j + 1 == r['line'] else '  '} {j+1}: {L[j][:260]}\n")
            out.write('\n')
    print(f'chunk{c+1}.txt', len(part), 'ids', part[0]['id'], '-', part[-1]['id'], os.path.getsize(f'chunk{c+1}.txt'))

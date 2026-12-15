# Count uses of Python's `re` module with Python's own syntax tree (no text matching).
import ast, os, sys, collections
root = sys.argv[1]; hits = []
for d, dirs, files in os.walk(root):
    dirs[:] = [x for x in dirs if x not in ('.git', 'node_modules')]
    for f in files:
        if not f.endswith('.py'): continue
        p = os.path.join(d, f)
        try: tree = ast.parse(open(p, encoding='utf8', errors='replace').read())
        except SyntaxError: continue
        names = set()
        for n in ast.walk(tree):
            if isinstance(n, ast.Import):
                for a in n.names:
                    if a.name in ('re', 'regex'): names.add(a.asname or a.name)
        for n in ast.walk(tree):
            if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and isinstance(n.func.value, ast.Name) and n.func.value.id in names:
                hits.append((os.path.relpath(p, root), n.lineno, n.func.attr))
c = collections.Counter(h[0].split('/')[0] for h in hits)
print('python re calls:', len(hits), dict(c))

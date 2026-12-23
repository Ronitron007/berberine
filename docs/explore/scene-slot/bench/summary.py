"""Print the median and the range of each measure of a results file."""
import json, sys
from statistics import median
d = json.load(open(sys.argv[1]))
def line(v):
    return f"{median(v):.0f} ({min(v):.0f}-{max(v):.0f}) n={len(v)}" if v else '-'
groups = {}
bad = 0
for r in d['results']:
    if r.get('warmup'): continue
    groups.setdefault((r['object'], r['mode'], r['animate'], r['side']), []).append(r)
    if r['failures'] or (r['errors'] and not (r['mode'] == 'stopped' and r['side'] == 'visualizer')): bad += 1
for key, rows in groups.items():
    print(key)
    for name in ('text', 'first', 'whole', 'build', 'work', 'full'):
        print('   ', name, line([r[name] for r in rows]))
    idle = [r['idle'] for r in rows if 'idle' in r]
    if idle: print('    idle frames in 2 s', line([i['frames'] for i in idle]), '| idle work ms', line([i['work'] for i in idle]))
    drag = [median(r['drag']) for r in rows if r.get('drag')]
    if drag: print(f"    drag frame ms {median(drag):.1f} ({min(drag):.1f}-{max(drag):.1f}) n={len(drag)} frames {[len(r['drag']) for r in rows if r.get('drag')]}")
print('runs with unexpected errors:', bad, '| load', line([r['load'] for r in d['results']]))
print({k: v for k, v in d['facts'].items() if k != 'texts'}); print(d['facts']['texts'])
print('error of a stopped visualizer:', {e for r in d['results'] if r['mode'] == 'stopped' and r['side'] == 'visualizer' for e in r['errors']})

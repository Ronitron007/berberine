import json,sys,glob,os
seen={};rej=[]
def key(u): return u.rstrip('/').split('?')[0].replace('arxiv.org/html/','arxiv.org/abs/').replace('v1','') if 'arxiv' in u else u.rstrip('/').split('?')[0]
for f in sorted(glob.glob(sys.argv[1]+'/*.jsonl')):
    for ln in open(f,encoding='utf-8',errors='replace'):
        ln=ln.strip()
        if not ln: continue
        o=json.loads(ln); o['_file']=os.path.basename(f)[:-6]
        if o.get('status')!='accepted': rej.append(o); continue
        k=key(o['url'])
        if k in seen:
            seen[k]['habits']+= [h for h in o.get('habits',[])]
            seen[k]['_file']+='+'+o['_file']
        else: seen[k]=o
acc=sorted(seen.values(),key=lambda o:o.get('date',''))
for i,o in enumerate(acc,1): o['id']=i
json.dump(acc,open(sys.argv[2],'w'),ensure_ascii=False,indent=0)
json.dump(rej,open(sys.argv[3],'w'),ensure_ascii=False,indent=0)
print(len(acc),len(rej))
bad=[o for o in acc if not o.get('date','').startswith('2026-') or not o.get('author')]
print('bad',[(o['id'],o.get('date'),o.get('author')) for o in bad])

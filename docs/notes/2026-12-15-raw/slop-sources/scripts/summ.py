import json,sys,glob,collections,os
acc=[];rej=[];bad=0
for f in sorted(glob.glob(sys.argv[1]+'/*.jsonl')):
    for ln in open(f,encoding='utf-8',errors='replace'):
        ln=ln.strip()
        if not ln: continue
        try: o=json.loads(ln)
        except Exception: bad+=1; continue
        o['_file']=os.path.basename(f)
        (acc if o.get('status')=='accepted' else rej).append(o)
print('accepted',len(acc),'rejected',len(rej),'unparseable',bad)
print(collections.Counter(o['_file'] for o in acc))
print(collections.Counter(o.get('reason') for o in rej))
urls=collections.Counter(o.get('url','').rstrip('/').split('?')[0] for o in acc)
print('dup urls',[u for u,c in urls.items() if c>1])
print('unique accepted',len(urls))
print('habits total',sum(len(o.get('habits',[])) for o in acc))
print('dates', sorted(o.get('date','') for o in acc)[:5], sorted(o.get('date','') for o in acc)[-5:])
print(collections.Counter(o.get('kind') for o in acc))

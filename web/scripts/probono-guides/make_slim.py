import json
d=json.load(open('pro-bono-guide-resources.json'))
slim=[]
for r in d['resources']:
    if r['existing']['results'] or r['audience']!='public' or not r['free']: continue
    if not (r.get('url') or r.get('phone')): continue
    s={k:r[k] for k in ('id','name','blurb','topics','nations','tier')}
    for k in ('url','phone','eligibility'):
        if r.get(k): s[k]=r[k]
    if r['national']: s['national']=True
    s['guideSource']=r['sources'][0]['guide']
    slim.append(s)
json.dump(dict(_comment="Generated from pro-bono-guide-resources.json (scripts/probono-guides/make_slim.py): free, public resources not already in the results surfaces. Do not edit by hand.",services=slim),open('pro-bono-guide-services.json','w'),ensure_ascii=False,separators=(',',':'))
print(len(slim))

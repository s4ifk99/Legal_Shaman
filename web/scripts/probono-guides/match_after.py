import json,re,csv,collections,difflib
from urllib.parse import urlparse
D="/workspace/legal-shaman-audit-2026-12-04-data/"
rows=json.load(open(D+"pdf-resources-rows.json"))
inv=json.load(open("site_inventory_after.json"))
gs=json.load(open("guide_services_after.json"))
SUF2={"org.uk","co.uk","gov.uk","ac.uk","nhs.uk","sch.uk","gov.wales","gov.scot"}
GEN={"gov.uk","gov.wales","nhs.uk","mygov.scot","lawsociety.org.uk","legislation.gov.uk"}
def host(u):
    if not u: return ""
    u=u if "://" in u else "https://"+u
    return urlparse(u).netloc.lower().removeprefix("www.")
def path(u):
    if not u: return ""
    u=u if "://" in u else "https://"+u
    return urlparse(u).path.rstrip("/")
def reg(h):
    p=h.split(".")
    if len(p)>=3 and ".".join(p[-2:]) in SUF2: return ".".join(p[-3:])
    return ".".join(p[-2:])
STOP={"the","uk","and","of","for","service","services","advice","centre","center","free","legal","in","a","ltd","charity","trust","network","project"}
def ntoks(s):
    s=re.sub(r'\(.*?\)','',s.lower()); s=re.sub(r'[^a-z0-9 ]',' ',s)
    return [t for t in s.split() if t not in STOP]
def nname(s): return " ".join(ntoks(s))
# surfaces
FREE=["free:signposting","free:category-listings","free:probono-index"]
RES=["results:curated-free-services","results:guide-services","results:explain-options","results:case-knowledge","results:action-plan-view","results:free-services-index","results:coherence-v1Directories","results:coherence-v1Probono","results:coherence-v1Signposting"]
DYN=["dynamic:exa-allowlist"]
recs=[]
for s,L in inv.items():
    if s in FREE+RES+DYN:
        for r in L: recs.append((s,r))
by_reg=collections.defaultdict(list)
for s,r in recs:
    if r["url"]: by_reg[reg(host(r["url"]))].append((s,r))
# guide-service nations
gsn={}
for g in gs: gsn[g["url"].rstrip("/")]=g["nations"]
def match(row):
    h=host(row["url"]) if row["url"] else ""
    seg=row["hkey"].split("/",1)[1] if "/" in row["hkey"] else ""
    hits=[]  # (surface, site name, site url, how)
    if h:
        cands=by_reg.get(reg(h),[])
        for s,r in cands:
            sh=host(r["url"]); sp=path(r["url"])
            if h in GEN or sh in GEN:
                if sh!=h: continue
                if seg and sp.split("/")[1:2]==[seg]: hits.append((s,r["name"],r["url"],"domain+path"))
                elif not seg and sp=="" : hits.append((s,r["name"],r["url"],"domain"))
                continue
            how="domain" if sh==h else "same org, different host ("+sh+")"
            hits.append((s,r["name"],r["url"],how))
    if row["name_confidence"]!="low":
        pn=nname(re.sub(r'^Citizens Advice ','',row["name"]) if row["domain"] in () else row["name"]); pt=set(ntoks(row["name"]))
        if pt and len(pn)>=4:
            for s,r in recs:
                if not r["name"]: continue
                sn=nname(r["name"]); st=set(ntoks(r["name"]))
                if not st: continue
                ratio=difflib.SequenceMatcher(None,pn,sn).ratio()
                contain=(len(pt)>=2 and pt<=st) or (len(st)>=2 and st<=pt)
                if ratio>=0.97 and len(pt)>=2:
                    hits.append((s,r["name"],r["url"],f"name ({ratio:.2f})"))
    return hits
out=[]
for row in rows:
    hits=match(row)
    fh=[x for x in hits if x[0] in FREE]; rh=[x for x in hits if x[0] in RES]; dh=[x for x in hits if x[0] in DYN]
    # exclude pure-name hits to dyn
    status="both" if fh and rh else "free only" if fh else "results only" if rh else "missing"
    # nation gating for results (guide-services)
    gate=""
    for x in rh:
        if x[0]=="results:guide-services":
            n=gsn.get(x[2].rstrip("/"))
            if n: gate="guide-services shown only for nation(s): "+",".join(n)
    r2=dict(row)
    r2.update(status=status,
      free_surfaces="; ".join(sorted({x[0].split(":")[1] for x in fh})),
      free_matches=" | ".join(sorted({f"{x[1] or '(no name)'} <{x[2]}> [{x[3]}]" for x in fh}))[:400],
      results_surfaces="; ".join(sorted({x[0].split(":")[1] for x in rh})),
      results_matches=" | ".join(sorted({f"{x[1] or '(no name)'} <{x[2]}> [{x[3]}]" for x in rh}))[:400],
      exa_allowlist_only=("yes" if dh and not fh and not rh else ("also" if dh else "")),
      results_nation_gate=gate,
      _site_urls=sorted({x[2] for x in hits if x[2]}))
    out.append(r2)
json.dump(out,open("pdf-coverage-after-raw.json","w"),indent=0)
for g in ["E&W 2025","Wales 2024","Scotland 2024"]:
    c=collections.Counter(r["status"] for r in out if r["guide"]==g); print(g,sum(c.values()),dict(c))
c=collections.Counter(r["status"] for r in out); print("ALL",dict(c))

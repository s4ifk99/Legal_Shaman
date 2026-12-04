import csv,json,subprocess,sys
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse
rows=list(csv.DictReader(open('/workspace/legal-shaman-audit-2026-12-04-data/pdf-coverage.csv')))
UA="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
def check(u):
    try:
        out=subprocess.run(["curl","-sS","-o","/dev/null","-L","--max-time","20","-A",UA,"-w","%{http_code} %{url_effective}",u],capture_output=True,text=True,timeout=30)
        code,eff=(out.stdout.split(" ",1)+[""])[:2]
        return int(code or 0),eff
    except Exception as e: return 0,""
urls=set()
for r in rows:
    if r['url'] and r['pdf_url_class']!='live':
        u=r['url']; urls.add(u)
        p=urlparse(u); urls.add(f"https://{p.netloc}"); urls.add(f"https://www.{p.netloc}" if not p.netloc.startswith('www.') else u)
        urls.add(u.replace("https://","https://www.",1))
with ThreadPoolExecutor(24) as ex:
    res=dict(zip(urls,ex.map(check,urls)))
json.dump(res,open('recheck.json','w'),indent=0)
print(len(res))

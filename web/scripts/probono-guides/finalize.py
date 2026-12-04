import json,re,collections,datetime
d=json.load(open('dataset-draft.json'))
R=d['resources']
B=json.load(open('blurbs.json'))
B.update({
"pb-free-legal-answers":"Free Legal Answers (LawWorks): post a civil law question online and get free written initial advice from a volunteer solicitor, if you are eligible.",
"pb-advocate":"Advocate — the Bar's pro bono charity — finds free help from volunteer barristers for people who need advice or representation in a court or tribunal case and cannot afford it or get legal aid.",
"pb-child-poverty-action-group-advice-service":"CPAG's welfare rights advice line supports advisers on benefits problems; its free online guides on benefits and tax credits are for everyone.",
"pb-turn2us":"Turn2us helps people in financial hardship find benefits, grants and support — with a free benefits calculator and grants search.",
"pb-support-through-court":"Volunteers who help people facing civil or family court without a lawyer: forms, preparing for hearings and going with you to court (not legal advice).",
"pb-adviceuk":"AdviceUK is the UK's largest network of independent advice organisations — use its member directory to find free local advice on benefits, debt, housing and more.",
"pb-lawworks-clinics-network":"LawWorks — find a free legal advice clinic near you run by volunteer lawyers.",
})
NATIONS_FIX={"pb-maggie-s":["england","wales","scotland"]}
ORG_ONLY={"pb-advocates-for-international-development","pb-trustlaw","pb-rightsnet"}
ELIG={"pb-cafcass":"Children and families in family court proceedings in England (Wales: Cafcass Cymru)","pb-household-support-fund":"England — apply through your local council; schemes vary","pb-child-poverty-action-group-advice-service":"Advice line is for advisers in not-for-profit organisations; guides are public","pb-rightsnet":"For welfare rights advisers","pb-kind":"Undocumented children and young people","pb-faculty-of-advocates-free-legal-services-unit":"Referral only — through an accredited advice agency or a solicitor","pb-law-society-accredited-specialist-lists":"Directory of paid specialist solicitors"}
PAID={"pb-law-society-find-a-solicitor","pb-bar-council-direct-access-portal","pb-law-society-accredited-specialist-lists","pb-law-society-of-scotland-find-a-solicitor","pb-united-legal-access"}
def clean(t):
    if t.count("(")>t.count(")"):
        t=t[:t.rfind("(")].rstrip(" ,;:")
        if not t.endswith((".", "…")): t+="."
    t=re.sub(r"\s+(a|an|the|and|or|via|on)\.$",".",t)
    t=re.sub(r"\s+\.",".",t)
    return t
CAT={ # slug -> rule
"citizens-advice": lambda o: o["name"].startswith("Citizens Advice"),
"law-centres": lambda o: bool(re.search(r"Law Centre|Law and Money Advice Centre|Legal Services Agency|JustRight|Clan Childlaw|Child Law Centre|Ethnic Minorities Law|Environmental Rights Centre|Women's Rights Centre|Scottish Housing Law",o["name"])) ,
"legal-aid-checker": lambda o: "legal_aid" in o["topics"],
"pro-bono-clinics": lambda o: o["proBono"] and o.get("audience")!="organisations",
"advicenow-guides": lambda o: o["id"] in {"pb-advicenow","pb-judiciary-advice-for-litigants-in-person","pb-legal-choices","pb-law-gov-wales","pb-support-through-court","pb-advicelocal","pb-mygov-scot-legal-advice","pb-law-society-help-with-paying-legal-costs","pb-access-social-care-accessava","pb-rent-smart-wales-resource-library","pb-children-s-legal-centre-wales"},
"shelter-housing": lambda o: "housing" in o["topics"],
"stepchange-debt": lambda o: "debt" in o["topics"],
"criminal-defence": lambda o: "crime" in o["topics"] or "prisoners" in o["topics"],
"youth-court": lambda o: o["id"] in {"pb-youth-justice-legal-centre","pb-just-for-kids-law","pb-coram-children-s-legal-centre","pb-clan-childlaw","pb-st-giles"},
"appeals": lambda o: o["id"] in {"pb-appeal-tv-licence-prosecutions","pb-citizens-advice-northumberland-post-office-convictions","pb-unlock"},
"road-traffic-accidents": lambda o: "driving" in o["topics"] and "bereavement" in o["topics"],
"clinical-negligence": lambda o: "clinical_negligence" in o["topics"] or o["id"] in {"pb-patient-advice-liaison-service","pb-parliamentary-and-health-service-ombudsman","pb-the-patients-association","pb-care-quality-commission","pb-healthwatch","pb-general-medical-council"},
"workplace-accidents": lambda o: "health_safety" in o["topics"],
"health-safety": lambda o: "health_safety" in o["topics"],
"fatal-accidents": lambda o: "inquest" in o["topics"] or o["id"] in {"pb-disaster-action","pb-brake","pb-roadpeace","pb-samm-national","pb-carbon-monoxide-and-gas-safety-society"},
"data-protection": lambda o: "data_protection" in o["topics"],
"bankruptcy": lambda o: "debt" in o["topics"] and o["tier"] in "AB",
"ivas": lambda o: "debt" in o["topics"] and o["tier"] in "AB",
"ccjs": lambda o: "debt" in o["topics"] and o["tier"] in "AB",
"debt-management": lambda o: "debt" in o["topics"],
"tax-disputes": lambda o: "tax" in o["topics"],
"hmrc-investigations": lambda o: "tax" in o["topics"],
"consumer-rights": lambda o: "consumer" in o["topics"],
"consumer-disputes": lambda o: "consumer" in o["topics"],
"trading-standards": lambda o: o["id"] in {"pb-trading-standards-find-your-local-office","pb-advertising-standards","pb-which-consumer-rights","pb-international-consumer-centre","pb-cedr"},
"financial-ombudsman": lambda o: o["id"] in {"pb-financial-ombudsman-service","pb-the-financial-services-compensation-scheme","pb-financial-conduct-authority","pb-pensions-ombudsman","pb-financial-regulators-complaints-commissioner","pb-the-pension-protection-fund","pb-money-helper"},
"professional-negligence": lambda o: "solicitor_complaint" in o["topics"],
"human-rights": lambda o: "human_rights" in o["topics"] or "discrimination" in o["topics"],
"judicial-review": lambda o: o["id"] in {"pb-public-law-project","pb-liberty","pb-justice","pb-public-interest-law-centre","pb-justright-scotland"},
"public-inquiries": lambda o: "public_inquiry" in o["topics"],
"benefits-appeals": lambda o: "benefits" in o["topics"],
"housing-homelessness": lambda o: "housing" in o["topics"],
"education-law": lambda o: "education" in o["topics"],
"community-care": lambda o: "social_care" in o["topics"],
"mental-health-law": lambda o: "mental_health" in o["topics"],
"veterans-rights": lambda o: "veterans" in o["topics"],
"service-complaints": lambda o: "veterans" in o["topics"],
"armed-forces-compensation": lambda o: "veterans" in o["topics"],
"war-pensions": lambda o: "veterans" in o["topics"] or o["id"]=="pb-royal-british-legion",
"military-pensions": lambda o: "veterans" in o["topics"] or o["id"]=="pb-royal-british-legion",
"discharge-appeals": lambda o: o["id"] in {"pb-centre-for-military-justice","pb-veterans-legal-link-clinic"},
"ptsd-claims": lambda o: o["id"] in {"pb-centre-for-military-justice","pb-veterans-legal-link-clinic","pb-royal-british-legion"},
"courts-martial": lambda o: o["id"] in {"pb-centre-for-military-justice"},
"environmental-law": lambda o: "environment" in o["topics"],
"personal-injury": lambda o: o["id"] in {"pb-action-against-medical-accidents","pb-roadpeace","pb-brake"},
}
out=[]
for o in R:
    if o["id"] in B: o["blurb"]=B[o["id"]]
    o["blurb"]=clean(o["blurb"])
    if o["id"] in ORG_ONLY: o["audience"]="organisations"
    else: o["audience"]="public"
    if o["id"] in ELIG: o["eligibility"]=ELIG[o["id"]]
    if o["id"] in PAID: o["free"]=False
    if o["id"] in NATIONS_FIX: o["nations"]=NATIONS_FIX[o["id"]]
    if "veterans" in o["topics"] and "general" not in o["topics"]: pass
    o["categories"]=[]
    if o["free"]:
        for slug,f in CAT.items():
            try:
                if f(o): o["categories"].append(slug)
            except Exception as e: raise
    rec=dict(id=o["id"],name=o["name"])
    if o["url"]: rec["url"]=o["url"]
    if o["phone"]: rec["phone"]=o["phone"]
    rec.update(blurb=o["blurb"],topics=o["topics"],nations=o["nations"],tier=o["tier"],national=o["national"],free=o["free"],proBono=o["proBono"],audience=o["audience"])
    if o["eligibility"]: rec["eligibility"]=o["eligibility"]
    rec.update(categories=o["categories"],sources=o["sources"],urlStatus=o["urlStatus"],existing=o["existing"])
    if o["flags"]: rec["flags"]=o["flags"]
    out.append(rec)
# Tier A national first, then tier, then name
order={"A":0,"B":1,"C":2}
out.sort(key=lambda r:(0 if r["national"] else 1, order[r["tier"]], r["name"].lower()))
cnt=collections.Counter()
for r in out:
    for s in r["sources"]: cnt[s["guide"]]+=1
meta=dict(title="Pro Bono Week guides — structured resource dataset",generated="2026-12-04",urlsCheckedAt="2026-12-04",
  sources={"england_wales_2025":"Guide to Pro Bono and Other Free Advice in England & Wales (Nov 2025)","wales_2024":"Guide to Pro Bono & Other Free Legal Advice in Wales (Nov 2024)","scotland_2024":"Guide to Pro Bono and Other Free Advice in Scotland (Nov 2024)"},
  hubUrl="https://probonocommittee.uk/guide",
  counts=dict(resources=len(out),bySourceGuide=dict(cnt),byTier=dict(collections.Counter(r["tier"] for r in out))),
  skipped=d["skipped"],
  note="Generated by scripts/probono-guides/build-dataset (box) from the parsed guide rows; names, URLs and topics hand-reviewed. existing.free / existing.results mark resources already listed elsewhere on the site before this import.")
json.dump(dict(meta=meta,resources=out),open("pro-bono-guide-resources.json","w"),indent=1,ensure_ascii=False)
print(len(out), meta["counts"])
cc=collections.Counter(c for r in out for c in r["categories"]); print(cc)
print(sum(1 for r in out if not r["existing"]["free"]), "new to free listings;", sum(1 for r in out if not r["existing"]["results"]),"new to results")

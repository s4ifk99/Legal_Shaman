import csv,json,re,collections
from urllib.parse import urlparse
D="/workspace/legal-shaman-audit-2026-12-04-data/"
rows=list(csv.DictReader(open(D+"pdf-coverage.csv")))
recheck=json.load(open("recheck.json"))
TXT={"E&W 2025":"/workspace/legal-shaman-audit-pdfs/01M8Z6DVM4YTV9ZA8137PQSW4Y.txt","Wales 2024":"/workspace/legal-shaman-audit-pdfs/01M8Z6DVND9YHSK9EPGPGC6W9Z.txt","Scotland 2024":"/workspace/legal-shaman-audit-pdfs/01M8Z6EFJ81VSANZEDPJBW6S25.txt"}
LINES={g:open(p).read().split("\n") for g,p in TXT.items()}
GKEY={"E&W 2025":"england_wales_2025","Wales 2024":"wales_2024","Scotland 2024":"scotland_2024"}

# ---- parsing fixes: name ----
NAME={56:"Z2K (Zacchaeus 2000 Trust)",82:"Just for Kids Law",88:"Access Social Care — AccessAva",95:"Civil Aviation Authority (airline & airport complaints)",96:"Energy Ombudsman",99:"Financial Ombudsman Service",100:"Furniture & Home Improvement Ombudsman",101:"Independent Betting Adjudication Service (IBAS)",102:"Legal Ombudsman",105:"New Homes Ombudsman Service",106:"Rail Ombudsman",107:"Removals Industry Ombudsman Scheme",108:"Trading Standards — find your local office",110:"Citizens Advice Northumberland — Post Office convictions",111:"APPEAL — TV licence prosecutions",116:"Police.uk — contact the police / report a crime",179:"Live Fear Free helpline (Welsh Government)",184:"Financial Support Line for victims of economic abuse",223:"ELIPS — Employment Law Litigants in Person Support (ELA)",225:"Environmental Law Foundation",243:"Action against Medical Accidents (AvMA)",250:"Parliamentary and Health Service Ombudsman",263:"Shelter Scotland — housing advice",269:"House of Commons Library — immigration casework guide",270:"GOV.UK — find a regulated immigration adviser",279:"Project for the Registration of Children as British Citizens (PRCBC)",349:"Armed Forces Covenant",350:"Centre for Military Justice",355:"Travelling Ahead (TGP Cymru) — Gypsy, Roma & Traveller advocacy",356:"Welsh Government — help if you are homeless",471:"Public Defence Solicitors’ Office (PDSO)",475:"mygov.scot — help with money and debt",501:"Enquire — additional support for learning (Scotland)",127:"Cruse Bereavement Support",59:"Barnardo’s",244:"Care Quality Commission (CQC)",217:"Fair Work Agency (formerly GLAA)",311:"Refugee & Migrant Centre — Windrush support",407:"NYAS Cymru (National Youth Advocacy Service)",79:"NYAS (National Youth Advocacy Service)",492:"Aberdeen University Law Project",493:"Edinburgh Napier University Law Clinic",494:"University of Edinburgh Free Legal Advice Centre",495:"Glasgow Caledonian University Law Clinic",496:"Robert Gordon University Law Clinic",497:"University of Strathclyde Law Clinic",500:"Scottish Independent Advocacy Alliance",503:"KIND UK (Kids in Need of Defense)",504:"Ukraine Advice Project UK",505:"Faculty of Advocates FLSU — accredited advice agencies",332:"Planning Aid England (RTPI)",121:"Metropolitan Police — bereavement information",112:"CPS — reporting a crime",475:"mygov.scot — help with money and debt",464:"Law Society of Scotland — find a solicitor",469:"mygov.scot — legal advice",57:"Free Representation Unit (FRU)",213:"IPSEA — SEND Tribunal Helpline",215:"Acas",489:"Govan Law Centre (Glasgow)",486:"Castlemilk Law and Money Advice Centre (Glasgow)",62:"Family Rights Group",162:"Disability Law Service",153:"Disability Rights UK",29:"Clinical Legal Education Organisation (CLEO) — university law clinics",34:"Advocates for International Development (A4ID)",35:"TrustLaw (Thomson Reuters Foundation)",42:"Child Poverty Action Group (CPAG) — advice service",239:"Cafcass (Children and Family Court Advisory Service)",25:"Independent Food Aid Network (IFAN) — find a food bank",24:"The Trussell Trust — find a food bank",18:"GOV.UK — cost of living support",23:"Household Support Fund (your local council)",26:"RCJ Advice",32:"Free Legal Answers (LawWorks)",16:"Law Society — help with paying legal costs",19:"Welsh Government — help with the cost of living",473:"GOV.UK — cost of living support",454:"Welsh Government — help with the cost of living",61:"Children’s Commissioner for Wales",423:"Children’s Commissioner for Wales",435:"Welsh Women’s Aid",428:"Planning Aid Wales",424:"Maggie’s",368:"Maggie’s",421:"Asylum Justice",434:"Welsh Refugee Council",374:"Welsh Refugee Council",366:"Advice Mid Wales",367:"Disability Advice Project (DAP Wales)",369:"North Wales Community Law",426:"North Wales Community Law",370:"Pathway Legal",431:"Settled",282:"Settled",205:"National Sexual Health Helpline (NHS)",233:"MATCH Mothers",326:"Hourglass (abuse of older people)",478:"Environmental Rights Centre for Scotland",480:"Clan Childlaw",485:"Shelter Scotland — Scottish Housing Law Service"}
# ---- URL overrides (verified 4 Dec 2026) ----
URL={22:"https://www.nationaldebtline.org/",28:"https://www.lawworks.org.uk/find-legal-advice/individuals",413:"https://www.lawworks.org.uk/find-legal-advice/individuals",491:"https://www.lawworks.org.uk/find-legal-advice/individuals",31:"https://weareadvocate.org.uk/",422:"https://weareadvocate.org.uk/",35:"https://www.trust.org/trustlaw/",41:"https://www.mentalhealthandmoneyadvice.org/",53:"https://www.airecentre.org/advice-1",57:"https://www.thefru.org.uk/Employment-Self-Referral",63:"https://www.home-start.org.uk/",64:"https://meic.cymru/",425:"https://meic.cymru/",83:"https://supportkind.org/europe/uk/",86:"https://www.pohwer.net/",91:"https://www.ccw.org.uk/",110:"https://www.citizensadvicenorthumberland.org.uk/post-office",112:"https://www.cps.gov.uk/",125:"https://www.childdeathhelpline.org.uk/",169:"https://www.stonewall.org.uk/",188:"https://www.qmul.ac.uk/lac/",192:"https://www.suzylamplugh.org/",212:"https://www.schoolexclusionproject.com/",213:"https://www.ipsea.org.uk/Pages/Category/get-support",217:"https://www.gov.uk/government/organisations/fair-work-agency",225:"https://elflaw.org/",281:"https://www.safepassage.org.uk/",303:"https://www.refugeewomenconnect.org.uk/",308:"https://www.modernslaveryhelpline.org/",311:"https://www.rmccharity.org.uk/windrush-support",316:"https://www.inquest.org.uk/",332:"https://www.rtpi.org.uk/need-planning-advice/",335:"https://www.ombudsman.wales/",405:"https://www.ombudsman.wales/",339:"https://www.prisonersabroad.org.uk/",359:"https://www.agecymru.wales/",409:"https://www.agecymru.wales/",390:"https://www.dewis.wales/",451:"https://www.dewis.wales/",399:"https://www.citizensadvice.org.uk/wales/",474:"https://www.citizensadvice.org.uk/costofliving/",476:"https://www.moneyadvicescotland.org.uk/",477:"https://www.nationaldebtline.org/",494:"https://www.law.ed.ac.uk/community/legal-advice-clinics/free-legal-advice-centre",495:"https://www.gcu.ac.uk/lawclinic",16:"https://www.lawsociety.org.uk/public/for-public-visitors/using-a-solicitor/help-with-paying-legal-costs",42:"https://cpag.org.uk/welfare-rights/advice-service",24:"https://www.trussell.org.uk/emergency-food/find-a-foodbank",25:"https://www.foodaidnetwork.org.uk/our-members",26:"https://www.rcjadvice.org.uk/",29:"https://www.cleo-uk.org/",34:"https://a4id.org/",239:"https://www.cafcass.gov.uk/",23:"https://www.gov.uk/cost-living-help-local-council",18:"https://www.gov.uk/cost-of-living",473:"https://www.gov.uk/cost-of-living"}
# phone-only (URL unreachable everywhere at check time, guide gives a phone)
PHONE_ONLY={277:"site unreachable (TLS error) on 4 Dec 2026",230:"site returning Cloudflare 522 (origin down) on 4 Dec 2026"}
# extra phones from guide text for no-phone rows (Tier A)
PHONE={26:"",}
# SKIP with reason
SKIP={504:"no URL or phone in the guide and the project site did not resolve",474:"Scotland guide points to the England & Wales Citizens Advice cost-of-living page (dead link); Citizens Advice Scotland is listed instead",13:"provider-only eligibility calculator (not for the public)",36:"generic GOV.UK browse page, not a service",265:"duplicate of LEASE (booking route)",314:"site unreachable and no phone in guide",418:"site unreachable (TLS error) and no phone in guide",459:"guide hub unreachable; probonocommittee.uk/guide already linked",331:"duplicate of Planning Aid England (RTPI)",152:None}
SKIP.pop(152)
MERGE={263:485,503:275,83:275,505:465}  # merge row into another row's resource
# rows that share a resource with a differently-keyed row
SAME={421:273,434:374,424:368,426:369,428:333,423:61,435:178,431:282,429:371,430:372,432:373,425:64,427:328,420:351,414:362,416:363,417:364,419:365,406:159,407:79,402:355,403:356,404:357,405:335,408:358,409:359,410:360,412:361,400:354,398:352,451:390,452:391,453:392,454:19,455:393,456:394,457:395,458:396,401:252,473:18,462:2,463:3,461:1,460:0,490:27,498:146,499:329,502:164,413:28,491:28,433:30,422:31,399:4,477:22}
for i in range(436,451):
    # Wales-guide local CA rows match E&W-guide local CA rows by domain
    pass

SEC2TOPIC=[("Benefits",["benefits"]),("Cost of living",["cost_of_living","benefits","debt"]),("Debt",["debt"]),("Housing",["housing"]),("HLPAS",["housing"]),("Employment",["employment"]),("Consumer",["consumer"]),("Family",["family"]),("Children",["children","family"]),("Domestic abuse",["domestic_abuse","family"]),("Immigration",["immigration"]),("Crime",["crime"]),("Prisoners",["prisoners","crime"]),("Discrimination",["discrimination"]),("Disability",["disability"]),("Education",["education"]),("Health",["health"]),("social care",["social_care"]),("Mental health",["mental_health"]),("Deaths",["bereavement"]),("Inquests",["bereavement"]),("Older people",["older_people"]),("Planning",["planning","neighbour"]),("Human rights",["human_rights"]),("Veterans",["veterans"]),("Environment",["environment"]),("Civil litigation",["courts"]),("Court support",["courts"]),("Pro bono",["pro_bono","general"]),("legal aid",["legal_aid","general"]),("Law centres",["general","pro_bono"]),("General",["general"]),("Citizens Advice",["general"]),("Pro bono clinics",["pro_bono","general"]),("Signposting",["general"]),("Other representation",["general"]),("Other online",["general"])]
TOPIC_EXTRA={102:["consumer","solicitor_complaint"],466:["solicitor_complaint"],464:["general"],7:["courts"],5:["courts"],8:["general","solicitor_complaint"],0:["consumer"],101:["consumer"],103:["consumer","driving"],104:["consumer","driving"],106:["consumer"],95:["consumer"],92:["consumer","data_protection"],111:["crime"],117:["domestic_abuse"],137:["bereavement","driving"],134:["bereavement","driving"],160:["disability","driving"],218:["employment","health_safety"],225:["environment"],478:["environment"],243:["health","clinical_negligence"],316:["bereavement","inquest"],317:["bereavement","inquest"],245:["health","public_inquiry"],136:["bereavement","public_inquiry"],266:["human_rights","courts"],268:["human_rights","judicial_review"],267:["human_rights","housing"],119:["human_rights","crime"],349:["veterans"],350:["veterans","employment"],351:["veterans"],33:["debt","business"],141:["debt","business"],146:["debt","tax"],329:["debt","tax","older_people"],499:["debt","tax"],470:["legal_aid"],467:["legal_aid"],472:["legal_aid","housing","family"],471:["legal_aid","crime"],465:["pro_bono","courts"],505:["pro_bono"],503:["immigration","children"],504:["immigration"],479:["immigration","discrimination","general"],480:["children","family"],481:["immigration","human_rights","general"],482:["general","housing","immigration","mental_health"],483:["children","family","education"],484:["domestic_abuse","family"],485:["housing"],486:["debt","housing","general"],487:["housing","debt","employment","general"],488:["housing","employment","general"],489:["housing","debt","general"],492:["pro_bono"],493:["pro_bono"],494:["pro_bono"],495:["pro_bono"],496:["pro_bono"],497:["pro_bono"],500:["mental_health","disability","social_care"],501:["education","children"],475:["debt","cost_of_living"],476:["debt"],469:["general","legal_aid"],468:["general","benefits","debt","housing","employment","consumer"],366:["general","benefits","debt"],367:["disability","benefits"],368:["debt","bereavement","health"],369:["housing"],370:["housing","employment","family"],371:["general","employment","housing"],372:["general","benefits","debt","housing"],373:["general","housing","consumer"],374:["immigration","housing","benefits"],273:["immigration"],282:["immigration","housing","benefits"],362:["family","pro_bono"],363:["pro_bono"],364:["pro_bono"],365:["pro_bono"],415:["pro_bono","general"],352:["general"],354:["housing","discrimination"],355:["housing","education","discrimination"],356:["housing"],357:["housing"],358:["health","social_care","mental_health"],359:["older_people","social_care"],360:["disability","social_care"],361:["health","debt"],390:["social_care","general"],391:["general"],392:["mental_health"],393:["housing"],394:["children","family"],395:["children","social_care"],396:["immigration"],397:["domestic_abuse","children"],61:["children","education"],328:["older_people"],333:["planning","neighbour"],335:["housing","education","health","social_care"],159:["education","disability"],79:["children","education","mental_health"],178:["domestic_abuse"],179:["domestic_abuse"],26:["general","family","debt","courts","housing"],32:["general","pro_bono"],29:["pro_bono","general"],34:["pro_bono","general"],35:["pro_bono","general","business"],16:["legal_aid","general","courts"],239:["family","children"],42:["benefits","children"],24:["cost_of_living","debt"],25:["cost_of_living","debt"],23:["cost_of_living","benefits"],18:["cost_of_living","benefits"],19:["cost_of_living","benefits"],27:["general","benefits","debt","housing","employment"],31:["pro_bono","general","courts"],108:["consumer"],110:["crime"],112:["crime"],116:["crime"],121:["bereavement","crime"],253:["housing","general"],262:["housing"],270:["immigration"],269:["immigration"],84:["social_care"],320:["mental_health"],319:["mental_health"],37:["benefits"],8:["general"]}
UK_ALL={"samaritans.org","childline.org.uk","nspcc.org.uk","giveusashout.org","revengepornhelpline.org.uk","iwf.org.uk","stopncii.org","papyrus-uk.org","runawayhelpline.org.uk","ico.org.uk","asa.org.uk","caa.co.uk","fca.org.uk","fscs.org.uk","financial-ombudsman.org.uk","pensions-ombudsman.org.uk","ppf.co.uk","reprieve.org.uk","prisonersabroad.org.uk","a4id.org","trust.org","turn2us.org.uk","carersuk.org","modernslaveryhelpline.org","mensadviceline.org.uk","mankind.org.uk","britishlegion.org.uk","hubofhope.co.uk","sands.org.uk","brake.org.uk","businessdebtline.org","taxaid.org.uk","taxvol.org.uk","rnib.org.uk","rnid.org.uk","macmillan.org.uk","frccommissioner.org.uk","moneyhelper.org.uk","stepchange.org","commsombudsman.org","themotorombudsman.org","reportharmfulcontent.com","saferinternet.org.uk","survivingeconomicabuse.org","moneyadviceplus.org.uk","galop.org.uk","migranthelpuk.org","freedomfromtorture.org","helenbamber.org","childbereavementuk.org","tcf.org.uk","gamcare.org.uk","ukecc.net","armedforcescovenant.gov.uk","centreformilitaryjustice.org.uk","veteranslegallink.org","advicefinder.turn2us.org.uk","adviceuk.org.uk","trussell.org.uk","foodaidnetwork.org.uk"}
GB3={"equalityadvisoryservice.com","nationaldebtline.org","energyombudsman.org","railombudsman.org","citizensadvice.org.uk/costofliving"}
LOCAL={"Haringey":"Haringey, London","Hackney":"Hackney, London","Coventry":"Coventry","Greater Manchester":"Greater Manchester","Newham":"Newham, London","London":"London","Cardiff":"Cardiff","Glasgow":"Glasgow","Dundee":"Dundee","Fife":"Fife","Aberdeen":"Aberdeen","Edinburgh":"Edinburgh","Strathclyde":"Glasgow (Strathclyde)","Robert Gordon":"Aberdeen","Bangor":"North Wales (Bangor)","Swansea":"Swansea","Aberystwyth":"Ceredigion (Aberystwyth)","Mid Wales":"Mid Wales","North Wales":"North Wales","Northumberland":"Northumberland (Post Office cases UK-wide)"}
ELIG_EXTRA={176:"Women",177:"Women and children",194:"Women and girls from Middle Eastern and Afghan communities",193:"Black and minoritised women",197:"Turkish, Kurdish and Cypriot women",199:"Muslim women",200:"Black and minority women",290:"Moroccan and Arabic-speaking women",296:"Turkish Cypriot women",303:"Refugee and asylum-seeking women",346:"Women affected by the criminal justice system",201:"Male victims of domestic abuse",202:"Men experiencing domestic abuse",203:"Male survivors of sexual abuse",204:"LGBT+ people",301:"LGBTQI+ people in the immigration system",58:"Young people in the youth justice system",82:"Children and young people (up to 25) in London",75:"Care-experienced young people",76:"Children in or leaving care",69:"Young people who have run away",68:"Young people under 35",71:"Young people",66:"Young people under 25",60:"Children and young people under 19",326:"Older people experiencing abuse",327:"Older people",328:"Older people in Wales",61:"Children and young people in Wales",423:"Children and young people in Wales",13:"Legal aid providers",351:"Veterans and their families",349:"Armed forces community",350:"Serving and former armed forces personnel and families",310:"Windrush generation",312:"Windrush generation",337:"Irish prisoners overseas and their families",339:"British people in prison overseas",341:"Families of prisoners",345:"People with criminal records",336:"Women in contact with the criminal justice system",291:"Central and Eastern European communities",292:"Filipino migrants",293:"Latin American migrants",294:"Ukrainian and Eastern European communities",295:"Tamil community, Newham",47:"Chinese community",166:"Gypsies, Roma and Travellers",354:"Gypsies and Travellers in Wales",355:"Gypsy, Roma and Traveller families in Wales",209:"Higher education students (complaints about universities)",33:"Directors of insolvent companies",34:"Charities and NGOs (not individuals)",35:"NGOs and social enterprises (not individuals)",29:"Students' clinics — capacity and areas vary",305:"Families with no recourse to public funds",226:"Separated parents",233:"Mothers living apart from their children",229:"Pregnant women and mothers at work",228:"Pregnant women and new parents",503:"Undocumented children and young people",504:"Ukrainians displaced by the war",505:"Referral only — through an accredited advice agency",465:"Referral only — through an accredited advice agency",31:"Referral via an adviser or self-referral; must not be able to afford a lawyer or get legal aid",32:"Online written answers for people in England and Wales who can't afford a lawyer",23:"Apply through your local council; schemes vary",24:"Food bank referral usually needed (from an advice agency, GP or council)",239:"For children and families in family court proceedings (England)",42:"Advice line for advisers and people needing benefits help; check site for current hours"}
FREE_AND_PAID={313:"also offers paid help",7:"paid barristers (direct access)",6:"directory of paid solicitors",464:"directory of solicitors (mostly paid)"}
TIER_A_NATIONAL=[26,32,29,34,35,16,239,42,24,25,23,18,19,31,27]
UNI=re.compile(r"University|Law Clinic|Law Project")

def host(u):
    if not u: return ""
    p=urlparse(u); h=p.netloc.lower()
    return h[4:] if h.startswith("www.") else h
MULTI={"gov.uk","gov.wales","nhs.uk","lawsociety.org.uk","mygov.scot","citizensadvice.org.uk","mind.org.uk","lawworks.org.uk","qmul.ac.uk"}
def key_for(u):
    h=host(u)
    if h in MULTI:
        parts=urlparse(u).path.strip("/").split("/")
        n=3 if h=="lawsociety.org.uk" or (h=="gov.uk" and parts[0] in ("government","guidance","browse")) else 1
        return h+"/"+"/".join(parts[:n])
    return h

def guide_context(guide,url):
    h=host(url); 
    if not h: return ""
    L=LINES[guide]
    path=urlparse(url).path.strip("/")
    needle=(h+"/"+path) if path and h in MULTI else h
    for i,l in enumerate(L):
        if needle in l.lower():
            s=i
            for k in range(i,max(i-3,-1),-1):
                s=k
                if L[k].strip().startswith("•") or not L[k-1].strip() if k>0 else True: break
            e=i
            for k in range(i+1,min(i+6,len(L))):
                t=L[k].strip()
                if not t or t.startswith("•") or "\f" in L[k]: break
                e=k
            return " ".join(x.strip() for x in L[s:e+1])
    return ""
URLRE=re.compile(r"(https?://)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(/[^\s,;)]*)?",re.I)
PHRE=re.compile(r"\b0\d[\d ]{8,12}\d\b|\b116 ?\d{3}\b")
VERBS={'provide','provides','offer','offers','is','are','helps','help','supports','support','gives','give','can','runs','run','works','work','has','have','advises','advise','assists','assist','delivers','deliver','represents','represent','campaigns','campaign','operates','operate','specialises','specialise','focuses','focus','was','handles','handle','deals','deal','investigates','investigate','promotes','connects','receives','aims','empowers','protects','acts','resolves','resolve','considers','regulates','enables','exists','covers','looks','helping','providing','offering','supporting','offer','free','national','independent','a','an','the','charity','for','information','advice','legal','guidance','specialist','helpline','confidential'}
CORE_VERBS=["provides","provide","offers","offer","advises","advise","supports","support","helps","help","gives","give","runs","run","works","work","represents","assists","delivers","handles","deals","investigates","campaigns","can","is","are","has","have"]
def clean_blurb(ctx,name):
    t=ctx.replace("\u2022"," ")
    t=re.sub(r"\S+@\S+","",t)
    t=re.sub(r"\b(by phone|by telephone|by calling|call|phone|telephone|tel|helpline|freephone)?\s*(on|:)?\s*(\b0\d[\d ]{8,12}\d\b|\b116 ?\d{3}\b|\b0800 4 70 80 90\b|\b85258\b)",lambda m:"",t,flags=re.I)
    t=URLRE.sub("",t)
    t=re.sub(r"\b(see|visit|at|via)\s*:?\s*(?=[,.;]|$)","",t,flags=re.I)
    t=re.sub(r"\b(Helpline|Website|Email|Tel|Telephone)\s*:","",t)
    t=re.sub(r"\s+([,.;:])",r"\1",t); t=re.sub(r"([,;:])\s*([,.;:])",r"\2",t)
    t=re.sub(r"\band form\b|\band website form\b","",t)
    t=re.sub(r"\s+"," ",t).strip(" -–:;,.()")
    words=t.split()
    idx=None
    for k,w in enumerate(words[:14]):
        if w.lower().strip(",.") in CORE_VERBS: idx=k; break
    if idx is None: return ""
    t=" ".join(words[idx:])
    t=re.sub(r"\s+([,.;:])",r"\1",t).strip(" -–:;,")
    if len(t)<25 or len(t.split())<5: return ""
    if len(t)>230:
        t=t[:230].rsplit(" ",1)[0].rstrip(",;:")+"…"
    if t.split()[0].lower() in ("is","are","has","have","can","provide","offer","support","help","give","run","work","provides","offers","supports","helps","gives","runs","works","advises","represents","assists","delivers","handles","deals","investigates","campaigns"):
        short=re.split(r" \(| —| - ",name)[0].strip()
        t=short+" "+t
    t=t[0].upper()+t[1:]
    t=re.sub(r"\b(and|or|on|by|at|see|in)\.$",".",t).rstrip(" ,;:")
    if not t.endswith((".", "…","!")): t+="."
    return t
TLABEL={"benefits":"benefits","cost_of_living":"cost of living","debt":"debt and money","housing":"housing","employment":"work","consumer":"consumer problems","family":"family matters","children":"children and young people","domestic_abuse":"domestic abuse","immigration":"immigration and asylum","crime":"crime","prisoners":"prisoners","discrimination":"discrimination and hate crime","disability":"disability","education":"education","health":"health","social_care":"social care","mental_health":"mental health","bereavement":"bereavement","older_people":"older people","planning":"planning","human_rights":"human rights and public law","veterans":"veterans and the armed forces","environment":"environmental law","courts":"going to court","pro_bono":"free legal advice","legal_aid":"legal aid"}

def join_and(xs):
    return xs[0] if len(xs)==1 else ', '.join(xs[:-1])+' and '+xs[-1]
BLURB=json.load(open('blurbs.json'))
keyseen={}
WALES_LOCAL=re.compile(r'Cymru|Wales|Welsh|Cardiff|Swansea|Bangor|Aberystwyth|Wrexham|Caerau|Pembrokeshire|Powys|Gwynedd|Conwy|Denbighshire|Flintshire|Ceredigion|Carmarthenshire|Merthyr|Newport|Torfaen|Rhondda|Caerphilly')
WALES_ONLY_IDS={'pb-asylum-justice','pb-qualia-law-cic','pb-riverside-advice','pb-speakeasy-law-centre','pb-pathway-legal','pb-the-wallich','pb-meic','pb-dewis-cymru','pb-adferiad','pb-tenovus','pb-dangos','pb-sanctuary','pb-all-wales-safeguarding-procedure','pb-gypsies-and-travellers-wales','pb-advocacy-support-cymru','pb-age-cymru','pb-mencap-cymru','pb-disability-advice-project','pb-travelling-ahead-gypsy-roma-traveller-advocacy','pb-local-authority-housing-team','pb-welsh-government-help-if-you-are-homeless'}
res={}  # rid -> resource
row2rid={}
skipped=[]
def slug(s): return re.sub(r"[^a-z0-9]+","-",s.lower()).strip("-")[:60]
for i,r in enumerate(rows):
    if i in SKIP:
        skipped.append(dict(row=i,guide=r["guide"],name=NAME.get(i,r["name"]),url=r["url"],reason=SKIP[i])); continue
    if i in MERGE or i in SAME:
        continue
    url=URL.get(i,r["url"]); name=NAME.get(i,r["name"]).strip()
    if name.startswith("(name not parsed)"):
        skipped.append(dict(row=i,guide=r["guide"],name=name,url=url,reason="name not parsable")); continue
    flags=[]; status="live"
    cls=r["pdf_url_class"]
    if i in PHONE_ONLY:
        flags.append("url dropped: "+PHONE_ONLY[i]); url=""; status="phone-only"
    elif i in URL and cls in ("dead",): flags.append("guide deep link dead; replaced with live page"); status="live (fixed)"
    elif i in URL and cls in ("unreachable","error"): status="live (fixed)"; flags.append("guide URL failed check; www/homepage variant verified")
    elif cls=="blocked" or (url in recheck and recheck[url][0] in (401,403)): status="bot-blocked"; flags.append("returns 401/403 to automated checks; human browsers load it")
    elif cls in ("dead","unreachable","error") and i not in URL:
        # try www / root
        w=url.replace("https://","https://www.",1); rt="https://www."+host(url)+"/"
        if recheck.get(w,[0])[0]==200: url=w; status="live (fixed)"
        elif recheck.get(rt,[0])[0]==200: url=rt; status="live (fixed)"; flags.append("guide deep link dead; using homepage")
        elif r["phone"]: url=""; status="phone-only"; flags.append(f"URL failed ({cls}); kept phone")
        else:
            skipped.append(dict(row=i,guide=r["guide"],name=name,url=r["url"],reason=f"URL {cls} and no phone")); continue
    if not url and status!="phone-only":
        status="phone-only" if r["phone"] else "no-url"
    kk0=key_for(url)
    if kk0 and kk0 in keyseen:
        row2rid[i]=keyseen[kk0]; continue
    rid="pb-"+slug(re.sub(r"\s*\(.*?\)","",name))
    base=rid; n=2
    while rid in res: rid=f"{base}-{n}"; n+=1
    res[rid]=dict(id=rid,name=name,url=url.rstrip("/") + ("/" if url and urlparse(url).path in ("","/") else "") if url else "",phone="",topics=[],nations=set(),tier=r["tier"],free=True,proBono=False,eligibility="",blurb="",sources=[],urlStatus=status,existing=dict(free=False,results=False),flags=flags,rows=[])
    row2rid[i]=rid
    if kk0: keyseen[kk0]=rid
for i,j in list(MERGE.items())+list(SAME.items()):
    if j in row2rid: row2rid[i]=row2rid[j]
    elif j in SAME and SAME[j] in row2rid: row2rid[i]=row2rid[SAME[j]]
# Wales local CA rows (436-450) & others: map by key
keymap={}
for i,rid in row2rid.items(): keymap.setdefault(key_for(rows[i]["url"]) ,rid)
for i,r in enumerate(rows):
    if i in row2rid or i in SKIP: continue
    k=key_for(URL.get(i,r["url"]))
    if k in keymap: row2rid[i]=keymap[k]
    else:
        print("UNMAPPED",i,r["name"],r["url"])
# fill
for i,r in enumerate(rows):
    rid=row2rid.get(i)
    if not rid: continue
    o=res[rid]; o["rows"].append(i)
    g=r["guide"]
    o["sources"].append(dict(guide=GKEY[g],pages=r["pages"]))
    secs=r["all_sections"]
    tp=[]
    for k,v in SEC2TOPIC:
        if k.lower() in secs.lower(): tp+=v
    tp+=TOPIC_EXTRA.get(i,[])
    for t in tp:
        if t not in o["topics"]: o["topics"].append(t)
    h=host(o["url"] or r["url"]); kk=key_for(o["url"] or r["url"])
    if g=="Scotland 2024": o["nations"].add("scotland")
    elif g=="Wales 2024" or {x.strip() for x in secs.split(";") if x.strip()}=={"Wales (devolved/other)"}: o["nations"].add("wales")
    else: o["nations"].update(["england","wales"])
    if h in UK_ALL: o["nations"].update(["england","wales","scotland","northern_ireland"])
    if h in GB3 or kk in GB3: o["nations"].update(["england","wales","scotland"])
    if not o["phone"] and r["phone"]:
        o["phone"]=r["phone"].split(";")[0].strip()
    st=r["status"]
    if st in("both","free only"): o["existing"]["free"]=True
    if st in("both","results only"): o["existing"]["results"]=True
    if r["tier"]<o["tier"]: o["tier"]=r["tier"]
    if "Pro bono" in secs or UNI.search(o["name"]) or "pro_bono" in o["topics"]: o["proBono"]=True
    if i in ELIG_EXTRA and not o["eligibility"]: o["eligibility"]=ELIG_EXTRA[i]
    if i in FREE_AND_PAID: o["free"]=False; o["flags"].append(FREE_AND_PAID[i])
    if not o["blurb"]:
        o["blurb"]=clean_blurb(guide_context(g,r["url"]),o["name"]) if r["url"] else ""
for rid,o in res.items():
    # Wales-only orgs listed in E&W Wales section: drop england
    if all(rows[i]["guide"]=="Wales 2024" or {x.strip() for x in rows[i]["all_sections"].split(";") if x.strip()}=={"Wales (devolved/other)"} for i in o["rows"]) and not (host(o["url"]) in UK_ALL):
        o["nations"].discard("england")
    in_wales_ctx=any(rows[i]["guide"]=="Wales 2024" or "Wales (devolved" in rows[i]["all_sections"] for i in o["rows"])
    if in_wales_ctx and (WALES_LOCAL.search(o["name"]) or o["id"] in WALES_ONLY_IDS) and host(o["url"]) not in UK_ALL:
        o["nations"]={"wales"}
    if host(o["url"]).endswith(".scot") or host(o["url"]).endswith(".wales") or host(o["url"]).endswith(".cymru"):
        o["nations"]={ "scotland"} if host(o["url"]).endswith(".scot") else {"wales"}
    if o["id"] in ("pb-household-support-fund","pb-cafcass"): o["nations"]={"england"}
    if any(i in TIER_A_NATIONAL for i in o["rows"]): o["tier"]="A"; o["national"]=True
    else: o["national"]=False
    if not o["topics"]: o["topics"]=["general"]
    if not o["eligibility"]:
        for k,v in LOCAL.items():
            if k in o["name"]: o["eligibility"]="Local service — "+v; break
    if UNI.search(o["name"]) and not o["eligibility"]:
        o["eligibility"]="Student law clinic — capacity and areas of law vary; often term-time only"
    if o["name"].startswith("Citizens Advice ") and o["name"]!="Citizens Advice" and not o["eligibility"] and "wales" in o["nations"] and "england" not in o["nations"]:
        o["eligibility"]="Local Citizens Advice in Wales — national Advicelink Cymru line 0800 702 2020"
    if o["id"] in BLURB: o["blurb"]=BLURB[o["id"]]
    if not o["blurb"]:
        labs=[TLABEL[t] for t in o["topics"] if t in TLABEL and t not in("general","pro_bono")][:3]
        about=(" for "+join_and(labs)) if labs else ""
        nm=o["name"]
        if re.search(r"Ombudsman|Adjudicat|Appeals$|Complaints Commission",nm): o["blurb"]="Free, independent complaints scheme"+about+" — usually after you have complained to the business or body first."
        elif re.search(r"Citizens Advice ",nm): o["blurb"]="Local Citizens Advice: free, confidential advice on benefits, debt, housing, work, consumer and family problems."
        elif UNI.search(nm): o["blurb"]="Free legal advice clinic run by law students supervised by qualified lawyers"+(", mainly"+about if about else "")+"."
        elif re.search(r"Law Centre",nm): o["blurb"]="Free legal advice and representation from a not-for-profit law centre"+(", including"+about[4:] if about else "")+"."
        elif re.search(r"Commissioner",nm): o["blurb"]="Independent commissioner who protects rights and can investigate concerns"+about+"."
        elif nm.startswith(("GOV.UK","mygov.scot","Welsh Government","Scottish Government","law.gov.wales")): o["blurb"]="Official government information"+about+"."
        elif re.search(r"Helpline|Line$",nm): o["blurb"]="Free, confidential helpline"+about+"."
        else: o["blurb"]="Free support and information"+about+"."
    o["nations"]=[n for n in ["england","wales","scotland","northern_ireland"] if n in o["nations"]]
    o["topics"]=[t for t in o["topics"]]
json.dump(dict(skipped=skipped,resources=list(res.values())),open("dataset-draft.json","w"),indent=1,ensure_ascii=False)
print(len(res),"resources;",len(skipped),"skipped")
print(collections.Counter(o["tier"] for o in res.values()))
print(collections.Counter(o["urlStatus"] for o in res.values()))

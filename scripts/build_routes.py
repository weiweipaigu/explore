#!/usr/bin/env python3
"""Build a clean Pages artifact from public routes. Standard library only."""
import argparse
import base64
import html
import json
import re
import shutil
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "https://explore.weiweipaigu.com"
FIELDS = "id,title,event_type,additional_event_types,route_group_key,region,location,cover_image_path,min_age,max_age,age_note,transport_types,transport_info,duration_minutes,difficulty,suitable_months,ecology_tags,short_description,description,updated_at"
TYPES = {"family_day":"日間親子活動","night":"夜間觀察活動","adult":"大人活動","special":"社群特別活動"}
TRANSPORT = {"mrt":"捷運","bus":"公車","train":"火車","car":"自行開車","walk":"步行","other":"其他"}
DIFFICULTY = {"low":"低","medium":"中","high":"高"}
def esc(value):
    return html.escape(str(value if value is not None else ""), quote=True)
def paragraph(value):
    return esc(value).replace("\\n", "\n")
def config(source):
    base = re.search(r'const SUPABASE_URL="([^"]+)"', source).group(1)
    key = re.search(r'const SUPABASE_ANON_KEY="([^"]+)"', source).group(1)
    if base != "https://aexhjnpskprtvpqbxriy.supabase.co":
        raise ValueError("Unexpected API host")
    payload = key.split(".")[1]
    claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    if claims.get("role") != "anon":
        raise ValueError("Only the existing public anon key is accepted")
    return base, key
def fetch_routes(base, key):
    rows = []
    offset = 0
    total = None
    while True:
        query = urllib.parse.urlencode({"select":FIELDS,"is_published":"eq.true","order":"sort_order.asc,id.asc","limit":100,"offset":offset})
        req = urllib.request.Request(base+"/rest/v1/routes?"+query, headers={"apikey":key,"Authorization":"Bearer "+key,"Prefer":"count=exact","Accept":"application/json"})
        with urllib.request.urlopen(req, timeout=30) as response:
            count = response.headers.get("Content-Range","").split("/")[-1]
            if not count.isdigit():
                raise ValueError("Missing exact route count")
            if total is None:
                total = int(count)
            elif total != int(count):
                raise ValueError("Route count changed during fetch; retry")
            batch = json.load(response)
        if not isinstance(batch,list) or len(batch)>100:
            raise ValueError("Invalid API response")
        rows.extend(batch)
        offset += len(batch)
        if offset == total:
            return rows
        if not batch or offset>total or offset>10000:
            raise ValueError("Incomplete route response")
def validate(rows):
    if not isinstance(rows,list):
        raise ValueError("Expected route array")
    seen=set()
    for row in rows:
        if not isinstance(row,dict) or type(row.get("id")) is not int or row["id"]<=0 or row["id"] in seen:
            raise ValueError("Invalid or duplicate route ID")
        if not isinstance(row.get("title"),str) or not row["title"].strip():
            raise ValueError("Missing title")
        if row.get("is_published",True) is not True:
            raise ValueError("Non-public route")
        seen.add(row["id"])
    return rows
def image_url(base,row):
    path=row.get("cover_image_path")
    if not path:
        return ""
    if not isinstance(path,str) or not re.fullmatch(r"[A-Za-z0-9_/-]+\.(webp|png|jpg|jpeg)",path,re.I) or any(not p for p in path.split("/")):
        raise ValueError("Invalid cover path")
    return base+"/storage/v1/object/public/route-images/"+urllib.parse.quote(path,safe="/")
def related_routes(row, rows):
    """Rank only published routes with genuine shared attributes."""
    def score(other):
        region = row.get("region")
        same_region = bool(region and region == other.get("region"))
        city = re.split(r"[|｜]", region or "", maxsplit=1)[0].strip()
        other_city = re.split(r"[|｜]", other.get("region") or "", maxsplit=1)[0].strip()
        same_city = bool(city and city == other_city)
        kind = row.get("event_type")
        same_kind = bool(kind and kind == other.get("event_type"))
        tags = set(row.get("ecology_tags") or []) & set(other.get("ecology_tags") or [])
        return (5 * same_region + 2 * same_city + 3 * same_kind + min(len(tags), 4), len(tags))
    candidates = [other for other in rows if other["id"] != row["id"] and score(other)[0] > 0]
    return sorted(candidates, key=lambda other: (-score(other)[0], -score(other)[1], other["id"]))[:3]

def group_key(row):
    key=row.get("route_group_key") or ""
    return key if re.fullmatch(r"route-[1-9][0-9]*",key) else f'route-{row["id"]}'
def group_variants(row,rows):
    return [r for r in rows if group_key(r)==group_key(row)]
def suitable_types(row):
    return list(dict.fromkeys(k for k in [row.get("event_type"),*(row.get("additional_event_types") or [])] if k in TYPES))
def group_signature(row,rows):
    variants=sorted(group_variants(row,rows),key=lambda r:r["id"])
    return json.dumps([[v["id"],v.get("event_type"),sorted(suitable_types(v)),v.get("updated_at") or ""] for v in variants],ensure_ascii=False,separators=(",",":"))
def render(row,base,nav,rows,footer):
    rid=row["id"]
    url=f"{ORIGIN}/routes/{rid}/"
    kind=TYPES.get(row.get("event_type"),"自然探索")
    title=f'{row["title"]}｜{kind}｜瑋瑋老師'
    desc=re.sub(r"\\n|\s+"," ",row.get("short_description") or row.get("description") or row["title"]).strip()[:160]
    image=image_url(base,row)
    low,high=row.get("min_age"),row.get("max_age")
    age=f"{low}–{high} 歲" if low is not None and high is not None else f"{low} 歲以上" if low is not None else f"{high} 歲以下" if high is not None else "不限年齡・可自主參與" if row.get("event_type")=="adult" else "未設定"
    if row.get("age_note"):
        age+="｜"+row["age_note"]
    months=sorted(set(row.get("suitable_months") or []))
    facts=[("適合年齡",age),("活動時間",f'{row["duration_minutes"]} 分鐘' if row.get("duration_minutes") else "未設定"),("體能難度",DIFFICULTY.get(row.get("difficulty"),"未設定")),("交通方式","、".join(TRANSPORT.get(t,t) for t in row.get("transport_types") or []) or "未設定"),("適合月份","全年" if months==list(range(1,13)) else "、".join(map(str,months))+" 月" if months else "未設定")]
    data=json.dumps({"@context":"https://schema.org","@type":"WebPage","name":title,"description":desc,"url":url,"isPartOf":{"@type":"WebSite","name":"瑋瑋老師的撒野記事錄","url":"https://www.weiweipaigu.com/"}},ensure_ascii=False,separators=(",",":")).replace("<","\\u003c")
    breadcrumb=json.dumps({"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,"name":"首頁","item":"https://www.weiweipaigu.com/"},{"@type":"ListItem","position":2,"name":"探索路線","item":ORIGIN+"/"},{"@type":"ListItem","position":3,"name":row["title"],"item":url}]},ensure_ascii=False,separators=(",",":")).replace("<","\\u003c")
    cover=f'<div class="cover"><img src="{esc(image)}" alt="{esc(row["title"])}" decoding="async" fetchpriority="high"></div>' if image else ""
    og=f'<meta property="og:image" content="{esc(image)}">' if image else ""
    details="".join(f"<div><dt>{esc(k)}</dt><dd>{esc(v)}</dd></div>" for k,v in facts)
    tags="".join(f'<span class="tag">{esc(t)}</span>' for t in row.get("ecology_tags") or [])
    description = next((value for value in (row.get("description"), row.get("short_description")) if value and str(value).strip()), "")
    long=f'<p class="desc route-description">{paragraph(description)}</p>' if description else ""
    variants = group_variants(row,rows)
    options = "".join(f'<a class="variant-link" href="/routes/{v["id"]}/"'+(' aria-current="page"' if v["id"]==rid else '')+f'>{esc(TYPES.get(v.get("event_type"),v["title"]))}</a>' for v in variants)
    variant_nav=f'<nav class="variant-nav" aria-label="選擇活動類型">{options}</nav>' if len(variants)>1 else ""
    actual={v.get("event_type") for v in variants}
    extra=list(dict.fromkeys(k for v in variants for k in suitable_types(v) if k not in actual))
    suitability=f'<p class="suitability-note"><b>亦適合：</b>{esc("、".join(TYPES[k] for k in extra))}。其他活動類型的適齡、時間與收費以個別場次為準。</p>' if extra else ""
    related = related_routes(row, [r for r in rows if r["id"] not in {v["id"] for v in variants}])
    cards = "".join(f'<li><a href="/routes/{other["id"]}/">{esc(other["title"])}</a><br><small>{esc(other.get("region"))}｜{esc(TYPES.get(other.get("event_type"), "自然探索"))}</small></li>' for other in related)
    recommendations = f'<section class="card body route-sessions"><h2>探索其他相關路線</h2><p>依地區、活動類型及生態主題推薦，是否開課請以行事曆為準。</p><ul>{cards}</ul><p><a href="/">瀏覽全部路線 →</a></p></section>' if cards else ""
    return f'''<!doctype html><html lang="zh-Hant" data-ww-theme-page><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{esc(title)}</title><meta name="description" content="{esc(desc)}"><meta name="robots" content="index, follow"><link rel="canonical" href="{url}"><meta property="og:type" content="website"><meta property="og:title" content="{esc(title)}"><meta property="og:description" content="{esc(desc)}"><meta property="og:url" content="{url}">{og}<script type="application/ld+json">{data}</script><script type="application/ld+json">{breadcrumb}</script><link rel="icon" type="image/png" href="https://www.weiweipaigu.com/assets/07_Logo/favicon.png"><link rel="stylesheet" href="/routes/route.css"><link rel="stylesheet" href="https://www.weiweipaigu.com/shared/brand-v1.css"><link rel="stylesheet" href="/explore-theme.css?v=33"><script src="https://www.weiweipaigu.com/shared/brand-v1.js" defer></script><script defer src="/routes/sessions.js"></script></head><body data-route-id="{rid}">{nav}<main class="wrap route-page"><p class="muted"><a href="https://www.weiweipaigu.com/">首頁</a> / <a href="/">探索路線</a> / {esc(row["title"])}</p><article id="route-content" class="card">{cover}<div class="body"><p class="muted">{esc(row.get("region"))}｜{esc(kind)}</p><h1>{esc(row["title"])}</h1>{variant_nav}{suitability}<dl class="route-facts">{details}</dl><h2>生態探索重點</h2><div>{tags}</div>{long}<h2>交通與集合資訊</h2><p class="desc">{paragraph(row.get("transport_info") or "請參考活動場次公告。")}</p><p class="muted">{esc(row.get("location"))}</p></div></article><section class="card body route-sessions"><h2>近期活動場次</h2><p id="status" role="status">正在讀取公開活動資訊。</p><div id="sessions"></div><p><a href="https://calendar.weiweipaigu.com/">查看完整活動行事曆 →</a></p><p>想了解其他探索方式？<a href="/">瀏覽全部路線</a> 或 <a href="https://about.weiweipaigu.com/#contact">洽詢包團與課程</a>。</p><noscript>請開啟 JavaScript 查看即時場次，或直接前往活動行事曆。</noscript></section>{recommendations}<footer><a href="/">返回全部路線</a> · <a href="https://about.weiweipaigu.com/">認識瑋瑋老師</a></footer></main>{footer}</body></html>'''
def build(rows,source,base,out):
    validate(rows)
    nav=re.search(r'<header class="ww-header"[^>]*>[\s\S]*?</header>',source).group(0)
    footer=re.search(r'<footer class="ww-footer"[^>]*>[\s\S]*?</footer>',source).group(0)
    ids=[str(r["id"]) for r in rows]
    # The listing is the primary navigation. Keep old SEO URLs generated for existing links.
    index=source
    collection=json.dumps({"@context":"https://schema.org","@type":"CollectionPage","name":"台北親子生態步道與自然探索路線","url":ORIGIN+"/","mainEntity":{"@type":"ItemList","itemListElement":[{"@type":"ListItem","position":i,"name":r["title"],"url":f'{ORIGIN}/routes/{r["id"]}/'} for i,r in enumerate(rows,1)]}},ensure_ascii=False,separators=(",",":")).replace("<","\\u003c")
    index=index.replace("</head>",'<script type="application/ld+json">'+collection+'</script></head>',1)
    pages={str(r["id"]):render(r,base,nav,rows,footer) for r in rows}
    sitemap='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+"".join(f"  <url><loc>{ORIGIN}{p}</loc></url>\n" for p in ["/"]+[f"/routes/{i}/" for i in ids])+"</urlset>\n"
    # Only a dedicated artifact directory; never delete repository sources.
    if out.exists():
        raise ValueError("Output directory already exists; use a fresh directory")
    out.mkdir(parents=True)
    (out/"routes").mkdir()
    for name in ("CNAME","robots.txt","routes/route.css","routes/sessions.js","routes/groups.json","explore-theme.css","explore-theme.js"):
        shutil.copyfile(ROOT/name,out/name)
    (out/".nojekyll").touch()
    (out/"index.html").write_text(index,encoding="utf-8")
    (out/"sitemap.xml").write_text(sitemap,encoding="utf-8")
    (out/"routes"/"published.json").write_text(json.dumps({"ids":ids,"signatures":{str(r["id"]):group_signature(r,rows) for r in rows}},separators=(",",":")),encoding="utf-8")
    for rid,page in pages.items():
        folder=out/"routes"/rid
        folder.mkdir()
        (folder/"index.html").write_text(page,encoding="utf-8")
    print(f"Generated {len(pages)} public route pages")
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",required=True,type=Path)
    parser.add_argument("--fixture",type=Path,help="Local test only; never use for deployment")
    args=parser.parse_args()
    source=(ROOT/"index.html").read_text(encoding="utf-8")
    base,key=config(source)
    rows=json.loads(args.fixture.read_text(encoding="utf-8")) if args.fixture else fetch_routes(base,key)
    build(rows,source,base,args.output.resolve())
if __name__=="__main__":
    main()

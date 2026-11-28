#!/usr/bin/env python3
"""في لحظة — جلب الأخبار من مصادر RSS وتوليد data/news.json
يعمل بمكتبات بايثون القياسية فقط، ويشغّله GitHub Actions كل 30 دقيقة.
"""
import json, re, sys, html, os, subprocess
from datetime import datetime, timezone
from urllib.request import Request, urlopen
from urllib.parse import urlsplit, urlunsplit, quote
from urllib.error import URLError
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCES = os.path.join(ROOT, "scripts", "sources.json")
OUT = os.path.join(ROOT, "data", "news.json")
MAX_ITEMS = 150
TIMEOUT = 20

def clean(txt):
    if not txt:
        return ""
    txt = re.sub(r"<[^>]+>", " ", txt)
    txt = html.unescape(txt)
    return re.sub(r"\s+", " ", txt).strip()

def parse_date(raw):
    if not raw:
        return None
    raw = raw.strip()
    for fmt in ("%a, %d %b %Y %H:%M:%S %z", "%a, %d %b %Y %H:%M:%S %Z",
                "%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%dT%H:%M:%SZ"):
        try:
            dt = datetime.strptime(raw.replace("GMT", "+0000"), fmt.replace(" %Z", " %z"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return int(dt.timestamp() * 1000)
        except ValueError:
            continue
    return None

def find_image(item, ns):
    for tag in ("{http://search.yahoo.com/mrss/}content", "{http://search.yahoo.com/mrss/}thumbnail"):
        el = item.find(tag)
        if el is not None and el.get("url"):
            return el.get("url")
    enc = item.find("enclosure")
    if enc is not None and enc.get("url", "").startswith("http"):
        return enc.get("url")
    return None

def fetch_feed(src):
    parts = urlsplit(src["url"])
    url = urlunsplit((parts.scheme, parts.netloc, quote(parts.path), quote(parts.query, safe="=&%"), parts.fragment))
    req = Request(url, headers={"User-Agent": "Mozilla/5.0 (FiLahza News Bot)"})
    with urlopen(req, timeout=TIMEOUT) as r:
        raw = r.read()
    root = ET.fromstring(raw)
    out = []
    # RSS 2.0
    for item in root.iter("item"):
        title = clean(item.findtext("title"))
        link = (item.findtext("link") or "").strip()
        if not title or not link:
            continue
        pub = parse_date(item.findtext("pubDate") or item.findtext("{http://purl.org/dc/elements/1.1/}date"))
        out.append({
            "title": title,
            "link": link,
            "source": src["name"],
            "category": src["category"],
            "published": pub or int(datetime.now(timezone.utc).timestamp() * 1000),
            "summary": clean(item.findtext("description"))[:260],
            "image": find_image(item, None),
        })
    # Atom
    ns = {"a": "http://www.w3.org/2005/Atom"}
    for entry in root.findall("a:entry", ns):
        title = clean(entry.findtext("a:title", default="", namespaces=ns))
        link_el = entry.find("a:link[@rel='alternate']", ns) or entry.find("a:link", ns)
        link = link_el.get("href", "") if link_el is not None else ""
        if not title or not link:
            continue
        pub = parse_date(entry.findtext("a:published", default="", namespaces=ns) or entry.findtext("a:updated", default="", namespaces=ns))
        out.append({
            "title": title,
            "link": link,
            "source": src["name"],
            "category": src["category"],
            "published": pub or int(datetime.now(timezone.utc).timestamp() * 1000),
            "summary": clean(entry.findtext("a:summary", default="", namespaces=ns))[:260],
            "image": None,
        })
    return out

LIVE_CHANNELS = [
    ("الجزيرة", "UCfiwzLy-8yKzIbsmZTzxDgw"),
    ("العربية", "UCahpxixMCwoANAftn6IxkTg"),
    ("سكاي نيوز عربية", "UCIJXOvggjKtCagMfxvcCzAA"),
    ("الحدث", "UCrj5BGAhtWxDfqbza9T9hqA"),
    ("الجزيرة مباشر", "UCCv1Pd24oPErw5S7zJWltnQ"),
]

def ensure_ytdlp():
    try:
        import yt_dlp  # noqa
        return True
    except ImportError:
        try:
            subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", "--user", "yt-dlp"],
                           timeout=180, capture_output=True)
            import yt_dlp  # noqa
            return True
        except Exception:
            return False

def resolve_live_ids(old_live):
    """يحدد فيديو البث المباشر الحالي لكل قناة عبر yt-dlp.
    حتى لو يوتيوب حجب بيانات الفيديو (bot wall)، الـ ID بيظهر في رسالة الخطأ.
    عند الفشل الكامل نحتفظ بالـ ID السابق."""
    live = {}
    if not ensure_ytdlp():
        print("[live] yt-dlp غير متاح، الاحتفاظ بالمعرفات السابقة", file=sys.stderr)
        return old_live
    for name, ch in LIVE_CHANNELS:
        vid = None
        try:
            p = subprocess.run(
                [sys.executable, "-m", "yt_dlp", "--no-plugin-dirs", "--no-warnings",
                 "--get-id", "--get-title", "--socket-timeout", "25",
                 f"https://www.youtube.com/channel/{ch}/live"],
                timeout=90, capture_output=True, text=True)
            lines = [l.strip() for l in p.stdout.splitlines() if l.strip()]
            for l in lines:
                if re.fullmatch(r"[a-zA-Z0-9_-]{11}", l):
                    vid = l
            if not vid:
                m = re.search(r"\[youtube\]\s+([a-zA-Z0-9_-]{11})\s*:", p.stderr or "")
                if m:
                    vid = m.group(1)
        except Exception as e:
            print(f"[live] {name}: {e}", file=sys.stderr)
        if vid:
            live[ch] = {"name": name, "videoId": vid}
            print(f"[live] {name}: {vid}")
        elif ch in old_live:
            live[ch] = old_live[ch]
            print(f"[live] {name}: فشل التحديد، الاحتفاظ بـ {old_live[ch].get('videoId')}")
        else:
            print(f"[live] {name}: لا يوجد بث حاليًا", file=sys.stderr)
    return live

def main():
    with open(SOURCES, encoding="utf-8") as f:
        sources = json.load(f)

    old_items = []
    if os.path.exists(OUT):
        try:
            with open(OUT, encoding="utf-8") as f:
                old_items = json.load(f).get("items", [])
        except Exception:
            old_items = []

    items, failed = [], []
    for src in sources:
        try:
            got = fetch_feed(src)
            print(f"[ok] {src['name']}: {len(got)} خبر")
            items.extend(got)
        except Exception as e:
            print(f"[fail] {src['name']}: {e}", file=sys.stderr)
            failed.append(src["name"])

    # لو مصدر فشل، نحتفظ بأخباره القديمة
    if failed and old_items:
        items.extend([i for i in old_items if i.get("source") in failed])

    seen, uniq = set(), []
    for it in sorted(items, key=lambda x: x.get("published") or 0, reverse=True):
        key = it["link"] or it["title"]
        if key in seen:
            continue
        seen.add(key)
        uniq.append(it)
        if len(uniq) >= MAX_ITEMS:
            break

    old_live = {}
    try:
        with open(OUT, encoding="utf-8") as f:
            old_live = json.load(f).get("live", {})
    except Exception:
        pass
    live = resolve_live_ids(old_live)

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"updated": datetime.now(timezone.utc).isoformat(), "items": uniq, "live": live},
                  f, ensure_ascii=False, indent=1)
    print(f"تم توليد {OUT}: {len(uniq)} خبر")

if __name__ == "__main__":
    main()

"""Check the static GitHub Pages output without contacting external services."""
import json
import re
from collections import defaultdict
from html import unescape
from pathlib import Path
from urllib.parse import unquote, urlsplit
from xml.etree import ElementTree

DIST = Path(__file__).resolve().parent.parent / "dist"
files = {"/" + f.relative_to(DIST).as_posix() for f in DIST.rglob("*") if f.is_file()}
pages = {f.removesuffix("/index.html") or "/": f for f in files if f.endswith("/index.html")}
pages["/404.html"] = "/404.html"
errors = []


def check(ok, message):
    if not ok:
        errors.append(message)


def local_path(url):
    return unquote(urlsplit(unescape(url)).path).rstrip("/") or "/"


def html(path):
    return (DIST / pages[path][1:]).read_text(encoding="utf8")


# Check case-sensitive paths even when running on Windows.
listing = defaultdict(dict)
for path in sorted(pages):
    text = html(path)
    targets = re.findall(r' (?:href|src|data-url)="(/[^"]*)"', text)
    for target in set(targets):
        dest = local_path(target)
        check(dest in files or dest in pages, f"{path} -> {dest} missing")
    if path == "/zh" or path.startswith("/zh/"):
        check('location.replace(' in text and any(local_path(t) == (path[3:] or "/") for t in targets),
              f"{path} legacy redirect broken")
        continue
    if 'http-equiv="refresh"' in text:
        continue
    en = path == "/en" or path.startswith("/en/")
    locale, og = ("en", "en_US") if en else ("zh", "zh_CN")
    check(f'<html lang="{locale}"' in text and f'content="{og}" property="og:locale"' in text,
          f"{path} wrong locale")
    check('href="#waline"' not in text and "waline.example.com" not in text and "[Your " not in text,
          f"{path} contains template content")
    switch = re.search(r'href="([^"]+)" id="language-switch-btn"', text)
    expected = (path[3:] or "/") if en else "/en" + ("" if path in ("/", "/404.html") else path)
    check(switch and local_path(switch[1]) == expected, f"{path} wrong language switch")
    if not en and path != "/404.html" and 'content="noindex,follow"' not in text:
        check(("/zh" + path).rstrip("/") in pages, f"{path} has no legacy redirect")
    if 'id="post-sort"' in text:
        base, mode, number = re.fullmatch(
            r"((?:/en)?/(?:blog|tags)/[^/]+)(?:/(date-desc|date-asc|title-desc))?(?:/(\d+))?", path
        ).groups()
        rows = re.findall(r' data-title="[^"]*" data-date="([^"]+)"[^>]*>\s*<a [^>]*href="([^"]+)"', text)
        listing[base, mode][int(number or 1)] = rows
        check(len(re.findall(r'<option [^>]+data-url=', text)) == 4, f"{path} sort options missing")

for (base, mode), group in listing.items():
    ordered = [row for n in sorted(group) for row in group[n]]
    ref = [row for rows in listing[base, None].values() for row in rows]
    check(sorted(ordered) == sorted(ref), f"{base} {mode} missing posts")
    if mode in ("date-desc", "date-asc"):
        dates = [date for date, _ in ordered]
        check(dates == sorted(dates, reverse=mode == "date-desc"), f"{base} {mode} out of order")

rss = ElementTree.parse(DIST / "rss.xml")
items = rss.findall("channel/item")
feeds = [local_path(item.findtext("link")) for item in items]
all_posts = [local_path(link) for rows in listing["/blog/all", None].values() for _, link in rows]
check(feeds and sorted(feeds) == sorted(all_posts), "RSS and Chinese article list differ")
check(feeds == [local_path(link) for _, rows in sorted(listing["/blog/all", "date-desc"].items())
                for _, link in rows], "RSS order differs from date sort")
pictures = 0
for item, path in zip(items, feeds):
    body = item.findtext("{http://purl.org/rss/1.0/modules/content/}encoded", "")
    urls = re.findall(r'<img [^>]*src="([^"]+)"', body)
    pictures += len(urls)
    urls.extend(el.get("src", "") for el in item.findall("{http://www.w3.org/TR/html4/}img"))
    urls.extend(el.get("url", "") for el in item.findall("enclosure"))
    for url in urls:
        check(url.startswith("https://") and local_path(url) in files, f"RSS {path} invalid image {url}")

index = json.loads((DIST / "pagefind/pagefind-entry.json").read_text(encoding="utf8"))
for lang in ("zh", "en"):
    check(index["languages"].get(lang, {}).get("page_count", 0) > 0, f"Search index missing for {lang}")
if errors:
    raise SystemExit("\n".join(errors[:20]) + f"\n{len(errors)} errors")
print(f"Checked {len(pages)} HTML files, {len(items)} RSS posts and {pictures} inline images.")

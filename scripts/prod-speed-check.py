"""Prints download sizes, compression and caching for the live home screen. Reads only."""
import json, re, subprocess

SITE, API, LOCATION = "https://broandbro.in", "https://migrate-prod-api.broandbro.in", 2

def get(url):
    head = "/tmp/head"
    out = subprocess.run(["curl", "-sS", "--max-time", "60", "-H", "Accept-Encoding: gzip, br", "-H", "Origin: https://broandbro.in", "-D", head, "-o", "/tmp/body",
                          "-w", "%{http_code} %{size_download} %{time_starttransfer} %{time_total} %{http_version}", url], capture_output=True, text=True).stdout.split()
    headers = {k.lower(): v.strip() for k, _, v in (l.partition(":") for l in open(head, errors="ignore")) if v}
    return int(out[0]), int(out[1]), float(out[2]), float(out[3]), out[4], headers

def show(name, url):
    code, size, first, total, http, h = get(url)
    print(f"{name:<22} {code} {size/1024:9.0f} KB  first byte {first:.2f}s  done {total:.2f}s  HTTP/{http}  encoding={h.get('content-encoding','-')}  cache={h.get('cache-control','-')}")
    return size

def text(url):
    return subprocess.run(["curl", "-sS", "--compressed", "--max-time", "60", url], capture_output=True, text=True).stdout

html = text(SITE + "/")
show("index.html", SITE + "/")
for path in sorted(set(re.findall(r'(?:src|href)="(/assets/[^"]+)"', html))):
    show(path.rsplit("/", 1)[1][:22], SITE + path)
show("locations", f"{API}/api/locations/public")
show("menu", f"{API}/menu?locationId={LOCATION}")
menu = json.loads(text(f"{API}/menu?locationId={LOCATION}"))
items = menu if isinstance(menu, list) else menu.get("content") or menu.get("items") or []
photos = list(dict.fromkeys(i["imageUrl"] for i in items if i.get("imageUrl")))
categories = list(dict.fromkeys(i["category"]["imageUrl"] for i in items if (i.get("category") or {}).get("imageUrl")))

def small(url, width):
    m = re.match(r"^(https://[^/]+/(?:locations/menu-images|categories)/(?!.*/motion/).+)\.(?:png|jpe?g)$", url)
    return f"{m[1]}.w{width}.jpg" if m else None

print(f"{len(items)} items, {len(photos)} menu photos, {len(categories)} category photos")
for name, urls, width in (("menu photos", photos, 480), ("category photos", categories, 240)):
    full = [get(u) for u in urls[:12]]
    if full: print(f"{name}: full size, average of {len(full)}: {sum(x[1] for x in full)/len(full)/1024:.0f} KB in {sum(x[3] for x in full)/len(full):.2f}s, cache={full[0][5].get('cache-control','-')}")
    made = [get(small(u, width)) for u in urls if small(u, width)]
    ok = [x for x in made if x[0] == 200]
    print(f"{name}: small copies ready {len(ok)}/{len(urls)}" + (f", average {sum(x[1] for x in ok)/len(ok)/1024:.0f} KB in {sum(x[3] for x in ok)/len(ok):.2f}s, cache={ok[0][5].get('cache-control','-')}" if ok else ""))

#!/usr/bin/env python3
"""Download one freely licensed photograph per political figure from Wikimedia Commons.

Run from the repo root:  python3 tools/fetch_people.py
Reads people.js (the PEOPLE list with a `wiki` article title for each) and writes
figures/people/<id>.jpg and figures/people/credits.json. Only public domain and
Creative Commons BY / BY-SA / CC0 files are accepted. A person with no acceptable
file is skipped and the site shows a name plate. It reuses the lookup helpers in
fetch_figures.py, which batch requests to stay inside Wikimedia's rate limit.
"""
import io, json, os, re, sys, time
sys.path.insert(0, os.path.dirname(__file__))
import fetch_figures as ff
from PIL import Image, ImageOps

OUT = "figures/people"


def people_from_site_data():
    """Pull (id, wiki) pairs out of people.js without running it."""
    src = open("people.js", encoding="utf-8").read()
    pairs = {}
    for m in re.finditer(r"id: '([^']+)'.*?wiki: (?:'((?:[^'\\]|\\.)*)'|\"([^\"]*)\")", src):
        pairs[m.group(1)] = (m.group(2) or m.group(3)).replace("\\'", "'")
    return pairs


def main():
    os.makedirs(OUT, exist_ok=True)
    only = set(sys.argv[1:])
    try:
        credits = json.load(open(f"{OUT}/credits.json"))
    except FileNotFoundError:
        credits = {}
    wanted = people_from_site_data()
    todo = {k: t for k, t in wanted.items()
            if (not only or k in only) and (only or k not in credits or not os.path.exists(f"{OUT}/{k}.jpg"))}
    if not todo:
        print("Nothing to do"); return
    leads = ff.lead_files(sorted(set(todo.values())))
    files = {k: leads.get(t) for k, t in todo.items()}
    info = ff.file_info(sorted({f for f in files.values() if f}))
    for k, f in files.items():
        path = f"{OUT}/{k}.jpg"
        reason = None
        if not f:
            reason = "no lead image"
        elif f not in info:
            reason = f"{f} is not on Commons (likely non free)"
        else:
            meta = info[f].get("extmetadata", {})
            lic = ff.strip(meta.get("LicenseShortName", {}).get("value"))
            if not ff.ok_license(lic):
                reason = f"licence '{lic}' not accepted"
        if reason:
            print(f"SKIP {k}: {reason}", flush=True)
            credits.pop(k, None)
            if os.path.exists(path):
                os.remove(path)  # never keep an image we cannot credit
            continue
        try:
            if not os.path.exists(path):
                img = Image.open(io.BytesIO(ff.get(info[f]["thumburl"]))).convert("RGB")
                img = ImageOps.fit(img, (400, 500), Image.LANCZOS, centering=(0.5, 0.25))
                img.save(path, "JPEG", quality=80, optimize=True)
                time.sleep(2.5)
            credits[k] = {"file": f, "license": lic,
                          "author": ff.clean_author(ff.strip(meta.get("Artist", {}).get("value"))),
                          "source": info[f].get("descriptionurl", "")}
            json.dump(credits, open(f"{OUT}/credits.json", "w"), indent=1, ensure_ascii=False)
            print(f"OK   {k}: {f} [{lic}]", flush=True)
        except Exception as e:
            print(f"FAIL {k}: {e}", flush=True)
    json.dump(credits, open(f"{OUT}/credits.json", "w"), indent=1, ensure_ascii=False)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Rebuild stations.json: GB/T chargers in Armenia, from sources that publish them openly.

  python3 tools/build_stations.py

Zaryad.am is deliberately NOT read here: its terms prohibit automated extraction without
written consent. If they agree, add a source function that returns the same dicts.
"""
import datetime, json, math, pathlib, re, time, urllib.error, urllib.parse, urllib.request

OUT = pathlib.Path(__file__).resolve().parent.parent / "stations.json"
TODAY = datetime.date.today().isoformat()


def get(url, data=None):
    req = urllib.request.Request(url, data=data, headers={"User-Agent": "gbt-station-list/1.0"})
    for wait in (10, 20, None):
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return r.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            if wait is None or e.code not in (429, 502, 503, 504):
                raise
            time.sleep(wait)   # the free OpenStreetMap server is often briefly busy


def st(op, name, addr, lat, lon, dc=0, ac=0, n_dc=0, n_ac=0, gbt="yes", checked=TODAY, src=""):
    """gbt: yes = GB/T plug listed; adapter = AC through an adapter; likely = company site, GB/T not confirmed"""
    return dict(op=op, name=name, addr=addr or "", lat=round(float(lat), 6), lon=round(float(lon), 6),
                dc=dc, ac=ac, nDc=n_dc, nAc=n_ac, gbt=gbt, checked=checked, src=src)


def evup():
    html = get("https://evup.app/map")
    text = "".join(json.loads('"' + c + '"') for c in
                   re.findall(r'self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)', html))
    at = text.find('"directory":[') + len('"directory":')
    for loc in json.JSONDecoder().raw_decode(text[at:])[0]:
        plugs = [c for s in loc["stations"] for c in s["connectors"] if c["type"].startswith("GB_T")]
        # EVUP's own page shows STANDARD as AC and everything faster as DC
        ac = [c["powerKw"] for c in plugs if c["chargingType"] == "STANDARD"]
        dc = [c["powerKw"] for c in plugs if c["chargingType"] != "STANDARD"]
        if plugs:
            t = loc["text"]["en"]
            yield st("EVUP", t["name"], f'{t["address"]}, {t["city"]}', loc["coordinates"]["latitude"],
                     loc["coordinates"]["longitude"], max(dc, default=0), max(ac, default=0), len(dc), len(ac),
                     src="https://evup.app/map")


def energo():
    for loc in json.loads(get("https://ener-go.am/api/public/map"))["data"]:
        plugs = [c for e in loc["evses"] for c in e["connectors"] if c["standard"].startswith("GBT")]
        dc = [c["max_electric_power"] / 1000 for c in plugs if c["power_type"] == "DC"]
        ac = [c["max_electric_power"] / 1000 for c in plugs if c["power_type"] != "DC"]
        if plugs:
            yield st("EnerGo", loc["name"], loc["address"], loc["coordinates"]["latitude"],
                     loc["coordinates"]["longitude"], max(dc, default=0), max(ac, default=0), len(dc), len(ac),
                     src="https://ener-go.am/en/")


def electro_am():
    base = "https://next.ev-armenia.net"
    for path in sorted(set(re.findall(r"/en/stations/[a-z0-9-]+/", get(base + "/en/stations/")))):
        for block in re.findall(r'application/ld\+json">(.*?)</script>', get(base + path), re.S):
            for g in json.loads(block).get("@graph", []):
                if "EVChargingStation" not in g.get("@type", []):
                    continue
                feats = {a["name"]: a["value"] for a in g["amenityFeature"]}
                native = next((f for f in feats if re.match(r"GB/T \(AC\), \d+ kW", f)), None)
                adapter = any("adapter" in f for f in feats)
                if not (native or adapter):
                    continue
                kw = [float(re.search(r"([\d.]+) kW", f)[1]) for f in feats
                      if f == native or (not native and f.startswith("Type 2"))]
                yield st("Electro Am", g["name"], g["address"].get("streetAddress"), g["geo"]["latitude"],
                         g["geo"]["longitude"], ac=max(kw, default=0), n_ac=1,
                         gbt="yes" if native else "adapter", checked=g.get("dateModified") or "2026-10-31", src=g["url"])
        time.sleep(0.4)


def team_energy():
    """Team Energy's own "Charging Map" ("You can find our charging stations at these points").
    It gives names and positions only: no plugs and no kW."""
    base = "https://teamenergy.am"
    code = [get(base + u) for u in sorted(set(re.findall(r'/js/[\w.-]+\.js', get(base + "/")))) if "vendors" not in u]
    spots = {i: (la, lo) for c in code for i, la, lo in re.findall(r'\{id:"(\d+)",cord:\[([\d.]+),([\d.]+)\]', c)}
    names = {}
    for c in code:
        for m in re.finditer(r'"branch(\d+)":\{"city":"(.*?)","street":"(.*?)","days"', c):
            name, street = (re.sub(r"\s+", " ", re.sub(r"""\\+(["'])""", r"\1", x)).strip() for x in m.groups()[1:])
            if not re.search(r"[\u0531-\u0587\u0400-\u04ff]{4}", name):   # the English version of the page
                names.setdefault(m[1], (name, street))
    for i, (la, lo) in spots.items():
        name, street = names.get(i, ("Team Energy", ""))
        yield st("Team Energy", name, street, la, lo, gbt="likely", src=base + "/en/evcharging")


def company_apps():
    """Stations typed in from the companies' own apps (tools/app_stations.json)."""
    for op, d in json.loads((pathlib.Path(__file__).parent / "app_stations.json").read_text()).items():
        for name, addr, la, lo, dc, ac, n_dc, n_ac, flag, *mix in (d["stations"] if isinstance(d, dict) else []):
            s = st(op, name, addr, la, lo, dc, ac, n_dc, n_ac,
                   checked=d["checked"], src="app")
            if name in d.get("ids", {}):   # "4425:200 3204:60+7" = the company's charger ID and its GB/T kW
                s["ids"] = [c.split(":") for c in d["ids"][name].split()]
            if "speed" in d:   # every GB/T plug is fast (dc) or slow (ac), kW not listed
                s["speed"] = d["speed"]
            if flag:
                s["approx"] = True
            if mix:
                s["mix"] = mix[0]
            yield s


def open_charge_map():
    api = "https://api.github.com/repos/openchargemap/ocm-export/contents/data/AM?ref=main"
    names = {3656: "Amperion", 3870: "Team Energy"}   # 3656 = Sitronics Electro, which became Amperion in Armenia
    places = {"9911": ("Malibu parking", "Yerevan"), "9901": ("Aratashen winery", "Komitas 1/3, Aratashen")}
    for f in json.loads(get(api)):
        d = json.loads(get(f["download_url"]))
        a, c = d["AddressInfo"], d.get("Connections", [])
        dc = [x.get("PowerKW") or 0 for x in c if x.get("ConnectionTypeID") == 1040]
        ac = [x.get("PowerKW") or 0 for x in c if x.get("ConnectionTypeID") in (1038, 1039)]
        if (dc or ac) and d.get("OperatorID") in names:
            name, addr = places.get(a["Title"], (a["Title"], a.get("AddressLine1")))
            yield st(names[d["OperatorID"]], name, addr, a["Latitude"], a["Longitude"],
                     max(dc, default=0), max(ac, default=0), len(dc), len(ac), checked=d["DateLastVerified"][:10],
                     src=f'https://openchargemap.org/site/poi/details/{d["ID"]}')


def osm():
    q = ('[out:json][timeout:60];area["ISO3166-1"="AM"][admin_level=2]->.a;'
         'nwr["amenity"="charging_station"](area.a);out center tags;')
    els = json.loads(get("https://overpass-api.de/api/interpreter", urllib.parse.urlencode({"data": q}).encode()))
    for e in els["elements"]:
        t = e["tags"]
        pos = e.get("center") or e
        who = " ".join(t.get(k, "") for k in ("operator", "brand", "name", "name:en")).lower()
        gb = {k: v for k, v in t.items() if re.fullmatch(r"socket:gb_(ac|dc)", k)}
        link = f'https://www.openstreetmap.org/{e["type"]}/{e["id"]}'
        if gb:
            kw = lambda k: float((re.search(r"[\d.]+", t.get(k + ":output", "")) or [0])[0])
            n = lambda k: int(gb[k]) if gb.get(k, "").isdigit() else int(k in gb)
            yield st(t.get("operator") or t.get("brand") or "Unknown", t.get("name") or "Charging station", "",
                     pos["lat"], pos["lon"], kw("socket:gb_dc"), kw("socket:gb_ac"), n("socket:gb_dc"),
                     n("socket:gb_ac"), gbt="likely", src=link)   # the operator's own list does not show it
        elif not any(k.startswith("socket:") for k in t):
            # the company is known, the plugs are not
            for op, words in (("Team Energy", r"team ?energy|թիմ էներջի"), ("EVAN", r"\bevan\b"), ("EcoCars", r"ecocars")):
                if re.search(words, who):
                    yield st(op, op, "", pos["lat"], pos["lon"], gbt="likely", src=link)
                    break


# Team Energy sites in Kotayk, close to Yerevan, that are slow too
SLOW_KOTAYK = {"Byurakn Restaurant", "Alga Restaurant", "Akunqi Drakht Restaurant", "Khnoci Restaurant",
               "Old Jrvezh Restaurant", "Zov Garden Restaurant", "Avalon restaurant 1", '"Red Group" LLC',
               "Woods Center", "Mer Tun Pandok", 'Abovyan "Team Telecom Armenia"'}


def in_yerevan(s, ring=json.loads((pathlib.Path(__file__).parent / "yerevan.json").read_text())["ring"]):
    hit = False
    for (y1, x1), (y2, x2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > s["lat"]) != (y2 > s["lat"]) and s["lon"] < (x2 - x1) * (s["lat"] - y1) / (y2 - y1) + x1:
            hit = not hit
    return hit


def metres(a, b):
    x = math.radians(b["lon"] - a["lon"]) * math.cos(math.radians((a["lat"] + b["lat"]) / 2))
    return 6371000 * math.hypot(x, math.radians(b["lat"] - a["lat"]))


def main():
    out = []
    for source in (company_apps, evup, energo, electro_am, team_energy, open_charge_map, osm):   # best source first; later duplicates drop
        try:
            found = list(source())
        except urllib.error.URLError as e:
            if source is not osm or not OUT.exists():
                raise
            found = [{k: v for k, v in o.items() if k != "id"} for o in json.loads(OUT.read_text())["stations"]
                     if "openstreetmap.org" in o["src"]]   # they keep their old "checked" date
            print(f"OpenStreetMap unavailable ({e}); kept its entries from the last run")
        assert found, f"{source.__name__} returned nothing: its site probably changed, so stations.json was left alone"
        kept = 0
        for s in found:
            near = {open_charge_map: 25, osm: 150}.get(source, 0)   # operators' own lists are never merged
            # a company's public map never replaces what was read in its own app
            if not any(o["op"] == s["op"] and metres(o, s) < (60 if o["src"] == "app" and source is not company_apps and near < 60 else near)
                       for o in out):
                out.append(s); kept += 1
        print(f"{source.__name__:16} found {len(found):3}  kept {kept}")
    for s in out:
        # every fast Team Energy site in Yerevan is in app_stations.json, so the others there are slow
        if s["op"] == "Team Energy" and s["gbt"] == "likely" and (in_yerevan(s) or s["name"] in SLOW_KOTAYK):
            s["speed"] = "ac"
        s["id"] = re.sub(r"\W+", "-", s["op"].lower()) + f'-{s["lat"]:.5f}-{s["lon"]:.5f}'
    assert len({s["id"] for s in out}) == len(out)
    OUT.write_text(json.dumps({"built": TODAY, "stations": out}, ensure_ascii=False, indent=1))
    print("total", len(out))


main()

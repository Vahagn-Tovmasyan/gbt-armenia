# GB/T Armenia

A small installable web app that shows the nearest GB/T chargers in Armenia, with power and company.
It does not show live availability: check that in the company's own app.

Personal, non-commercial project, not affiliated with any charging company. Details can be out of date.

- `stations.json` is the list the app shows. Rebuild it with `python3 tools/build_stations.py`.
- `tools/app_stations.json` holds stations entered by hand.

Station data: EVAN, iCharge, Team Energy, EVUP, EnerGo, Electro Am, [Open Charge Map](https://openchargemap.org)
and © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL).
Map: [OpenFreeMap](https://openfreemap.org), © OpenMapTiles. Map library: [MapLibre GL JS](https://maplibre.org) (BSD-3-Clause).

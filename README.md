# AIOceanEye dashboard

The browser side of the `maritime-api` repository: alerts, detections on the map, drift with its search areas,
ships and their behaviour, satellite pictures to fetch or upload, and accuracy metrics. React, TypeScript, Vite and
Leaflet.

## Run

Needs Node 22 and maritime-api running on `127.0.0.1:8080`.

```bash
npm install
```

```bash
npm run dev
```

Open <http://localhost:5173> and sign in (see maritime-api's README for the first password). The dev server passes
`/api` and `/ws` on to the API, so the browser only ever talks to one address. For an API elsewhere, such as the one
in Docker: `API_URL=http://127.0.0.1:18080 npm run dev`.

With Docker, maritime-api's `compose.yaml` builds this folder too: the [Dockerfile](Dockerfile) builds the app and
[nginx.conf](nginx.conf) serves it and passes `/api` and `/ws` on.

## Pages

The sidebar opens each page; the address (`#/challenge-1` and so on) keeps it across a reload or a shared link.

| Page | What it shows |
|---|---|
| Dashboard | The map with alerts, detections, ships, new pictures and metrics in tabs beside it (below) |
| Challenge 1 – Maritime Safety | Search and rescue in one view: find a satellite picture (a preset area or the map's view, 20 km at most), the results with people first, drift by hour with a chart of the search area growing, and what to do next with the search plan as KML or GeoJSON |
| Challenge 2 – Intelligence | One ship at a time (`#/challenge-2/<mmsi>`): ships ranked by risk with search by MMSI or name, its track, the satellite picture that saw it or not, speed over time with each kind of finding on its own row, the findings with their reasons and a button to raise an alert, the activity timeline, the evidence, and a written summary to export as a printable report |
| Vessel History | The dashboard opened on Ships |
| Settings | Change your password; admins add and remove users |

A shared report of one picture opens at `#report/<image id>`; a ship's report at `#vessel-report/<mmsi>`.

### Dashboard tabs

| Tab | What it shows |
|---|---|
| Alerts | Hazards, dark vessels and suspicious behaviour as they come in, each with why |
| Detections | Everything found, with a close-up, the reasons, AIS matches and drift |
| Ships | Behaviour worth a second look in AIS, and each ship's past with the pictures that show it or not |
| New image | Satellite pictures from Planetary Computer (radar, optical, thermal) or uploaded |
| Metrics | Confirmed and rejected results by sensor, and time per picture |

## Check

```bash
npx tsc --noEmit
```

```bash
npm run build
```

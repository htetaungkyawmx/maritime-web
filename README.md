# Maritime safety dashboard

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
`/api` and `/ws` on to the API, so the browser only ever talks to one address.

With Docker, maritime-api's `compose.yaml` builds this folder too: the [Dockerfile](Dockerfile) builds the app and
[nginx.conf](nginx.conf) serves it and passes `/api` and `/ws` on.

## Tabs

| Tab | What it shows |
|---|---|
| Alerts | Hazards, dark vessels and suspicious behaviour as they come in, each with why |
| Detections | Everything found, with a close-up, the reasons, AIS matches and drift |
| Ships | Behaviour worth a second look in AIS, and each ship's past with the pictures that show it or not |
| New image | Satellite pictures from Planetary Computer (radar, optical, thermal) or uploaded |
| Metrics | Confirmed and rejected results by sensor, and time per picture |
| Account / Users | Change your password; admins add and remove users |

## Check

```bash
npx tsc --noEmit
```

```bash
npm run build
```

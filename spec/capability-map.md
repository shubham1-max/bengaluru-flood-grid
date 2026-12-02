# Capability Map: Crowdsourced Waterlogging Severity Classification & GIS Risk Mapping

| Module id | Responsibility | Depends on |
|---|---|---|
| `spatial-db` | SpatiaLite schema (`users`, `incidents`, `road_segments`, `terrain_metrics`, `weather_logs`), R-Tree spatial indexing, and repository helpers | — |
| `gis-hydrology` | DEM preprocessing (Planchon-Darboux sink fill, D8 flow, Slope, TWI) and 25m OSM road-segment snapping | `spatial-db` |
| `dl-severity` | Stage-1 binary street relevance filter, Stage-2 CBAM-ResNet50 severity classifier (`L0`–`L3` + continuous $S_{\text{vis}}$), and Grad-CAM heatmap generation | — |
| `ahp-risk-engine` | Open-Meteo precipitation client (rate + 3h accumulation) and Saaty AHP risk fusion ($R$) with segment risk tiering | `spatial-db`, `gis-hydrology`, `dl-severity` |
| `api-ingestion` | FastAPI endpoints for photo/GPS incident submission, timeframe/severity filtering (`1h`/`6h`/`24h`), GeoJSON road risk layer, and BBMP hotspot export | `spatial-db`, `dl-severity`, `ahp-risk-engine` |
| `web-dashboard` | React + Vite + Leaflet.js interactive map, upload flow, Grad-CAM explainability modal, commuter alerts, and BBMP dispatch view | `api-ingestion` |

Build order: `spatial-db`, `dl-severity` → `gis-hydrology` → `ahp-risk-engine` → `api-ingestion` → `web-dashboard`

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'citizen',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS road_segments (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    geom_geojson TEXT NOT NULL,
    min_lon REAL NOT NULL,
    min_lat REAL NOT NULL,
    max_lon REAL NOT NULL,
    max_lat REAL NOT NULL,
    latest_risk_score REAL NOT NULL DEFAULT 0.0,
    latest_risk_level TEXT NOT NULL DEFAULT 'Low',
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE VIRTUAL TABLE IF NOT EXISTS road_segments_rtree USING rtree(
    id,
    min_lon,
    max_lon,
    min_lat,
    max_lat
);

CREATE TABLE IF NOT EXISTS terrain_metrics (
    segment_id TEXT PRIMARY KEY REFERENCES road_segments(id) ON DELETE CASCADE,
    slope_deg REAL NOT NULL DEFAULT 0.0,
    slope_norm REAL NOT NULL DEFAULT 0.0,
    twi_raw REAL NOT NULL DEFAULT 0.0,
    twi_norm REAL NOT NULL DEFAULT 0.0,
    flow_acc REAL NOT NULL DEFAULT 1.0,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS incidents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    segment_id TEXT REFERENCES road_segments(id) ON DELETE SET NULL,
    lat REAL NOT NULL CHECK (lat BETWEEN -90.0 AND 90.0),
    lon REAL NOT NULL CHECK (lon BETWEEN -180.0 AND 180.0),
    image_path TEXT NOT NULL,
    gradcam_path TEXT NOT NULL,
    severity_class TEXT NOT NULL CHECK (severity_class IN ('L0', 'L1', 'L2', 'L3')),
    visual_score REAL NOT NULL CHECK (visual_score BETWEEN 0.0 AND 1.0),
    risk_score REAL NOT NULL CHECK (risk_score BETWEEN 0.0 AND 1.0),
    risk_level TEXT NOT NULL,
    snap_distance_m REAL,
    snapped INTEGER NOT NULL DEFAULT 0 CHECK (snapped IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_incidents_created_at ON incidents(created_at);
CREATE INDEX IF NOT EXISTS idx_incidents_segment_id ON incidents(segment_id);

CREATE TABLE IF NOT EXISTS weather_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lat REAL NOT NULL CHECK (lat BETWEEN -90.0 AND 90.0),
    lon REAL NOT NULL CHECK (lon BETWEEN -180.0 AND 180.0),
    precip_mm_hr REAL NOT NULL DEFAULT 0.0,
    rain_3h_mm REAL NOT NULL DEFAULT 0.0,
    source TEXT NOT NULL DEFAULT 'open-meteo',
    fetched_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

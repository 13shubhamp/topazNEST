-- TopazNEST schema v1 — Phase 1 MVP
-- Coordinates stored as JSON polylines in mm, bottom-left origin

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('operator', 'planner', 'admin')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cutting_profiles (
  material TEXT NOT NULL,
  thickness_mm REAL NOT NULL,
  kerf_mm REAL NOT NULL DEFAULT 0.2,
  spacing_mm REAL NOT NULL DEFAULT 2.0,
  pierce_factor REAL NOT NULL DEFAULT 1.0,
  cut_speed_mm_min REAL NOT NULL DEFAULT 3000,
  PRIMARY KEY (material, thickness_mm)
);

CREATE TABLE IF NOT EXISTS sheets (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('fresh', 'remnant')),
  material TEXT NOT NULL,
  thickness_mm REAL NOT NULL,
  boundary_geometry_json TEXT NOT NULL,
  area_mm2 REAL NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('available', 'reserved', 'consumed', 'scrap')),
  cost_basis REAL,
  created_from_instance_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cutting_instances (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('draft', 'nested', 'approved', 'cut', 'closed')),
  customer_ref TEXT,
  material TEXT NOT NULL,
  thickness_mm REAL NOT NULL,
  sheet_id TEXT,
  nest_result_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (sheet_id) REFERENCES sheets(id)
);

CREATE TABLE IF NOT EXISTS source_files (
  id TEXT PRIMARY KEY,
  instance_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  raw_blob BLOB NOT NULL,
  parsed_at TEXT,
  warnings_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (instance_id) REFERENCES cutting_instances(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS parts (
  id TEXT PRIMARY KEY,
  source_file_id TEXT NOT NULL,
  instance_id TEXT NOT NULL,
  label TEXT NOT NULL,
  geometry_json TEXT NOT NULL,
  qty_requested INTEGER NOT NULL DEFAULT 1,
  qty_placed INTEGER NOT NULL DEFAULT 0,
  allow_rotation INTEGER NOT NULL DEFAULT 1,
  allow_mirror INTEGER NOT NULL DEFAULT 0,
  layer TEXT NOT NULL DEFAULT 'cut' CHECK (layer IN ('cut', 'mark')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (source_file_id) REFERENCES source_files(id) ON DELETE CASCADE,
  FOREIGN KEY (instance_id) REFERENCES cutting_instances(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS nest_results (
  id TEXT PRIMARY KEY,
  instance_id TEXT NOT NULL,
  sheet_id TEXT NOT NULL,
  layout_geometry_json TEXT NOT NULL,
  utilization_pct REAL NOT NULL DEFAULT 0,
  est_cut_length_mm REAL NOT NULL DEFAULT 0,
  est_pierce_count INTEGER NOT NULL DEFAULT 0,
  est_cut_time_sec REAL NOT NULL DEFAULT 0,
  is_approved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (instance_id) REFERENCES cutting_instances(id) ON DELETE CASCADE,
  FOREIGN KEY (sheet_id) REFERENCES sheets(id)
);

CREATE TABLE IF NOT EXISTS remnant_events (
  id TEXT PRIMARY KEY,
  parent_sheet_id TEXT NOT NULL,
  resulting_sheet_id TEXT,
  instance_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (parent_sheet_id) REFERENCES sheets(id),
  FOREIGN KEY (resulting_sheet_id) REFERENCES sheets(id),
  FOREIGN KEY (instance_id) REFERENCES cutting_instances(id)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  instance_id TEXT,
  user_id TEXT,
  action TEXT NOT NULL,
  detail_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (instance_id) REFERENCES cutting_instances(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_instances_status ON cutting_instances(status);
CREATE INDEX IF NOT EXISTS idx_sheets_material ON sheets(material, thickness_mm, status);
CREATE INDEX IF NOT EXISTS idx_parts_instance ON parts(instance_id);
CREATE INDEX IF NOT EXISTS idx_nest_instance ON nest_results(instance_id);

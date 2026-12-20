-- Add optional battery percentage and charging state telemetry to devices and heartbeats.
ALTER TABLE devices
  ADD COLUMN IF NOT EXISTS battery_pct smallint CHECK (battery_pct BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS charging_state text NOT NULL DEFAULT 'UNKNOWN'
    CHECK (charging_state IN ('CHARGING', 'DISCHARGING', 'FULL', 'NOT_CHARGING', 'UNKNOWN'));

ALTER TABLE device_heartbeats
  ADD COLUMN IF NOT EXISTS battery_pct smallint CHECK (battery_pct BETWEEN 0 AND 100),
  ADD COLUMN IF NOT EXISTS charging_state text NOT NULL DEFAULT 'UNKNOWN'
    CHECK (charging_state IN ('CHARGING', 'DISCHARGING', 'FULL', 'NOT_CHARGING', 'UNKNOWN'));

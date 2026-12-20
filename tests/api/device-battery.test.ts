import { beforeAll, afterAll, it, expect } from 'vitest';
import request from 'supertest';
import type { PGlite } from '@electric-sql/pglite';
import type { SupabaseClient } from '@supabase/supabase-js';
import { portableDatabase, poolAdapters, fixture } from '../helpers/database.js';
import { fixtureBearer, withProviderSessions } from '../helpers/provider-sessions.js';
import { createApp } from '../../apps/api/src/app.js';
import type { Config } from '../../apps/api/src/lib/config.js';
import { hash } from '../../apps/api/src/lib/crypto.js';

let db: PGlite,
  pools: ReturnType<typeof poolAdapters>,
  f: Awaited<ReturnType<typeof fixture>>,
  app: ReturnType<typeof createApp>,
  root: string,
  platformToken: string,
  code: string;

const deviceSecret = 'battery-reader-fixture-secret';

const baseHeartbeat = () => ({
  device_id: code,
  boot_id: crypto.randomUUID(),
  device_time: new Date().toISOString(),
  uptime_ms: 120000,
  firmware_version: '1.2.5',
  config_version: 1,
  pending_events: 0,
  oldest_pending_sequence: null,
  last_sequence: 0,
  storage_used_pct: 12,
  reader_status: 'OK',
  rtc_status: 'OK',
  last_ntp_sync: new Date().toISOString(),
  wifi_rssi_dbm: -58,
  reset_reason: '1',
});

const devicePost = (body: Record<string, unknown>) =>
  request(app)
    .post('/api/v1/device/heartbeat')
    .set('X-Device-Id', code)
    .set('Authorization', 'Bearer ' + deviceSecret)
    .send(body);

const schoolGet = (path: string, user: string) =>
  request(app)
    .get('/api/v1' + path)
    .set('Authorization', 'Bearer ' + fixtureBearer(user))
    .set('X-School-Id', f.schoolA);

const platformGet = (path: string, token = platformToken) =>
  request(app)
    .get('/api/v1' + path)
    .set('Authorization', 'Bearer ' + fixtureBearer(token));

beforeAll(async () => {
  db = await portableDatabase();
  pools = poolAdapters(db);
  f = await fixture(db);
  root = crypto.randomUUID();
  await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)', [
    root,
    'battery-super@example.invalid',
  ]);
  await db.query("INSERT INTO platform_staff(user_id,platform_role) VALUES($1,'SUPER_ADMIN')", [
    root,
  ]);
  platformToken =
    'test.' + Buffer.from(JSON.stringify({ aal: 'aal2' })).toString('base64url') + '.fixture';
  code = (
    await db.query<{ device_code: string }>('SELECT device_code FROM devices WHERE id=$1', [
      f.deviceA,
    ])
  ).rows[0].device_code;
  await db.query(
    "INSERT INTO device_credentials(school_id,device_id,secret_hash,status) VALUES($1,$2,$3,'ACTIVE')",
    [f.schoolA, f.deviceA, Buffer.from(hash(deviceSecret), 'hex')],
  );
  const supabase = {
    auth: {
      getUser: async (t: string) => ({
        data: {
          user: {
            id: {
              [platformToken]: root,
              admin: f.admin,
              parent: f.parent,
            }[t],
          },
        },
        error: null,
      }),
    },
  } as unknown as SupabaseClient;
  app = createApp(
    {
      NODE_ENV: 'test',
      WEB_ORIGINS: 'http://localhost:5173',
      TOKEN_ENCRYPTION_KEY: 'ab'.repeat(32),
      TRUST_PROXY_HOPS: 0,
    } as Config,
    { ...pools, supabase: withProviderSessions(db, supabase) },
  );
});

afterAll(async () => {
  await db?.close();
});

it('accepts legacy heartbeats without battery fields and rejects invalid ranges', async () => {
  const legacy = await devicePost(baseHeartbeat());
  expect(legacy.status, JSON.stringify(legacy.body)).toBe(200);
  expect(legacy.body.alerts).not.toContain('BATTERY_LOW');

  expect((await devicePost({ ...baseHeartbeat(), battery_pct: 101 })).status).toBe(422);
  expect((await devicePost({ ...baseHeartbeat(), battery_pct: -1 })).status).toBe(422);
  expect((await devicePost({ ...baseHeartbeat(), charging_state: 'TURBO' })).status).toBe(422);
});

it('stores battery percent and charging state, flags low battery, and exposes them to admins only', async () => {
  const low = await devicePost({
    ...baseHeartbeat(),
    battery_pct: 15,
    charging_state: 'DISCHARGING',
  });
  expect(low.status, JSON.stringify(low.body)).toBe(200);
  expect(low.body.alerts).toContain('BATTERY_LOW');

  const charging = await devicePost({
    ...baseHeartbeat(),
    battery_pct: 18,
    charging_state: 'CHARGING',
  });
  expect(charging.status, JSON.stringify(charging.body)).toBe(200);
  expect(charging.body.alerts).not.toContain('BATTERY_LOW');

  const schoolDevices = await schoolGet('/devices', 'admin');
  expect(schoolDevices.status).toBe(200);
  const devRow = schoolDevices.body.data.find((d: { id: string }) => d.id === f.deviceA);
  expect(devRow).toMatchObject({ battery_pct: 18, charging_state: 'CHARGING' });

  const health = await schoolGet(`/devices/${f.deviceA}/health?kind=heartbeats`, 'admin');
  expect(health.status).toBe(200);
  expect(health.body.data[0]).toMatchObject({ battery_pct: 18, charging_state: 'CHARGING' });
  expect(health.body.data.some((h: { battery_pct: number | null; charging_state: string }) => h.battery_pct === 15 && h.charging_state === 'DISCHARGING')).toBe(true);

  const superDevices = await platformGet('/platform/devices');
  expect(superDevices.status).toBe(200);
  const platformRow = superDevices.body.data.find((d: { id: string }) => d.id === f.deviceA);
  expect(platformRow).toMatchObject({ battery_pct: 18, charging_state: 'CHARGING' });

  // Unauthorized roles cannot read device telemetry.
  expect((await schoolGet('/devices', 'parent')).status).toBe(403);
  expect((await platformGet('/platform/devices', 'admin')).status).toBe(403);
});

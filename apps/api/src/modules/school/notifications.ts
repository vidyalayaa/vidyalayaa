import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import {
  customNotificationSchema,
  defaultNotificationSettings,
  notificationSettingsSchema,
  uuid,
  type CustomNotificationInput,
} from '@vidyalayaa/contracts';
import { transaction, type Tx } from '../../lib/db.js';
import { asyncRoute, ApiError, notFound } from '../../lib/errors.js';
import { permission, type Actor } from '../../middleware/auth.js';
import { paged, cursorPage } from '../../lib/pagination.js';
import { hash } from '../../lib/crypto.js';

async function recipients(tx: Tx, b: CustomNotificationInput) {
  const rows = (await tx.query('SELECT * FROM app.notification_members()')).rows;
  const selected = rows.filter(
    (x) =>
      b.audience === 'ALL' ||
      (b.audience === 'ROLES' ? b.roles.includes(x.role) : b.user_ids.includes(x.user_id)),
  );
  if (b.audience === 'MEMBERS' && selected.length !== b.user_ids.length)
    throw new ApiError(422, 'INVALID_RECIPIENT', 'Choose active members of this school only.');
  if (!selected.length || selected.length > 5000)
    throw new ApiError(
      422,
      'INVALID_RECIPIENT',
      'Choose between 1 and 5,000 active school members.',
    );
  return {
    user_ids: selected.map((x) => x.user_id).sort(),
    recipients: selected.length,
    push_ready: selected.filter((x) => Number(x.push_devices) > 0).length,
    devices: selected.reduce((n, x) => n + Number(x.push_devices), 0),
  };
}
const categoryKinds: Record<string, string[]> = {
  ATTENDANCE: ['STUDENT_ARRIVED', 'STUDENT_DEPARTED', 'STUDENT_ABSENT', 'ATTENDANCE_CORRECTED'],
  FEES: ['FEE_REMINDER', 'FEE_PAYMENT_RECEIVED'],
  MESSAGES: ['CUSTOM', 'ANNOUNCEMENT', 'HOMEWORK'],
  SYSTEM: ['DEVICE_ALERT', 'SUBSCRIPTION_UPDATE'],
};
const channelEnabledSql = (alias = 'd') => `NOT EXISTS (
  SELECT 1 FROM school_notification_settings sns
  WHERE sns.school_id = ${alias}.school_id
    AND coalesce((sns.channels->>${alias}.channel)::boolean, true) = false
)`;
async function enabledChannels(tx: Tx, schoolId: string): Promise<string[]> {
  const row = (
    await tx.query<{ channels: Record<string, boolean> }>(
      'SELECT channels FROM school_notification_settings WHERE school_id=$1',
      [schoolId],
    )
  ).rows[0];
  return (['PUSH', 'EMAIL', 'SMS'] as const).filter((ch) => row?.channels?.[ch] !== false);
}
const summary = `SELECT o.id,o.kind,o.status,o.created_at,o.cancelled_at,o.last_error,o.payload-'request_hash' AS payload,
 o.student_id,
 NULLIF(btrim(concat_ws(' ',st.first_name,st.last_name)),'') AS student_name,
 (SELECT count(*)::int FROM notification_recipient_targets t WHERE t.school_id=o.school_id AND t.outbox_id=o.id) AS recipients,
 (SELECT count(*)::int FROM notification_deliveries d WHERE d.school_id=o.school_id AND d.outbox_id=o.id AND ${channelEnabledSql('d')} AND d.status='SENT') AS accepted,
 (SELECT count(*)::int FROM notification_deliveries d WHERE d.school_id=o.school_id AND d.outbox_id=o.id AND ${channelEnabledSql('d')} AND d.status IN ('FAILED','DEAD')) AS failed,
 (SELECT count(*)::int FROM notification_deliveries d WHERE d.school_id=o.school_id AND d.outbox_id=o.id AND ${channelEnabledSql('d')} AND d.status='EXPIRED_STALE') AS expired,
 (SELECT count(*)::int FROM notification_deliveries d WHERE d.school_id=o.school_id AND d.outbox_id=o.id AND ${channelEnabledSql('d')} AND d.status='SUPPRESSED') AS suppressed,
 (SELECT count(*)::int FROM notification_deliveries d WHERE d.school_id=o.school_id AND d.outbox_id=o.id AND ${channelEnabledSql('d')} AND d.status='PENDING') AS pending,
 (
   (o.kind IN ('ANNOUNCEMENT','HOMEWORK'))
   OR (o.kind='CUSTOM' AND (SELECT count(*) FROM notification_recipient_targets t WHERE t.school_id=o.school_id AND t.outbox_id=o.id) > 1)
   OR (o.kind NOT IN ('CUSTOM','ANNOUNCEMENT','HOMEWORK') AND (SELECT count(*) FROM notification_outbox b WHERE b.school_id=o.school_id AND b.kind=o.kind AND date_trunc('second',b.created_at)=date_trunc('second',o.created_at)) > 1)
 ) AS is_bulk
 FROM notification_outbox o
 LEFT JOIN students st ON st.school_id=o.school_id AND st.id=o.student_id`;
export function notificationsRouter(
  pool: pg.Pool,
  writes: { requireWrite: (tx: Tx, a: Actor) => Promise<void> },
) {
  const r = Router();
  r.get(
    '/members',
    permission('notifications.manage'),
    asyncRoute(async (req, res) => {
      const a = res.locals.actor,
        q = z
          .object({ search: z.string().max(200).default(''), role: z.string().max(30).default('') })
          .parse(req.query);
      res.json(
        await transaction(
          pool,
          a.context,
          (tx) =>
            paged(
              tx,
              `SELECT user_id,full_name,email,role,push_devices::int AS push_devices FROM app.notification_members() WHERE (full_name ILIKE $1 OR email ILIKE $1) AND ($2='' OR role=$2) ORDER BY full_name,user_id`,
              ['%' + q.search + '%', q.role],
              req.query,
            ),
          true,
        ),
      );
    }),
  );
  r.post(
    '/preview',
    permission('notifications.manage'),
    asyncRoute(async (req, res) => {
      const a = res.locals.actor,
        b = customNotificationSchema.parse(req.body);
      res.json(await transaction(pool, a.context, (tx) => recipients(tx, b), true));
    }),
  );
  r.post(
    '/messages',
    permission('notifications.manage'),
    asyncRoute(async (req, res) => {
      const a = res.locals.actor,
        b = customNotificationSchema.parse(req.body),
        key = req.get('Idempotency-Key');
      if (!key || !/^[a-zA-Z0-9:_-]{8,200}$/.test(key))
        throw new ApiError(422, 'INVALID_IDEMPOTENCY_KEY', 'A unique message key is required.');
      res.status(202).json(
        await transaction(pool, a.context, async (tx) => {
          await writes.requireWrite(tx, a);
          const audience = await recipients(tx, b);
          const fingerprint = hash(
            JSON.stringify({ title: b.title, body: b.body, user_ids: audience.user_ids }),
          );
          const id = (
            await tx.query('SELECT app.queue_custom_notification($1,$2,$3,$4,$5) AS id', [
              b.title,
              b.body,
              audience.user_ids,
              key,
              fingerprint,
            ])
          ).rows[0].id;
          return { id, status: 'QUEUED', ...audience };
        }),
      );
    }),
  );
  r.get(
    '/messages',
    permission('notifications.read'),
    asyncRoute(async (req, res) => {
      const a = res.locals.actor;
      if (!['school_admin', 'principal'].includes(a.active!.role))
        throw new ApiError(403, 'FORBIDDEN', 'School notification history is restricted.');
      const q = z
        .object({
          kind: z.string().max(40).default(''),
          status: z.string().max(30).default(''),
          category: z.enum(['', 'ATTENDANCE', 'FEES', 'MESSAGES', 'SYSTEM']).default(''),
          scope: z.enum(['all', 'individual', 'bulk']).default('all'),
        })
        .parse(req.query);
      const kindsFilter = q.category ? categoryKinds[q.category] : null;
      res.json(
        await transaction(
          pool,
          a.context,
          async (tx) => {
            const channels = await enabledChannels(tx, a.context.schoolId);
            const scopeSql =
              q.scope === 'bulk'
                ? 'AND base.is_bulk = true'
                : q.scope === 'individual'
                  ? 'AND base.is_bulk = false'
                  : '';
            const pageData = await paged(
              tx,
              `SELECT * FROM (${summary} WHERE o.school_id=$1 AND ($2='' OR o.kind=$2) AND ($3='' OR o.status=$3) AND ($4::text[] IS NULL OR o.kind=ANY($4::text[]))) base WHERE true ${scopeSql} ORDER BY base.created_at DESC,base.id DESC`,
              [a.context.schoolId, q.kind, q.status, kindsFilter],
              req.query,
            );
            return { ...pageData, enabled_channels: channels };
          },
          true,
        ),
      );
    }),
  );
  r.get(
    '/batches',
    permission('notifications.read'),
    asyncRoute(async (req, res) => {
      const a = res.locals.actor;
      if (!['school_admin', 'principal'].includes(a.active!.role))
        throw new ApiError(403, 'FORBIDDEN', 'School notification history is restricted.');
      const q = z
        .object({
          kind: z.string().max(40).default(''),
          category: z.enum(['', 'ATTENDANCE', 'FEES', 'MESSAGES', 'SYSTEM']).default(''),
        })
        .parse(req.query);
      const kindsFilter = q.category ? categoryKinds[q.category] : null;
      res.json(
        await transaction(
          pool,
          a.context,
          async (tx) => {
            const channels = await enabledChannels(tx, a.context.schoolId);
            const batchCte = `
              WITH outbox_enriched AS (
                SELECT o.id,o.school_id,o.student_id,o.kind,o.status,o.created_at,o.completed_at,o.cancelled_at,o.last_error,
                  o.payload-'request_hash' AS payload,
                  CASE
                    WHEN o.kind IN ('CUSTOM','ANNOUNCEMENT','HOMEWORK') THEN o.id::text
                    ELSE o.kind || ':' || to_char(date_trunc('second',o.created_at) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')
                  END AS batch_key,
                  CASE
                    WHEN o.kind IN ('CUSTOM','ANNOUNCEMENT','HOMEWORK') THEN o.created_at
                    ELSE date_trunc('second',o.created_at)
                  END AS batch_at,
                  (SELECT count(*)::int FROM notification_recipient_targets t WHERE t.school_id=o.school_id AND t.outbox_id=o.id) AS target_count
                FROM notification_outbox o
                WHERE o.school_id=$1
                  AND ($2='' OR o.kind=$2)
                  AND ($3::text[] IS NULL OR o.kind=ANY($3::text[]))
              ),
              delivery_counts AS (
                SELECT d.outbox_id,
                  count(*) FILTER (WHERE d.status='SENT')::int AS accepted,
                  count(*) FILTER (WHERE d.status IN ('FAILED','DEAD'))::int AS failed,
                  count(*) FILTER (WHERE d.status='EXPIRED_STALE')::int AS expired,
                  count(*) FILTER (WHERE d.status='SUPPRESSED')::int AS suppressed,
                  count(*) FILTER (WHERE d.status='PENDING')::int AS pending
                FROM notification_deliveries d
                WHERE d.school_id=$1 AND ${channelEnabledSql('d')}
                GROUP BY d.outbox_id
              ),
              grouped AS (
                SELECT
                  e.batch_key,
                  e.kind,
                  e.batch_at,
                  min(e.created_at) AS first_created_at,
                  max(coalesce(e.completed_at,e.created_at)) AS last_activity_at,
                  count(*)::int AS item_count,
                  count(DISTINCT e.student_id)::int AS student_count,
                  coalesce(sum(e.target_count),0)::int AS recipients,
                  coalesce(sum(dc.accepted),0)::int AS accepted,
                  coalesce(sum(dc.failed),0)::int AS failed,
                  coalesce(sum(dc.expired),0)::int AS expired,
                  coalesce(sum(dc.suppressed),0)::int AS suppressed,
                  coalesce(sum(dc.pending),0)::int AS pending,
                  CASE
                    WHEN count(*) FILTER (WHERE e.cancelled_at IS NULL) = 0 THEN 'CANCELLED'
                    WHEN count(*) FILTER (WHERE e.status IN ('PENDING','PROCESSING')) > 0 THEN 'PROCESSING'
                    WHEN count(*) FILTER (WHERE e.status='DEAD') > 0 THEN 'DEAD'
                    ELSE 'COMPLETED'
                  END AS status,
                  CASE WHEN count(*)=1 THEN (array_agg(e.id))[1] ELSE NULL END AS outbox_id,
                  CASE WHEN count(*)=1 THEN (array_agg(e.payload))[1] ELSE jsonb_build_object(
                    'attendance_date', min(e.payload->>'attendance_date'),
                    'statuses', coalesce(jsonb_agg(DISTINCT e.payload->>'attendance_status') FILTER (WHERE e.payload->>'attendance_status' IS NOT NULL), '[]'::jsonb)
                  ) END AS payload
                FROM outbox_enriched e
                LEFT JOIN delivery_counts dc ON dc.outbox_id=e.id
                GROUP BY e.batch_key,e.kind,e.batch_at
                HAVING count(*) > 1
                  OR e.kind IN ('ANNOUNCEMENT','HOMEWORK')
                  OR (e.kind='CUSTOM' AND coalesce(sum(e.target_count),0) > 1)
              )`;
            const pageData = await paged(
              tx,
              `${batchCte} SELECT * FROM grouped ORDER BY batch_at DESC,batch_key DESC`,
              [a.context.schoolId, q.kind, kindsFilter],
              req.query,
            );
            const totals = (
              await tx.query(
                `${batchCte} SELECT count(*)::int AS batches,coalesce(sum(item_count),0)::int AS items,coalesce(sum(accepted),0)::int AS accepted,coalesce(sum(failed),0)::int AS failed,coalesce(sum(expired),0)::int AS expired,coalesce(sum(suppressed),0)::int AS suppressed,coalesce(sum(pending),0)::int AS pending FROM grouped`,
                [a.context.schoolId, q.kind, kindsFilter],
              )
            ).rows[0];
            return { ...pageData, totals, enabled_channels: channels };
          },
          true,
        ),
      );
    }),
  );
  r.get(
    '/batches/items',
    permission('notifications.read'),
    asyncRoute(async (req, res) => {
      const a = res.locals.actor;
      if (!['school_admin', 'principal'].includes(a.active!.role))
        throw new ApiError(403, 'FORBIDDEN', 'School notification history is restricted.');
      const q = z
        .object({
          kind: z.string().min(1).max(40),
          batch_at: z.string().datetime(),
        })
        .parse(req.query);
      res.json(
        await transaction(
          pool,
          a.context,
          (tx) =>
            paged(
              tx,
              `${summary} WHERE o.school_id=$1 AND o.kind=$2 AND date_trunc('second',o.created_at)=date_trunc('second',$3::timestamptz) ORDER BY student_name NULLS LAST,o.id`,
              [a.context.schoolId, q.kind, q.batch_at],
              req.query,
            ),
          true,
        ),
      );
    }),
  );
  r.get(
    '/messages/:id/deliveries',
    permission('notifications.read'),
    asyncRoute(async (req, res) => {
      const a = res.locals.actor,
        id = uuid.parse(req.params.id);
      if (!['school_admin', 'principal'].includes(a.active!.role))
        throw new ApiError(403, 'FORBIDDEN', 'School notification history is restricted.');
      res.json(
        await transaction(
          pool,
          a.context,
          (tx) =>
            paged(
              tx,
              `SELECT d.id,d.channel,d.status,d.last_error,d.created_at,d.sent_at,u.full_name,u.email FROM notification_deliveries d LEFT JOIN users u ON u.id=d.recipient_user_id WHERE d.school_id=$1 AND d.outbox_id=$2 AND ${channelEnabledSql('d')} ORDER BY d.created_at,d.id`,
              [a.context.schoolId, id],
              req.query,
            ),
          true,
        ),
      );
    }),
  );
  r.post(
    '/messages/:id/cancel',
    permission('notifications.manage'),
    asyncRoute(async (req, res) => {
      const a = res.locals.actor,
        id = uuid.parse(req.params.id),
        b = z
          .object({ reason: z.string().trim().min(5).max(1000) })
          .strict()
          .parse(req.body);
      await transaction(pool, a.context, async (tx) => {
        await writes.requireWrite(tx, a);
        if (
          !(await tx.query('SELECT app.cancel_school_notification($1,$2) AS ok', [id, b.reason]))
            .rows[0].ok
        )
          throw notFound();
      });
      res.status(204).end();
    }),
  );
  r.get(
    '/settings',
    permission('notifications.manage'),
    asyncRoute(async (_req, res) => {
      const a = res.locals.actor;
      res.json(
        await transaction(
          pool,
          a.context,
          async (tx) => {
            const row = (
              await tx.query(
                'SELECT enabled,channels,kinds,version FROM school_notification_settings WHERE school_id=$1',
                [a.context.schoolId],
              )
            ).rows[0];
            return row
              ? { ...row, kinds: { ...defaultNotificationSettings.kinds, ...row.kinds } }
              : defaultNotificationSettings;
          },
          true,
        ),
      );
    }),
  );
  r.put(
    '/settings',
    permission('notifications.manage'),
    asyncRoute(async (req, res) => {
      const a = res.locals.actor,
        b = notificationSettingsSchema.parse(req.body);
      res.json(
        await transaction(pool, a.context, async (tx) => {
          await writes.requireWrite(tx, a);
          await tx.query(
            "SELECT pg_advisory_xact_lock(hashtextextended('notification-settings:'||$1,0))",
            [a.context.schoolId],
          );
          const old = (
            await tx.query(
              'SELECT version FROM school_notification_settings WHERE school_id=$1 FOR UPDATE',
              [a.context.schoolId],
            )
          ).rows[0];
          if ((old?.version ?? 0) !== b.version)
            throw new ApiError(409, 'VERSION_CONFLICT', 'Settings changed. Reload before saving.');
          return (
            await tx.query(
              `INSERT INTO school_notification_settings(school_id,enabled,channels,kinds,updated_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT(school_id) DO UPDATE SET enabled=EXCLUDED.enabled,channels=EXCLUDED.channels,kinds=EXCLUDED.kinds,version=school_notification_settings.version+1,updated_by=EXCLUDED.updated_by,updated_at=now() RETURNING enabled,channels,kinds,version`,
              [
                a.context.schoolId,
                b.enabled,
                JSON.stringify(b.channels),
                JSON.stringify(b.kinds),
                a.id,
              ],
            )
          ).rows[0];
        }),
      );
    }),
  );
  // Custom inbox rows exist even when the recipient has not enabled browser push.
  r.get(
    '/',
    permission('notifications.read'),
    asyncRoute(async (req, res) => {
      const a = res.locals.actor;
      const q = z
        .object({
          category: z.enum(['', 'ATTENDANCE', 'FEES', 'MESSAGES', 'SYSTEM']).default(''),
          channel: z.enum(['', 'PUSH', 'EMAIL', 'SMS']).default(''),
          hide_skipped: z.enum(['', '1']).default(''),
        })
        .parse(req.query);
      const kindsFilter = q.category ? categoryKinds[q.category] : null;
      res.json(
        await transaction(
          pool,
          a.context,
          async (tx) => {
            const channels = await enabledChannels(tx, a.context.schoolId);
            const select = `SELECT * FROM (
      SELECT d.id,d.channel,d.status,d.created_at,d.sent_at,d.last_error,o.kind,o.payload-'request_hash' AS payload,
        NULLIF(btrim(concat_ws(' ',st.first_name,st.last_name)),'') AS student_name
      FROM notification_deliveries d
      JOIN notification_outbox o ON o.school_id=d.school_id AND o.id=d.outbox_id
      LEFT JOIN students st ON st.school_id=o.school_id AND st.id=o.student_id
      WHERE d.school_id=$1 AND o.kind<>'CUSTOM' AND ${channelEnabledSql('d')}
      UNION ALL
      SELECT t.id,'PUSH',
        coalesce(d.status,CASE WHEN o.cancelled_at IS NOT NULL THEN 'SUPPRESSED' WHEN o.status='DEAD' THEN 'DEAD' WHEN o.status='COMPLETED' THEN 'SUPPRESSED' ELSE 'PENDING' END),
        o.created_at,d.sent_at,coalesce(d.last_error,o.last_error),o.kind,o.payload-'request_hash',
        NULL::text AS student_name
      FROM notification_recipient_targets t
      JOIN notification_outbox o ON o.school_id=t.school_id AND o.id=t.outbox_id
      LEFT JOIN notification_deliveries d ON d.school_id=t.school_id AND d.outbox_id=t.outbox_id AND d.recipient_user_id=t.user_id AND d.channel='PUSH'
      WHERE t.school_id=$1 AND t.user_id=$2
    ) inbox`;
            const whereClause =
              "WHERE ($3::text[] IS NULL OR kind=ANY($3::text[])) AND ($4='' OR channel=$4) AND ($5<>'1' OR status NOT IN ('SUPPRESSED','EXPIRED_STALE'))";
            const params = [a.context.schoolId, a.id, kindsFilter, q.channel, q.hide_skipped];
            const pageData =
              req.query.cursor === '1'
                ? await cursorPage(
                    tx,
                    select,
                    whereClause,
                    params,
                    'inbox.created_at',
                    'inbox.id',
                    'uuid',
                    req.query,
                  )
                : await paged(
                    tx,
                    `${select} ${whereClause} ORDER BY created_at DESC,id DESC`,
                    params,
                    req.query,
                  );
            return { ...pageData, enabled_channels: channels };
          },
          true,
        ),
      );
    }),
  );
  return r;
}

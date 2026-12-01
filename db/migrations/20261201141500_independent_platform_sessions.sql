-- Independent session management for Website vs Android App.
-- Native Android app sessions (identified by the provider-recorded Vidyalayaa-Android/
-- user agent on auth.sessions, never by spoofable API request headers) remain persistent
-- across inactivity, while website/browser sessions continue enforcing idle_timeout_minutes.
-- Token expiration, revocation, MFA, and school login policies still apply to all sessions.

CREATE OR REPLACE FUNCTION app.check_workspace_login_session(
  uid uuid,
  sid uuid,
  interacted boolean,
  admitted boolean,
  verified_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  sess record;
  ts timestamptz := clock_timestamp();
  last_interaction timestamptz;
  idle_end timestamptz;
  observed boolean;
  unfamiliar boolean := false;
  notify_login boolean;
  notify_unfamiliar boolean;
  membership_count integer;
  is_android_app boolean := false;
BEGIN
  SELECT s.created_at, s.ip, s.user_agent INTO sess
  FROM auth.sessions s
  JOIN users u ON u.id = s.user_id
  WHERE s.id = sid
    AND s.user_id = uid
    AND u.status = 'ACTIVE'
    AND (s.not_after IS NULL OR s.not_after > ts)
  FOR UPDATE OF s;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('live', false);
  END IF;

  is_android_app := coalesce(sess.user_agent, '') ~ '^Vidyalayaa-Android/';

  SELECT a.last_interaction_at, a.login_observed INTO last_interaction, observed
  FROM app.login_session_activity a
  WHERE a.session_id = sid AND a.user_id = uid;
  last_interaction := coalesce(last_interaction, sess.created_at);

  WITH member_policies AS (
    SELECT s.settings->'security' AS policy, r.code
    FROM school_memberships m
    JOIN schools s ON s.id = m.school_id
    JOIN roles r ON r.id = m.role_id
    WHERE m.user_id = uid AND m.status = 'ACTIVE' AND s.status <> 'TERMINATED'
  ), allowed AS (
    SELECT policy FROM member_policies WHERE NOT (
      (code = 'student' AND coalesce(policy->'student_login_enabled' = 'false'::jsonb, false))
      OR (code = 'parent' AND coalesce(policy->'parent_login_enabled' = 'false'::jsonb, false))
    )
  ), eligible_idle AS (
    SELECT policy FROM allowed
    WHERE NOT is_android_app
      AND policy->>'idle_timeout_minutes' ~ '^([5-9]|[1-9][0-9]|1[0-9][0-9]|2[0-3][0-9]|240)$'
  )
  SELECT
    (SELECT min(greatest(last_interaction, (policy->>'idle_timeout_changed_at')::timestamptz)
      + make_interval(mins => (policy->>'idle_timeout_minutes')::int)) FROM eligible_idle),
    (SELECT bool_or(coalesce(policy->'new_login_alerts' <> 'false'::jsonb, true)) FROM allowed),
    (SELECT bool_or(policy->'suspicious_login_alerts' = 'true'::jsonb) FROM allowed),
    (SELECT count(*) FROM member_policies)
  INTO idle_end, notify_login, notify_unfamiliar, membership_count;

  IF idle_end IS NOT NULL AND idle_end <= ts THEN
    DELETE FROM auth.sessions WHERE id = sid AND user_id = uid;
    INSERT INTO app.account_security_events(user_id, session_id, kind, email_status, ip_address, device_label)
    VALUES(uid, sid, 'SESSION_ENDED', 'NOT_REQUIRED', sess.ip, app.security_device_label(sess.user_agent));
    RETURN jsonb_build_object('live', false, 'inactive', true);
  END IF;

  IF admitted AND verified_at > ts - interval '15 minutes' AND verified_at <= ts THEN
    INSERT INTO app.account_security_events(user_id, session_id, kind, created_at, email_status, ip_address, device_label)
    VALUES(uid, sid, 'MFA_VERIFIED', verified_at, 'NOT_REQUIRED', sess.ip, app.security_device_label(sess.user_agent))
    ON CONFLICT DO NOTHING;
  END IF;

  IF admitted AND NOT coalesce(observed, false) THEN
    IF sess.ip IS NOT NULL AND coalesce(notify_unfamiliar, false) THEN
      unfamiliar := EXISTS(
        SELECT FROM app.account_security_events e
        WHERE e.user_id = uid AND e.kind = 'NEW_LOGIN' AND e.ip_address IS NOT NULL
          AND e.created_at > ts - interval '30 days'
      ) AND NOT EXISTS(
        SELECT FROM app.account_security_events e
        WHERE e.user_id = uid AND e.kind = 'NEW_LOGIN' AND e.ip_address IS NOT NULL
          AND e.created_at > ts - interval '30 days'
          AND network(set_masklen(e.ip_address, CASE WHEN family(e.ip_address) = 4 THEN 24 ELSE 64 END))
            = network(set_masklen(sess.ip, CASE WHEN family(sess.ip) = 4 THEN 24 ELSE 64 END))
      );
    END IF;
    INSERT INTO app.account_security_events(user_id, session_id, kind, email_status, ip_address, device_label, unfamiliar_network)
    VALUES(
      uid,
      sid,
      'NEW_LOGIN',
      CASE
        WHEN coalesce(notify_login, membership_count = 0)
          OR (unfamiliar AND coalesce(notify_unfamiliar, false))
          OR EXISTS(SELECT FROM platform_staff p WHERE p.user_id = uid AND p.platform_role = 'SUPER_ADMIN')
        THEN 'PENDING'
        ELSE 'NOT_REQUIRED'
      END,
      sess.ip,
      app.security_device_label(sess.user_agent),
      unfamiliar AND coalesce(notify_unfamiliar, false)
    )
    ON CONFLICT DO NOTHING;
  END IF;

  INSERT INTO app.login_session_activity(session_id, user_id, last_interaction_at, login_observed)
  VALUES(sid, uid, last_interaction, admitted)
  ON CONFLICT(session_id) DO UPDATE
    SET last_active_at = ts,
        login_observed = (app.login_session_activity.login_observed OR admitted)
  WHERE app.login_session_activity.last_active_at < ts - interval '1 minute'
     OR (admitted AND NOT app.login_session_activity.login_observed);

  IF interacted THEN
    UPDATE app.login_session_activity
    SET last_interaction_at = ts
    WHERE session_id = sid AND user_id = uid;
    IF NOT is_android_app THEN
      SELECT min(ts + make_interval(mins => (s.settings->'security'->>'idle_timeout_minutes')::int))
      INTO idle_end
      FROM school_memberships m
      JOIN schools s ON s.id = m.school_id
      JOIN roles r ON r.id = m.role_id
      WHERE m.user_id = uid AND m.status = 'ACTIVE' AND s.status <> 'TERMINATED'
        AND s.settings->'security'->>'idle_timeout_minutes' ~ '^([5-9]|[1-9][0-9]|1[0-9][0-9]|2[0-3][0-9]|240)$'
        AND NOT (
          (r.code = 'student' AND coalesce(s.settings->'security'->'student_login_enabled' = 'false'::jsonb, false))
          OR (r.code = 'parent' AND coalesce(s.settings->'security'->'parent_login_enabled' = 'false'::jsonb, false))
        );
    END IF;
  END IF;

  RETURN jsonb_build_object('live', true, 'idle_expires_at', idle_end);
END $$;

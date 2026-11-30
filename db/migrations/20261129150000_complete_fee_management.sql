-- Complete Fee Management System:
-- 1. Custom schedules + auto-generation flags on class structures
-- 2. Student-wise fee structures & standing concessions/scholarships
-- 3. Fee adjustments ledger (discounts, scholarships, concessions, late fees)
-- 4. Payment corrections ledger (audited metadata/status updates while keeping fee_payments immutable)
-- 5. Online payment gateway config & verified payment intents
-- 6. FEE_PAYMENT_RECEIVED notification kind, RLS policies, erasure sync & automated worker helpers

-- Drop old frequency / payment_method / source constraints safely regardless of generated names.
DO $$ DECLARE c name; BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='fee_structure_items'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%frequency%' LOOP
  EXECUTE format('ALTER TABLE fee_structure_items DROP CONSTRAINT %I', c);
 END LOOP;
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='fee_payments'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%payment_method%' LOOP
  EXECUTE format('ALTER TABLE fee_payments DROP CONSTRAINT %I', c);
 END LOOP;
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='fee_records'::regclass AND contype='c' AND conname='fee_source' LOOP
  EXECUTE format('ALTER TABLE fee_records DROP CONSTRAINT %I', c);
 END LOOP;
END $$;

ALTER TABLE fee_structures
 ADD COLUMN auto_generate boolean NOT NULL DEFAULT false,
 ADD COLUMN description text NOT NULL DEFAULT '';

ALTER TABLE fee_structure_items
 ADD COLUMN custom_schedule jsonb,
 ADD CONSTRAINT fee_structure_items_frequency_check CHECK(frequency IN ('MONTHLY','QUARTERLY','HALF_YEARLY','ANNUAL','ONE_TIME','CUSTOM')),
 ADD CONSTRAINT fee_structure_items_custom_schedule_check CHECK(
  (frequency<>'CUSTOM' AND custom_schedule IS NULL) OR
  (frequency='CUSTOM' AND jsonb_typeof(custom_schedule)='array' AND jsonb_array_length(custom_schedule) BETWEEN 1 AND 120)
 );

-- Student-wise fee structures (for individualized schedules / custom fee plans)
CREATE TABLE fee_student_structures(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 school_id uuid NOT NULL REFERENCES schools(id),
 student_id uuid NOT NULL,
 academic_session_id uuid NOT NULL,
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 120),
 version integer NOT NULL CHECK(version>0),
 auto_generate boolean NOT NULL DEFAULT true,
 note text NOT NULL DEFAULT '',
 created_by uuid NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,id),
 UNIQUE(school_id,student_id,academic_session_id,version),
 FOREIGN KEY(school_id,student_id) REFERENCES students(school_id,id),
 FOREIGN KEY(school_id,academic_session_id) REFERENCES academic_sessions(school_id,id)
);
CREATE INDEX fee_student_structures_lookup ON fee_student_structures(school_id,student_id,academic_session_id,version DESC);

CREATE TABLE fee_student_structure_items(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 school_id uuid NOT NULL,
 structure_id uuid NOT NULL,
 category text NOT NULL CHECK(category IN ('TUITION','ADMISSION','EXAMINATION','ANNUAL','OTHER','TRANSPORT')),
 label text NOT NULL CHECK(length(btrim(label)) BETWEEN 1 AND 100),
 amount numeric(12,2) NOT NULL CHECK(amount>0),
 frequency text NOT NULL CHECK(frequency IN ('MONTHLY','QUARTERLY','HALF_YEARLY','ANNUAL','ONE_TIME','CUSTOM')),
 first_due_on date NOT NULL,
 custom_schedule jsonb,
 UNIQUE(school_id,id),
 FOREIGN KEY(school_id,structure_id) REFERENCES fee_student_structures(school_id,id),
 CHECK(
  (frequency<>'CUSTOM' AND custom_schedule IS NULL) OR
  (frequency='CUSTOM' AND jsonb_typeof(custom_schedule)='array' AND jsonb_array_length(custom_schedule) BETWEEN 1 AND 120)
 )
);
CREATE UNIQUE INDEX fee_student_item_identity ON fee_student_structure_items(school_id,structure_id,category,lower(label));
CREATE INDEX fee_student_item_structure ON fee_student_structure_items(school_id,structure_id);

-- Standing student discounts / scholarships / concessions
CREATE TABLE fee_student_concessions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 school_id uuid NOT NULL REFERENCES schools(id),
 student_id uuid NOT NULL,
 academic_session_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('DISCOUNT','SCHOLARSHIP','CONCESSION')),
 mode text NOT NULL CHECK(mode IN ('FIXED','PERCENTAGE')),
 value numeric(12,2) NOT NULL CHECK(value>0 AND (mode<>'PERCENTAGE' OR value<=100)),
 category text CHECK(category IS NULL OR category IN ('TUITION','ADMISSION','EXAMINATION','ANNUAL','OTHER','TRANSPORT')),
 title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 120),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 1000),
 active boolean NOT NULL DEFAULT true,
 created_by uuid NOT NULL REFERENCES users(id),
 deactivated_by uuid REFERENCES users(id),
 deactivated_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,id),
 FOREIGN KEY(school_id,student_id) REFERENCES students(school_id,id),
 FOREIGN KEY(school_id,academic_session_id) REFERENCES academic_sessions(school_id,id)
);
CREATE INDEX fee_student_concessions_lookup ON fee_student_concessions(school_id,student_id,academic_session_id) WHERE active;

-- Extend fee_records with base_amount, discount_amount, late_fee_amount, and student_structure_item_id
ALTER TABLE fee_records
 ADD COLUMN base_amount numeric(12,2) CHECK(base_amount IS NULL OR base_amount>=0),
 ADD COLUMN discount_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK(discount_amount>=0),
 ADD COLUMN late_fee_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK(late_fee_amount>=0),
 ADD COLUMN student_structure_item_id uuid;

ALTER TABLE fee_records
 ADD CONSTRAINT fee_student_item_school FOREIGN KEY(school_id,student_structure_item_id) REFERENCES fee_student_structure_items(school_id,id),
 ADD CONSTRAINT fee_source CHECK(
  num_nonnulls(structure_item_id,transport_assignment_id,student_structure_item_id)<=1
  AND (transport_assignment_id IS NULL OR (category='TRANSPORT' AND structure_item_id IS NULL))
 );
CREATE INDEX fee_student_item_ref ON fee_records(school_id,student_structure_item_id) WHERE student_structure_item_id IS NOT NULL;

-- Fee adjustments ledger (discounts, scholarships, concessions, late fees)
CREATE TABLE fee_adjustments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 school_id uuid NOT NULL REFERENCES schools(id),
 fee_id uuid NOT NULL,
 student_id uuid NOT NULL,
 academic_session_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('DISCOUNT','SCHOLARSHIP','CONCESSION','LATE_FEE')),
 mode text NOT NULL DEFAULT 'FIXED' CHECK(mode IN ('FIXED','PERCENTAGE')),
 rate numeric(6,2) CHECK(rate IS NULL OR (rate>0 AND rate<=100)),
 amount numeric(12,2) NOT NULL CHECK(amount>0),
 title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 120),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 1000),
 dedupe_key text,
 applied_by uuid REFERENCES users(id),
 reversed_at timestamptz,
 reversed_by uuid REFERENCES users(id),
 reversal_reason text,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,id),
 FOREIGN KEY(school_id,fee_id) REFERENCES fee_records(school_id,id),
 FOREIGN KEY(school_id,student_id) REFERENCES students(school_id,id),
 FOREIGN KEY(school_id,academic_session_id) REFERENCES academic_sessions(school_id,id),
 CHECK(applied_by IS NOT NULL OR dedupe_key LIKE 'AUTO_LATE_FEE:%'),
 CHECK((reversed_at IS NULL AND reversed_by IS NULL AND reversal_reason IS NULL) OR (reversed_at IS NOT NULL AND reversed_by IS NOT NULL AND length(btrim(reversal_reason))>=5))
);
CREATE UNIQUE INDEX fee_adjustment_dedupe ON fee_adjustments(school_id,dedupe_key) WHERE dedupe_key IS NOT NULL AND reversed_at IS NULL;
CREATE INDEX fee_adjustment_fee ON fee_adjustments(school_id,fee_id,created_at);
CREATE INDEX fee_adjustment_student ON fee_adjustments(school_id,student_id,academic_session_id);

-- Payment gateway config (per-school; secrets encrypted at rest with TOKEN_ENCRYPTION_KEY)
CREATE TABLE fee_gateway_configs(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 school_id uuid NOT NULL UNIQUE REFERENCES schools(id),
 provider text NOT NULL CHECK(provider IN ('RAZORPAY','STRIPE','SIGNED_CHECKOUT')),
 enabled boolean NOT NULL DEFAULT false,
 mode text NOT NULL DEFAULT 'TEST' CHECK(mode IN ('TEST','LIVE')),
 public_key text NOT NULL DEFAULT '',
 secret_encrypted text NOT NULL DEFAULT '',
 webhook_secret_encrypted text NOT NULL DEFAULT '',
 checkout_url text NOT NULL DEFAULT '',
 auto_late_fee jsonb,
 auto_reminders boolean NOT NULL DEFAULT true,
 updated_by uuid NOT NULL REFERENCES users(id),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,id),
 CHECK(auto_late_fee IS NULL OR jsonb_typeof(auto_late_fee)='object')
);

-- Online & pending payment intents (never mark fee paid until verified confirmation)
CREATE TABLE fee_payment_intents(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 school_id uuid NOT NULL REFERENCES schools(id),
 student_id uuid NOT NULL,
 academic_session_id uuid NOT NULL,
 initiated_by uuid NOT NULL REFERENCES users(id),
 actor_role text NOT NULL CHECK(actor_role IN ('parent','school_admin','finance_staff')),
 provider text NOT NULL CHECK(provider IN ('RAZORPAY','STRIPE','SIGNED_CHECKOUT','CHEQUE_CLEARANCE','BANK_CLEARANCE')),
 gateway_order_id text NOT NULL,
 gateway_payment_id text,
 amount numeric(12,2) NOT NULL CHECK(amount>0),
 currency char(3) NOT NULL DEFAULT 'INR',
 allocations jsonb NOT NULL CHECK(jsonb_typeof(allocations)='array' AND jsonb_array_length(allocations) BETWEEN 1 AND 200),
 status text NOT NULL DEFAULT 'CREATED' CHECK(status IN ('CREATED','PENDING','VERIFIED','FAILED','EXPIRED','CANCELLED')),
 payment_id uuid,
 reference text NOT NULL DEFAULT '',
 note text NOT NULL DEFAULT '',
 failure_reason text,
 idempotency_key text NOT NULL,
 request_hash text NOT NULL,
 verified_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,id),
 UNIQUE(school_id,initiated_by,idempotency_key),
 UNIQUE(school_id,provider,gateway_order_id),
 FOREIGN KEY(school_id,student_id) REFERENCES students(school_id,id),
 FOREIGN KEY(school_id,academic_session_id) REFERENCES academic_sessions(school_id,id)
);
CREATE UNIQUE INDEX fee_intent_gateway_payment_unique ON fee_payment_intents(school_id,provider,gateway_payment_id) WHERE gateway_payment_id IS NOT NULL;
CREATE INDEX fee_intent_student ON fee_payment_intents(school_id,student_id,academic_session_id,created_at DESC);

ALTER TABLE fee_payments
 ADD COLUMN online_intent_id uuid,
 ADD COLUMN gateway_provider text,
 ADD COLUMN gateway_payment_id text,
 ADD CONSTRAINT fee_payments_payment_method_check CHECK(payment_method IN ('CASH','UPI','BANK_TRANSFER','CARD','CHEQUE','ONLINE','OTHER')),
 ADD CONSTRAINT fee_payments_online_intent_fkey FOREIGN KEY(school_id,online_intent_id) REFERENCES fee_payment_intents(school_id,id),
 ADD CONSTRAINT fee_payments_online_intent_unique UNIQUE(school_id,online_intent_id);
CREATE UNIQUE INDEX fee_payment_gateway_unique ON fee_payments(school_id,gateway_provider,gateway_payment_id) WHERE gateway_payment_id IS NOT NULL;

CREATE UNIQUE INDEX fee_intent_payment_unique ON fee_payment_intents(school_id,payment_id) WHERE payment_id IS NOT NULL;

-- Audited payment corrections (status / date / transaction ID / method changes)
CREATE TABLE fee_payment_corrections(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 school_id uuid NOT NULL REFERENCES schools(id),
 original_payment_id uuid NOT NULL,
 replacement_payment_id uuid,
 action text NOT NULL CHECK(action IN ('METADATA_UPDATED','STATUS_UPDATED')),
 previous_status text NOT NULL,
 new_status text NOT NULL,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 1000),
 corrected_by uuid NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(school_id,id),
 UNIQUE(school_id,original_payment_id),
 FOREIGN KEY(school_id,original_payment_id) REFERENCES fee_payments(school_id,id),
 FOREIGN KEY(school_id,replacement_payment_id) REFERENCES fee_payments(school_id,id)
);

-- Allow verified gateway webhooks to read fee records for matching student and settle allocations safely.
CREATE OR REPLACE FUNCTION app.fee_student_visible(sid uuid,student uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT sid=app.school_id() AND (app.school_role(sid) IN ('school_admin','finance_staff','principal') OR
 (current_setting('app.actor_type',true)='SYSTEM' AND current_setting('app.fee_gateway_lookup',true)='true') OR
 (app.school_role(sid)='student' AND EXISTS(SELECT FROM students s WHERE s.school_id=sid AND s.id=student AND s.user_id=app.user_id() AND s.status='ACTIVE')) OR
 (app.school_role(sid)='parent' AND EXISTS(SELECT FROM parents p JOIN student_parents sp ON sp.school_id=p.school_id AND sp.parent_id=p.id JOIN students s ON s.school_id=sp.school_id AND s.id=sp.student_id WHERE p.school_id=sid AND p.user_id=app.user_id() AND p.status='ACTIVE' AND sp.status='ACTIVE' AND s.status='ACTIVE' AND sp.student_id=student)) OR
 (current_setting('app.actor_type',true)='SUPPORT' AND app.is_platform_staff() AND EXISTS(SELECT FROM support_access_grants g JOIN users u ON u.id=g.staff_user_id WHERE g.school_id=sid AND g.staff_user_id=app.user_id() AND u.status='ACTIVE' AND g.approved_by IS NOT NULL AND g.starts_at<=now() AND g.expires_at>now() AND g.revoked_at IS NULL AND g.scope @> '["fees"]'::jsonb)))
$$;

-- Helper for checking verified online settlement inside triggers and RLS
CREATE FUNCTION app.fee_online_intent_settling(
 sid uuid,
 student uuid,
 year_id uuid,
 intent_id uuid,
 amt numeric,
 curr char(3),
 prov text,
 gpid text
) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT sid=app.school_id()
  AND current_setting('app.fee_gateway_verified',true)='true'
  AND intent_id IS NOT NULL
  AND gpid IS NOT NULL
  AND EXISTS(
   SELECT FROM fee_payment_intents i
   WHERE i.school_id=sid
     AND i.id=intent_id
     AND i.student_id=student
     AND i.academic_session_id=year_id
     AND i.amount=amt
     AND i.currency=curr
     AND i.provider=prov
     AND i.gateway_payment_id=gpid
     AND i.payment_id IS NULL
     AND i.status IN ('CREATED','PENDING','VERIFIED')
     AND (
       current_setting('app.actor_type',true)='SYSTEM'
       OR app.fee_writer(sid)
       OR (app.school_role(sid)='parent' AND i.initiated_by=app.user_id() AND app.fee_student_visible(sid,student))
     )
  )
$$;
REVOKE ALL ON FUNCTION app.fee_online_intent_settling(uuid,uuid,uuid,uuid,numeric,char(3),text,text) FROM PUBLIC,anon,authenticated,app_platform,app_device,app_worker;
GRANT EXECUTE ON FUNCTION app.fee_online_intent_settling(uuid,uuid,uuid,uuid,numeric,char(3),text,text) TO app_api;

-- Extend app.lock_fee_account so verified online settlements and system webhooks can lock the student fee account.
CREATE OR REPLACE FUNCTION app.lock_fee_account(sid uuid,student uuid,year_id uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT (
  app.fee_writer(sid)
  OR (current_setting('app.fee_gateway_verified',true)='true'
      AND (current_setting('app.actor_type',true)='SYSTEM'
           OR (app.school_role(sid)='parent' AND app.fee_student_visible(sid,student))))
 ) THEN
  RAISE EXCEPTION 'FEE_WRITE_DENIED' USING ERRCODE='42501';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(sid::text||':fee-account:'||student::text||':'||year_id::text,0));
END $$;

-- Recompute net amount_due (base - discounts/scholarships/concessions + late fees), amount_paid, and status.
CREATE OR REPLACE FUNCTION app.fee_refresh(sid uuid,fid uuid) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE
 paid numeric;
 disc numeric;
 late numeric;
 base numeric;
 net_due numeric;
BEGIN
 SELECT coalesce(base_amount,amount_due) INTO base FROM fee_records WHERE school_id=sid AND id=fid;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT coalesce(sum(a.amount),0) INTO paid
   FROM fee_payment_allocations a
   WHERE a.school_id=sid AND a.fee_id=fid
     AND NOT EXISTS(SELECT FROM fee_payment_reversals r WHERE r.school_id=a.school_id AND r.payment_id=a.payment_id);
 SELECT
   coalesce(sum(adj.amount) FILTER(WHERE adj.kind IN ('DISCOUNT','SCHOLARSHIP','CONCESSION')),0),
   coalesce(sum(adj.amount) FILTER(WHERE adj.kind='LATE_FEE'),0)
   INTO disc, late
   FROM fee_adjustments adj
   WHERE adj.school_id=sid AND adj.fee_id=fid AND adj.reversed_at IS NULL;
 net_due := greatest(base - disc + late, 0);
 IF paid > net_due THEN
  RAISE EXCEPTION 'FEE_ADJUSTMENT_INVALID' USING ERRCODE='23514';
 END IF;
 UPDATE fee_records
 SET base_amount=base,
     discount_amount=disc,
     late_fee_amount=late,
     amount_due=net_due,
     amount_paid=paid,
     status=CASE
       WHEN status='WAIVED' OR voided_at IS NOT NULL THEN status
       WHEN paid>=net_due THEN 'PAID'
       WHEN paid>0 THEN 'PARTIAL'
       ELSE 'UNPAID'
     END
 WHERE school_id=sid AND id=fid;
END $$;

-- Update fee_record_guard to validate base_amount, custom schedules, student-wise structures, and adjustment projections
CREATE OR REPLACE FUNCTION app.fee_record_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE
 ta fee_transport_assignments;
 it fee_structure_items;
 st fee_structures;
 ssi fee_student_structure_items;
 ss fee_student_structures;
BEGIN
 IF current_user<>'app_api' THEN IF TG_OP='DELETE' THEN RETURN OLD;ELSE RETURN NEW;END IF;END IF;
 IF NOT (
  app.fee_writer(CASE WHEN TG_OP='DELETE' THEN OLD.school_id ELSE NEW.school_id END)
  OR (TG_OP='UPDATE' AND pg_trigger_depth()>1 AND current_setting('app.fee_gateway_verified',true)='true')
 ) THEN RAISE EXCEPTION 'FEE_WRITE_DENIED' USING ERRCODE='42501';END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'FEE_HISTORY_IMMUTABLE' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' THEN
  PERFORM app.lock_fee_account(NEW.school_id,NEW.student_id,NEW.academic_session_id);
  IF NEW.amount_paid<>0 OR NEW.status NOT IN ('UNPAID','WAIVED') THEN RAISE EXCEPTION 'FEE_LEDGER_REQUIRED' USING ERRCODE='23514';END IF;
  NEW.base_amount:=coalesce(NEW.base_amount,NEW.amount_due);
  NEW.discount_amount:=coalesce(NEW.discount_amount,0);
  NEW.late_fee_amount:=coalesce(NEW.late_fee_amount,0);
  IF NEW.discount_amount<>0 OR NEW.late_fee_amount<>0 THEN RAISE EXCEPTION 'FEE_LEDGER_REQUIRED' USING ERRCODE='23514';END IF;
  NEW.amount_due:=NEW.base_amount;
  NEW.created_by:=app.user_id();
 ELSIF pg_trigger_depth()=1 THEN
  IF NEW.amount_paid IS DISTINCT FROM OLD.amount_paid
     OR NEW.discount_amount IS DISTINCT FROM OLD.discount_amount
     OR NEW.late_fee_amount IS DISTINCT FROM OLD.late_fee_amount
     OR NEW.base_amount IS DISTINCT FROM OLD.base_amount
     OR (NEW.status IS DISTINCT FROM OLD.status AND NOT(NEW.status='WAIVED' AND OLD.amount_paid=0 AND NEW.voided_at IS NOT NULL)) THEN
   RAISE EXCEPTION 'FEE_LEDGER_REQUIRED' USING ERRCODE='23514';
  END IF;
  IF EXISTS(SELECT FROM fee_payment_allocations WHERE school_id=OLD.school_id AND fee_id=OLD.id)
     AND ROW(NEW.student_id,NEW.academic_session_id,NEW.amount_due,NEW.fee_type,NEW.due_on,NEW.currency,NEW.class_id,NEW.category,NEW.structure_item_id,NEW.student_structure_item_id,NEW.transport_assignment_id,NEW.assessment_key)
         IS DISTINCT FROM
         ROW(OLD.student_id,OLD.academic_session_id,OLD.amount_due,OLD.fee_type,OLD.due_on,OLD.currency,OLD.class_id,OLD.category,OLD.structure_item_id,OLD.student_structure_item_id,OLD.transport_assignment_id,OLD.assessment_key) THEN
   RAISE EXCEPTION 'FEE_HISTORY_IMMUTABLE' USING ERRCODE='23514';
  END IF;
  IF OLD.voided_at IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'FEE_HISTORY_IMMUTABLE' USING ERRCODE='23514';END IF;
  IF num_nonnulls(OLD.structure_item_id,OLD.transport_assignment_id,OLD.student_structure_item_id)>0
     AND ROW(NEW.student_id,NEW.academic_session_id,NEW.amount_due,NEW.fee_type,NEW.due_on,NEW.currency,NEW.class_id,NEW.category,NEW.structure_item_id,NEW.student_structure_item_id,NEW.transport_assignment_id,NEW.assessment_key,NEW.installment_label)
         IS DISTINCT FROM
         ROW(OLD.student_id,OLD.academic_session_id,OLD.amount_due,OLD.fee_type,OLD.due_on,OLD.currency,OLD.class_id,OLD.category,OLD.structure_item_id,OLD.student_structure_item_id,OLD.transport_assignment_id,OLD.assessment_key,OLD.installment_label) THEN
   RAISE EXCEPTION 'FEE_HISTORY_IMMUTABLE' USING ERRCODE='23514';
  END IF;
  IF NEW.amount_due IS DISTINCT FROM OLD.amount_due THEN
   NEW.base_amount:=NEW.amount_due+OLD.discount_amount-OLD.late_fee_amount;
   NEW.amount_due:=greatest(NEW.base_amount-NEW.discount_amount+NEW.late_fee_amount,0);
  END IF;
 END IF;
 IF NEW.class_id IS NOT NULL AND NOT EXISTS(SELECT FROM classes c WHERE c.school_id=NEW.school_id AND c.id=NEW.class_id AND c.academic_session_id=NEW.academic_session_id) THEN RAISE EXCEPTION 'FEE_CLASS_INVALID' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' AND NEW.structure_item_id IS NOT NULL THEN
  SELECT * INTO it FROM fee_structure_items WHERE school_id=NEW.school_id AND id=NEW.structure_item_id;
  SELECT * INTO st FROM fee_structures WHERE school_id=NEW.school_id AND id=it.structure_id;
  IF st.academic_session_id IS DISTINCT FROM NEW.academic_session_id OR it.category<>NEW.category OR it.label<>NEW.fee_type OR (it.frequency<>'CUSTOM' AND it.amount<>NEW.base_amount) OR NEW.currency<>'INR' OR NEW.class_id IS NULL OR NOT EXISTS(SELECT FROM fee_structure_sections sec JOIN enrollments e ON e.school_id=sec.school_id AND e.class_id=sec.class_id WHERE sec.school_id=NEW.school_id AND sec.structure_id=st.id AND sec.class_id=NEW.class_id AND (it.class_id IS NULL OR it.class_id=sec.class_id) AND e.student_id=NEW.student_id AND e.academic_session_id=NEW.academic_session_id AND e.status='ACTIVE' AND NEW.due_on BETWEEN e.starts_on AND coalesce(e.ends_on,'infinity'::date)) THEN RAISE EXCEPTION 'FEE_STRUCTURE_INVALID' USING ERRCODE='23514';END IF;
 END IF;
 IF TG_OP='INSERT' AND NEW.student_structure_item_id IS NOT NULL THEN
  SELECT * INTO ssi FROM fee_student_structure_items WHERE school_id=NEW.school_id AND id=NEW.student_structure_item_id;
  SELECT * INTO ss FROM fee_student_structures WHERE school_id=NEW.school_id AND id=ssi.structure_id;
  IF ss.student_id IS DISTINCT FROM NEW.student_id OR ss.academic_session_id IS DISTINCT FROM NEW.academic_session_id OR ssi.category<>NEW.category OR ssi.label<>NEW.fee_type OR (ssi.frequency<>'CUSTOM' AND ssi.amount<>NEW.base_amount) OR NEW.currency<>'INR' THEN RAISE EXCEPTION 'FEE_STRUCTURE_INVALID' USING ERRCODE='23514';END IF;
 END IF;
 IF NEW.transport_assignment_id IS NOT NULL THEN
  SELECT * INTO ta FROM fee_transport_assignments WHERE school_id=NEW.school_id AND id=NEW.transport_assignment_id;
  IF ta.student_id IS DISTINCT FROM NEW.student_id OR ta.academic_session_id<>NEW.academic_session_id OR NEW.due_on NOT BETWEEN ta.starts_on AND coalesce(ta.ended_on,ta.ends_on) OR coalesce(NEW.base_amount,NEW.amount_due)<>ta.amount THEN RAISE EXCEPTION 'FEE_TRANSPORT_INVALID' USING ERRCODE='23514';END IF;
 ELSIF NEW.category='TRANSPORT' AND NEW.student_structure_item_id IS NULL THEN RAISE EXCEPTION 'FEE_TRANSPORT_REQUIRED' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $$;

-- Update fee_ledger_guard to support verified online settlements
CREATE OR REPLACE FUNCTION app.fee_ledger_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE f fee_records; p fee_payments; online_ok boolean:=false; BEGIN
 IF TG_TABLE_NAME='fee_payments' THEN
  online_ok := (NEW.online_intent_id IS NOT NULL AND app.fee_online_intent_settling(NEW.school_id,NEW.student_id,NEW.academic_session_id,NEW.online_intent_id,NEW.amount,NEW.currency,NEW.gateway_provider,NEW.gateway_payment_id));
  IF NOT (app.fee_writer(NEW.school_id) OR online_ok) THEN RAISE EXCEPTION 'FEE_WRITE_DENIED' USING ERRCODE='42501';END IF;
  PERFORM app.lock_fee_account(NEW.school_id,NEW.student_id,NEW.academic_session_id);
  IF online_ok THEN
   NEW.recorded_by:=NULL;
   IF NEW.receipt_no IS NULL OR length(btrim(NEW.receipt_no))=0 THEN NEW.receipt_no:='ONL-'||NEW.id; END IF;
   IF NEW.payment_method NOT IN ('ONLINE','UPI','CARD','BANK_TRANSFER') THEN RAISE EXCEPTION 'FEE_PAYMENT_INVALID' USING ERRCODE='23514';END IF;
  ELSE
   NEW.recorded_by:=app.user_id();
   IF app.school_role(NEW.school_id)='finance_staff' THEN NEW.receipt_no:='REC-'||NEW.id;END IF;
   IF NEW.payment_method IN ('UPI','BANK_TRANSFER','CARD','CHEQUE','ONLINE') AND length(btrim(NEW.reference))=0 THEN RAISE EXCEPTION 'FEE_REFERENCE_REQUIRED' USING ERRCODE='23514';END IF;
  END IF;
  IF NEW.receipt_no !~ '^[A-Za-z0-9][A-Za-z0-9/_-]*$' THEN RAISE EXCEPTION 'FEE_RECEIPT_INVALID' USING ERRCODE='23514';END IF;
  IF NEW.kind<>'PAYMENT' OR NEW.payment_date>(SELECT (now() AT TIME ZONE timezone)::date FROM schools WHERE id=NEW.school_id) OR NEW.idempotency_key IS NULL OR NEW.request_hash IS NULL THEN RAISE EXCEPTION 'FEE_PAYMENT_INVALID' USING ERRCODE='23514';END IF;
 ELSE
  SELECT * INTO p FROM fee_payments WHERE school_id=NEW.school_id AND id=NEW.payment_id;
  IF p.id IS NULL THEN RAISE EXCEPTION 'FEE_PAYMENT_INVALID' USING ERRCODE='23514';END IF;
  online_ok := (p.online_intent_id IS NOT NULL AND current_setting('app.fee_gateway_verified',true)='true');
  IF NOT (app.fee_writer(NEW.school_id) OR (TG_TABLE_NAME='fee_payment_allocations' AND online_ok)) THEN RAISE EXCEPTION 'FEE_WRITE_DENIED' USING ERRCODE='42501';END IF;
  PERFORM app.lock_fee_account(p.school_id,p.student_id,p.academic_session_id);
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.school_id::text||':fee-ledger:'||NEW.payment_id::text,0));
  IF TG_TABLE_NAME='fee_payment_allocations' THEN
   IF EXISTS(SELECT FROM fee_payment_reversals WHERE school_id=p.school_id AND payment_id=p.id) THEN RAISE EXCEPTION 'FEE_PAYMENT_REVERSED' USING ERRCODE='23514';END IF;
   SELECT * INTO f FROM fee_records WHERE school_id=NEW.school_id AND id=NEW.fee_id FOR UPDATE;
   IF f.id IS NULL OR f.student_id<>p.student_id OR f.academic_session_id<>p.academic_session_id OR f.currency<>p.currency OR f.status='WAIVED' OR f.voided_at IS NOT NULL OR NEW.amount>f.amount_due-f.amount_paid THEN RAISE EXCEPTION 'FEE_ALLOCATION_INVALID' USING ERRCODE='23514';END IF;
  ELSE
   NEW.recorded_by:=app.user_id();
   PERFORM 1 FROM fee_records WHERE school_id=NEW.school_id AND id IN(SELECT fee_id FROM fee_payment_allocations WHERE school_id=NEW.school_id AND payment_id=p.id) ORDER BY id FOR UPDATE;
  END IF;
 END IF;
 RETURN NEW;
END $$;

-- Update fee_configuration_guard for custom_schedule validation
CREATE OR REPLACE FUNCTION app.fee_configuration_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE s fee_structures; ss fee_student_structures; ac academic_sessions; BEGIN
 IF current_user<>'app_api' THEN RETURN NEW;END IF;
 IF NOT app.fee_writer(NEW.school_id) THEN RAISE EXCEPTION 'FEE_WRITE_DENIED' USING ERRCODE='42501';END IF;
 IF TG_TABLE_NAME='fee_structure_sections' OR TG_TABLE_NAME='fee_structure_items' THEN
  SELECT * INTO s FROM fee_structures WHERE school_id=NEW.school_id AND id=NEW.structure_id;
  IF s.created_at IS DISTINCT FROM transaction_timestamp() OR s.created_by IS DISTINCT FROM app.user_id() THEN RAISE EXCEPTION 'FEE_HISTORY_IMMUTABLE' USING ERRCODE='23514';END IF;
  IF NEW.class_id IS NOT NULL AND NOT EXISTS(SELECT FROM classes c WHERE c.school_id=NEW.school_id AND c.id=NEW.class_id AND c.grade=s.grade AND c.academic_session_id=s.academic_session_id AND c.retired_at IS NULL) THEN RAISE EXCEPTION 'FEE_CLASS_INVALID' USING ERRCODE='23514';END IF;
  IF TG_TABLE_NAME='fee_structure_items' THEN
   SELECT * INTO ac FROM academic_sessions WHERE school_id=s.school_id AND id=s.academic_session_id;
   IF (s.mode='SAME')<>(NEW.class_id IS NULL) OR NEW.first_due_on NOT BETWEEN ac.starts_on AND ac.ends_on THEN RAISE EXCEPTION 'FEE_STRUCTURE_INVALID' USING ERRCODE='23514';END IF;
  END IF;
 ELSIF TG_TABLE_NAME='fee_student_structure_items' THEN
  SELECT * INTO ss FROM fee_student_structures WHERE school_id=NEW.school_id AND id=NEW.structure_id;
  IF ss.created_at IS DISTINCT FROM transaction_timestamp() OR ss.created_by IS DISTINCT FROM app.user_id() THEN RAISE EXCEPTION 'FEE_HISTORY_IMMUTABLE' USING ERRCODE='23514';END IF;
  SELECT * INTO ac FROM academic_sessions WHERE school_id=ss.school_id AND id=ss.academic_session_id;
  IF NEW.first_due_on NOT BETWEEN ac.starts_on AND ac.ends_on THEN RAISE EXCEPTION 'FEE_STRUCTURE_INVALID' USING ERRCODE='23514';END IF;
 ELSIF TG_TABLE_NAME='fee_transport_assignments' THEN
  IF TG_OP='UPDATE' AND (OLD.ended_on IS NOT NULL OR ROW(NEW.id,NEW.school_id,NEW.student_id,NEW.academic_session_id,NEW.route_id,NEW.amount,NEW.frequency,NEW.starts_on,NEW.ends_on,NEW.first_due_on,NEW.created_by) IS DISTINCT FROM ROW(OLD.id,OLD.school_id,OLD.student_id,OLD.academic_session_id,OLD.route_id,OLD.amount,OLD.frequency,OLD.starts_on,OLD.ends_on,OLD.first_due_on,OLD.created_by)) THEN RAISE EXCEPTION 'FEE_HISTORY_IMMUTABLE' USING ERRCODE='23514';END IF;
  SELECT * INTO ac FROM academic_sessions WHERE school_id=NEW.school_id AND id=NEW.academic_session_id;
  IF NEW.starts_on<ac.starts_on OR NEW.ends_on>ac.ends_on OR (TG_OP='INSERT' AND NOT EXISTS(SELECT FROM fee_transport_routes WHERE school_id=NEW.school_id AND id=NEW.route_id AND active)) THEN RAISE EXCEPTION 'FEE_TRANSPORT_INVALID' USING ERRCODE='23514';END IF;
 END IF;RETURN NEW;
END $$;

-- Adjustment guard & refresh triggers
CREATE FUNCTION app.fee_adjustment_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE f fee_records; BEGIN
 IF current_user<>'app_api' THEN RETURN NEW; END IF;
 IF NOT app.fee_writer(NEW.school_id) THEN RAISE EXCEPTION 'FEE_WRITE_DENIED' USING ERRCODE='42501'; END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'FEE_HISTORY_IMMUTABLE' USING ERRCODE='23514'; END IF;
 SELECT * INTO f FROM fee_records WHERE school_id=NEW.school_id AND id=NEW.fee_id FOR UPDATE;
 IF f.id IS NULL OR f.student_id<>NEW.student_id OR f.academic_session_id<>NEW.academic_session_id OR f.voided_at IS NOT NULL OR f.status='WAIVED' THEN
  RAISE EXCEPTION 'FEE_ADJUSTMENT_INVALID' USING ERRCODE='23514';
 END IF;
 PERFORM app.lock_fee_account(NEW.school_id,NEW.student_id,NEW.academic_session_id);
 IF TG_OP='INSERT' THEN
  NEW.applied_by:=app.user_id();
  IF NEW.reversed_at IS NOT NULL THEN RAISE EXCEPTION 'FEE_ADJUSTMENT_INVALID' USING ERRCODE='23514'; END IF;
 ELSE
  IF OLD.reversed_at IS NOT NULL OR NEW.reversed_at IS NULL OR ROW(NEW.id,NEW.school_id,NEW.fee_id,NEW.student_id,NEW.academic_session_id,NEW.kind,NEW.mode,NEW.rate,NEW.amount,NEW.title,NEW.reason,NEW.dedupe_key,NEW.applied_by,NEW.created_at) IS DISTINCT FROM ROW(OLD.id,OLD.school_id,OLD.fee_id,OLD.student_id,OLD.academic_session_id,OLD.kind,OLD.mode,OLD.rate,OLD.amount,OLD.title,OLD.reason,OLD.dedupe_key,OLD.applied_by,OLD.created_at) THEN
   RAISE EXCEPTION 'FEE_HISTORY_IMMUTABLE' USING ERRCODE='23514';
  END IF;
  NEW.reversed_by:=app.user_id();
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION app.fee_adjustment_refresh() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 PERFORM app.fee_refresh(NEW.school_id,NEW.fee_id);
 RETURN NEW;
END $$;

CREATE TRIGGER fee_adjustment_guard BEFORE INSERT OR UPDATE OR DELETE ON fee_adjustments FOR EACH ROW EXECUTE FUNCTION app.fee_adjustment_guard();
CREATE TRIGGER fee_adjustment_refresh AFTER INSERT OR UPDATE ON fee_adjustments FOR EACH ROW EXECUTE FUNCTION app.fee_adjustment_refresh();
REVOKE ALL ON FUNCTION app.fee_adjustment_guard(),app.fee_adjustment_refresh() FROM PUBLIC,anon,authenticated;

-- Payment intent guard
CREATE FUNCTION app.fee_intent_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF current_user<>'app_api' THEN RETURN NEW; END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'FEE_HISTORY_IMMUTABLE' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' THEN
  IF NOT (app.fee_writer(NEW.school_id) OR (app.school_role(NEW.school_id)='parent' AND app.fee_student_visible(NEW.school_id,NEW.student_id))) THEN
   RAISE EXCEPTION 'FEE_WRITE_DENIED' USING ERRCODE='42501';
  END IF;
  IF NEW.status<>'CREATED' AND NOT (app.fee_writer(NEW.school_id) AND NEW.status='PENDING') THEN
   RAISE EXCEPTION 'FEE_PAYMENT_INVALID' USING ERRCODE='23514';
  END IF;
  IF NEW.payment_id IS NOT NULL OR NEW.gateway_payment_id IS NOT NULL OR NEW.verified_at IS NOT NULL THEN
   RAISE EXCEPTION 'FEE_PAYMENT_INVALID' USING ERRCODE='23514';
  END IF;
  NEW.initiated_by:=app.user_id();
  NEW.actor_role:=app.school_role(NEW.school_id);
 ELSE
  IF OLD.payment_id IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN
   RAISE EXCEPTION 'FEE_HISTORY_IMMUTABLE' USING ERRCODE='23514';
  END IF;
  IF NEW.status='VERIFIED' AND current_setting('app.fee_gateway_verified',true) IS DISTINCT FROM 'true' AND NOT app.fee_writer(NEW.school_id) THEN
   RAISE EXCEPTION 'FEE_WRITE_DENIED' USING ERRCODE='42501';
  END IF;
  IF ROW(NEW.id,NEW.school_id,NEW.student_id,NEW.academic_session_id,NEW.initiated_by,NEW.actor_role,NEW.provider,NEW.gateway_order_id,NEW.amount,NEW.currency,NEW.allocations,NEW.idempotency_key,NEW.request_hash)
     IS DISTINCT FROM
     ROW(OLD.id,OLD.school_id,OLD.student_id,OLD.academic_session_id,OLD.initiated_by,OLD.actor_role,OLD.provider,OLD.gateway_order_id,OLD.amount,OLD.currency,OLD.allocations,OLD.idempotency_key,OLD.request_hash) THEN
   RAISE EXCEPTION 'FEE_HISTORY_IMMUTABLE' USING ERRCODE='23514';
  END IF;
  NEW.updated_at:=now();
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fee_intent_guard BEFORE INSERT OR UPDATE OR DELETE ON fee_payment_intents FOR EACH ROW EXECUTE FUNCTION app.fee_intent_guard();
REVOKE ALL ON FUNCTION app.fee_intent_guard() FROM PUBLIC,anon,authenticated;

-- Update RLS policies on fee_records, fee_payments & fee_payment_allocations to allow verified online settlements
DROP POLICY fee_update_scope ON fee_records;
CREATE POLICY fee_update_scope ON fee_records AS RESTRICTIVE FOR UPDATE TO app_api USING(
 app.fee_writer(school_id)
 OR (current_setting('app.fee_gateway_verified',true)='true'
     AND (current_setting('app.actor_type',true)='SYSTEM'
          OR (app.school_role(school_id)='parent' AND app.fee_student_visible(school_id,student_id))))
) WITH CHECK(
 app.fee_writer(school_id)
 OR (current_setting('app.fee_gateway_verified',true)='true'
     AND (current_setting('app.actor_type',true)='SYSTEM'
          OR (app.school_role(school_id)='parent' AND app.fee_student_visible(school_id,student_id))))
);

DROP POLICY writer ON fee_payments;
CREATE POLICY writer ON fee_payments AS RESTRICTIVE FOR INSERT TO app_api WITH CHECK(
 app.fee_writer(school_id)
 OR (
  current_setting('app.fee_gateway_verified',true)='true'
  AND online_intent_id IS NOT NULL
  AND app.fee_online_intent_settling(school_id,student_id,academic_session_id,online_intent_id,amount,currency,gateway_provider,gateway_payment_id)
 )
);

DROP POLICY writer ON fee_payment_allocations;
CREATE POLICY writer ON fee_payment_allocations AS RESTRICTIVE FOR INSERT TO app_api WITH CHECK(
 app.fee_writer(school_id)
 OR (
  current_setting('app.fee_gateway_verified',true)='true'
  AND EXISTS(SELECT FROM fee_payments p WHERE p.school_id=fee_payment_allocations.school_id AND p.id=fee_payment_allocations.payment_id AND p.online_intent_id IS NOT NULL)
 )
);

-- RLS & privileges for new tables
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY[
  'fee_student_structures',
  'fee_student_structure_items',
  'fee_student_concessions',
  'fee_adjustments',
  'fee_gateway_configs',
  'fee_payment_intents',
  'fee_payment_corrections'
 ] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC,anon,authenticated,app_device,app_platform',t);
  EXECUTE format('GRANT SELECT,INSERT ON %I TO app_api',t);
  EXECUTE format('GRANT SELECT ON %I TO app_worker',t);
  EXECUTE format('CREATE POLICY tenant ON %I TO app_api,app_worker USING(school_id=app.school_id()) WITH CHECK(school_id=app.school_id())',t);
  EXECUTE format('CREATE TRIGGER audit AFTER INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION app.audit_change()',t);
 END LOOP;
END $$;

-- Visibility & write policies per new table
CREATE POLICY visible ON fee_student_structures AS RESTRICTIVE FOR SELECT TO app_api USING(app.fee_student_visible(school_id,student_id));
CREATE POLICY writer ON fee_student_structures AS RESTRICTIVE FOR INSERT TO app_api WITH CHECK(app.fee_writer(school_id));

CREATE POLICY visible ON fee_student_structure_items AS RESTRICTIVE FOR SELECT TO app_api USING(
 EXISTS(SELECT FROM fee_student_structures s WHERE s.school_id=fee_student_structure_items.school_id AND s.id=fee_student_structure_items.structure_id)
);
CREATE POLICY writer ON fee_student_structure_items AS RESTRICTIVE FOR INSERT TO app_api WITH CHECK(app.fee_writer(school_id));

CREATE POLICY visible ON fee_student_concessions AS RESTRICTIVE FOR SELECT TO app_api USING(app.fee_student_visible(school_id,student_id));
CREATE POLICY writer ON fee_student_concessions AS RESTRICTIVE FOR INSERT TO app_api WITH CHECK(app.fee_writer(school_id));
GRANT UPDATE ON fee_student_concessions TO app_api;
CREATE POLICY updater ON fee_student_concessions AS RESTRICTIVE FOR UPDATE TO app_api USING(app.fee_writer(school_id)) WITH CHECK(app.fee_writer(school_id));

CREATE POLICY visible ON fee_adjustments AS RESTRICTIVE FOR SELECT TO app_api USING(app.fee_student_visible(school_id,student_id));
CREATE POLICY writer ON fee_adjustments AS RESTRICTIVE FOR INSERT TO app_api WITH CHECK(app.fee_writer(school_id));
GRANT UPDATE ON fee_adjustments TO app_api;
CREATE POLICY updater ON fee_adjustments AS RESTRICTIVE FOR UPDATE TO app_api USING(app.fee_writer(school_id)) WITH CHECK(app.fee_writer(school_id));

CREATE POLICY visible ON fee_gateway_configs AS RESTRICTIVE FOR SELECT TO app_api USING(
 app.school_role(school_id)='school_admin'
 OR (current_setting('app.actor_type',true)='SYSTEM' AND current_setting('app.fee_gateway_lookup',true)='true')
);
CREATE POLICY writer ON fee_gateway_configs AS RESTRICTIVE FOR INSERT TO app_api WITH CHECK(app.school_role(school_id)='school_admin');
GRANT UPDATE ON fee_gateway_configs TO app_api;
CREATE POLICY updater ON fee_gateway_configs AS RESTRICTIVE FOR UPDATE TO app_api USING(app.school_role(school_id)='school_admin') WITH CHECK(app.school_role(school_id)='school_admin');

-- Safe public gateway status helper for parents, finance staff, and principal (never leaks encrypted secrets)
CREATE FUNCTION app.fee_gateway_public_status(sid uuid)
RETURNS TABLE(enabled boolean,provider text,mode text,public_key text,checkout_url text,auto_reminders boolean,auto_late_fee jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT c.enabled,c.provider,c.mode,c.public_key,c.checkout_url,c.auto_reminders,c.auto_late_fee
 FROM fee_gateway_configs c
 WHERE c.school_id=sid
   AND sid=app.school_id()
   AND (
     app.school_role(sid) IN ('school_admin','finance_staff','principal','parent')
     OR current_setting('app.actor_type',true)='SYSTEM'
   )
$$;
REVOKE ALL ON FUNCTION app.fee_gateway_public_status(uuid) FROM PUBLIC,anon,authenticated,app_platform,app_device,app_worker;
GRANT EXECUTE ON FUNCTION app.fee_gateway_public_status(uuid) TO app_api;

-- Gateway secret reader restricted exclusively to verified API gateway transactions (never browser roles)
CREATE FUNCTION app.fee_gateway_credentials(sid uuid)
RETURNS TABLE(enabled boolean,provider text,mode text,public_key text,secret_encrypted text,webhook_secret_encrypted text,checkout_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT c.enabled,c.provider,c.mode,c.public_key,c.secret_encrypted,c.webhook_secret_encrypted,c.checkout_url
 FROM fee_gateway_configs c
 WHERE c.school_id=sid
   AND sid=app.school_id()
   AND current_setting('app.fee_gateway_lookup',true)='true'
$$;
REVOKE ALL ON FUNCTION app.fee_gateway_credentials(uuid) FROM PUBLIC,anon,authenticated,app_platform,app_device,app_worker;
GRANT EXECUTE ON FUNCTION app.fee_gateway_credentials(uuid) TO app_api;

CREATE POLICY visible ON fee_payment_intents AS RESTRICTIVE FOR SELECT TO app_api USING(
 (current_setting('app.actor_type',true)='SYSTEM' AND current_setting('app.fee_gateway_lookup',true)='true')
 OR app.fee_student_visible(school_id,student_id)
);
CREATE POLICY writer ON fee_payment_intents AS RESTRICTIVE FOR INSERT TO app_api WITH CHECK(
 app.fee_writer(school_id)
 OR (app.school_role(school_id)='parent' AND app.fee_student_visible(school_id,student_id))
);
GRANT UPDATE ON fee_payment_intents TO app_api;
CREATE POLICY updater ON fee_payment_intents AS RESTRICTIVE FOR UPDATE TO app_api USING(
 app.fee_writer(school_id)
 OR current_setting('app.fee_gateway_verified',true)='true'
 OR (current_setting('app.actor_type',true)='SYSTEM' AND current_setting('app.fee_gateway_lookup',true)='true')
 OR (app.school_role(school_id)='parent' AND initiated_by=app.user_id() AND app.fee_student_visible(school_id,student_id))
) WITH CHECK(
 app.fee_writer(school_id)
 OR current_setting('app.fee_gateway_verified',true)='true'
 OR (current_setting('app.actor_type',true)='SYSTEM' AND current_setting('app.fee_gateway_lookup',true)='true')
 OR (app.school_role(school_id)='parent' AND initiated_by=app.user_id() AND app.fee_student_visible(school_id,student_id))
);

CREATE POLICY visible ON fee_payment_corrections AS RESTRICTIVE FOR SELECT TO app_api USING(
 EXISTS(SELECT FROM fee_payments p WHERE p.school_id=fee_payment_corrections.school_id AND p.id=fee_payment_corrections.original_payment_id)
);
CREATE POLICY writer ON fee_payment_corrections AS RESTRICTIVE FOR INSERT TO app_api WITH CHECK(app.fee_writer(school_id));

-- Immutability triggers on student structures & corrections
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON fee_student_structures FOR EACH ROW EXECUTE FUNCTION app.fee_immutable();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON fee_student_structure_items FOR EACH ROW EXECUTE FUNCTION app.fee_immutable();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON fee_payment_corrections FOR EACH ROW EXECUTE FUNCTION app.fee_immutable();
CREATE TRIGGER configuration_guard BEFORE INSERT OR UPDATE ON fee_student_structure_items FOR EACH ROW EXECUTE FUNCTION app.fee_configuration_guard();
CREATE TRIGGER academic_year_lock BEFORE INSERT OR UPDATE OR DELETE ON fee_student_structures FOR EACH ROW EXECUTE FUNCTION app.guard_closed_academic_year();

-- Automated worker late fee application helper (runs strictly as SYSTEM worker with idempotent dedupe_key)
CREATE FUNCTION app.apply_auto_late_fees(sid uuid, on_date date) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
 cfg record;
 f record;
 late_amt numeric(12,2);
 applied integer := 0;
BEGIN
 IF sid IS DISTINCT FROM app.school_id() THEN
  RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE='42501';
 END IF;
 SELECT auto_late_fee INTO cfg FROM fee_gateway_configs WHERE school_id=sid;
 IF cfg.auto_late_fee IS NULL OR coalesce((cfg.auto_late_fee->>'enabled')::boolean,false)=false THEN
  RETURN 0;
 END IF;
 FOR f IN
  SELECT fr.id, fr.student_id, fr.academic_session_id, coalesce(fr.base_amount, fr.amount_due) AS base_amount, fr.due_on
  FROM fee_records fr
  WHERE fr.school_id=sid
    AND fr.voided_at IS NULL
    AND fr.status IN ('UNPAID','PARTIAL')
    AND on_date > fr.due_on + coalesce((cfg.auto_late_fee->>'grace_days')::integer, 0)
    AND NOT EXISTS(
      SELECT FROM fee_adjustments adj
      WHERE adj.school_id=sid AND adj.dedupe_key='AUTO_LATE_FEE:'||fr.id::text AND adj.reversed_at IS NULL
    )
  ORDER BY fr.due_on, fr.id
 LOOP
  IF coalesce(cfg.auto_late_fee->>'mode','FIXED')='PERCENTAGE' THEN
   late_amt := round((f.base_amount * (cfg.auto_late_fee->>'value')::numeric) / 100.0, 2);
  ELSE
   late_amt := round((cfg.auto_late_fee->>'value')::numeric, 2);
  END IF;
  IF late_amt > 0 THEN
   INSERT INTO fee_adjustments(school_id,fee_id,student_id,academic_session_id,kind,mode,rate,amount,title,reason,dedupe_key,applied_by)
   VALUES(
    sid,f.id,f.student_id,f.academic_session_id,
    'LATE_FEE',
    coalesce(cfg.auto_late_fee->>'mode','FIXED'),
    CASE WHEN coalesce(cfg.auto_late_fee->>'mode','FIXED')='PERCENTAGE' THEN (cfg.auto_late_fee->>'value')::numeric ELSE NULL END,
    late_amt,
    'Automated late fee',
    'Automatic late fee applied after grace period past due date '||f.due_on::text,
    'AUTO_LATE_FEE:'||f.id::text,
    NULL
   ) ON CONFLICT DO NOTHING;
   IF FOUND THEN
    PERFORM app.fee_refresh(sid, f.id);
    applied := applied + 1;
   END IF;
  END IF;
 END LOOP;
 RETURN applied;
END $$;
REVOKE ALL ON FUNCTION app.apply_auto_late_fees(uuid,date) FROM PUBLIC,anon,authenticated,app_api,app_device,app_platform;
GRANT EXECUTE ON FUNCTION app.apply_auto_late_fees(uuid,date) TO app_worker;

-- Narrow SECURITY DEFINER helper so verified online gateway payments can enqueue receipt confirmation notices without widening parent outbox permissions.
CREATE FUNCTION app.queue_verified_fee_payment_notification(
 sid uuid,
 student uuid,
 payment_id uuid,
 payload jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE nid uuid;
BEGIN
 IF sid IS DISTINCT FROM app.school_id()
    OR current_setting('app.fee_gateway_verified',true) IS DISTINCT FROM 'true'
    OR NOT EXISTS(
      SELECT FROM fee_payments p
      WHERE p.school_id=sid
        AND p.id=payment_id
        AND p.student_id=student
        AND p.online_intent_id IS NOT NULL
    ) THEN
  RAISE EXCEPTION 'FEE_WRITE_DENIED' USING ERRCODE='42501';
 END IF;
 INSERT INTO notification_outbox(school_id,student_id,kind,dedupe_key,payload)
 VALUES(sid,student,'FEE_PAYMENT_RECEIVED','FEE_PAYMENT:'||payment_id::text,payload)
 ON CONFLICT(school_id,dedupe_key) DO NOTHING
 RETURNING id INTO nid;
 RETURN nid;
END $$;
REVOKE ALL ON FUNCTION app.queue_verified_fee_payment_notification(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated,app_platform,app_device,app_worker;
GRANT EXECUTE ON FUNCTION app.queue_verified_fee_payment_notification(uuid,uuid,uuid,jsonb) TO app_api;

-- Allow FEE_PAYMENT_RECEIVED in notification settings
CREATE OR REPLACE FUNCTION app.guard_notification_settings() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,public,pg_temp AS $$ BEGIN
 IF EXISTS(SELECT FROM jsonb_each(NEW.channels) x WHERE x.key NOT IN ('PUSH','EMAIL','SMS') OR jsonb_typeof(x.value)<>'boolean') OR
 EXISTS(SELECT FROM jsonb_each(NEW.kinds) x WHERE x.key NOT IN ('STUDENT_ARRIVED','STUDENT_DEPARTED','STUDENT_ABSENT','ATTENDANCE_CORRECTED','FEE_REMINDER','FEE_PAYMENT_RECEIVED','ANNOUNCEMENT','DEVICE_ALERT','SUBSCRIPTION_UPDATE','CUSTOM') OR jsonb_typeof(x.value)<>'boolean') THEN RAISE EXCEPTION 'NOTIFICATION_SETTINGS_INVALID' USING ERRCODE='23514';END IF;
 RETURN NEW;END $$;

-- Keep the existing fail-closed school erasure manifest in sync with all new fee tables.
CREATE OR REPLACE FUNCTION app.school_erasure_relations() RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,public AS $$
DECLARE
 relations text[]:=ARRAY[
  'academic_study_progress','academic_study_plans',
  'academic_promotions','announcements','api_idempotency_keys','assignments',
  'attendance_corrections','attendance_reconciliation_requests','audit_logs','device_configurations',
  'device_credentials','device_heartbeats','device_logs','device_ota_assignments',
  'device_ota_status','enrollments','fee_payment_corrections','fee_payment_allocations','fee_payment_reversals',
  'fee_adjustments','fee_structure_sections','job_runs','marks','notification_attempts',
  'notification_preferences','notification_recipient_targets','platform_notices','push_delivery_targets',
  'report_documents','school_exports','school_holidays','school_invitations',
  'school_memberships','school_notification_settings','school_offboarding','school_person_details',
  'school_profile_assets','school_profile_private','school_usage_snapshots','student_parents',
  'subscription_events','support_requests','teacher_class_assignments','timetable_entries',
  'daily_attendance','exams','fee_payments','fee_payment_intents','fee_records',
  'notification_deliveries','push_tokens','subscriptions','support_access_grants',
  'attendance_rule_versions','fee_structure_items','fee_student_structure_items','fee_student_structures',
  'fee_student_concessions','fee_transport_assignments','notification_outbox',
  'parents','subjects','attendance_events','fee_structures','fee_gateway_configs',
  'fee_transport_routes','devices','nfc_cards','device_locations',
  'students','classes','academic_sessions','teachers'
 ];
BEGIN
 IF EXISTS(SELECT FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid
  WHERE c.relnamespace IN ('public'::regnamespace,'app'::regnamespace)
  AND c.relkind IN ('r','p') AND a.attname='school_id' AND NOT a.attisdropped
  AND NOT ((c.relnamespace='public'::regnamespace AND c.relname::text=ANY(relations))
    OR (c.relnamespace='app'::regnamespace
      AND c.relname IN ('school_security_policy_versions','platform_daily_notifications','school_deletion_audit'))))
 THEN RAISE EXCEPTION 'SCHOOL_ERASURE_SCHEMA_CHANGED'; END IF;
 RETURN relations;
END $$;

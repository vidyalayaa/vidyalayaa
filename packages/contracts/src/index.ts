import { z } from 'zod';
import { MAX_STUDENT_PARENTS } from './student-directory.js';
export const retentionPolicySchema = z
  .object({
    policy_ref: z.string().trim().min(5).max(200),
    report_days: z.number().int().min(7).max(3650),
    notification_days: z.number().int().min(7).max(3650),
    approved: z.literal(true),
  })
  .strict();
export const deviceTuningSchema = z
  .object({
    heartbeat_interval_s: z.number().int().min(30).max(300),
    batch_max_events: z.number().int().min(1).max(50),
    batch_max_bytes: z.number().int().min(1000).max(256000),
    tap_debounce_ms: z.number().int().min(500).max(10000),
    time_sync_interval_h: z.number().int().min(1).max(24),
    storage_warn_pct: z.number().int().min(50).max(95),
    feedback: z
      .object({
        led_brightness: z.number().int().min(0).max(100),
        buzzer: z.boolean(),
        show_result_on_oled: z.boolean(),
      })
      .strict(),
  })
  .strict()
  .partial();
export const uuid = z.guid();
export const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = z.string().trim().min(1).max(500);
const nullableText = z.string().max(10000).nullable().optional();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const roles = [
  'school_admin',
  'principal',
  'teacher',
  'parent',
  'student',
  'finance_staff',
] as const;
export type Role = (typeof roles)[number];
export const memberCategories = ['staff', 'parents', 'students'] as const;
export type MemberCategory = (typeof memberCategories)[number];
export const memberCategoryRoles: Record<MemberCategory, readonly Role[]> = {
  staff: ['teacher', 'principal', 'school_admin', 'finance_staff'],
  parents: ['parent'],
  students: ['student'],
};
export const membershipStatuses = ['ACTIVE', 'INVITED', 'SUSPENDED', 'REMOVED'] as const;
export const invitationDisplayStatuses = ['Pending', 'Accepted', 'Expired', 'Cancelled'] as const;
export type MemberCounts = Record<MemberCategory, number>;
export const attendanceStatuses = [
  'PENDING',
  'PRESENT',
  'LATE',
  'HALF_DAY',
  'ABSENT',
  'EXCUSED',
] as const;
export type AttendanceStatus = (typeof attendanceStatuses)[number];
export const locationTypes = ['ENTRY', 'EXIT', 'BIDIRECTIONAL', 'CLASSROOM'] as const;
export type LocationType = (typeof locationTypes)[number];
export const ruleSchema = z
  .object({
    arrival: z
      .object({ earliest_accept: time, on_time_start: time, on_time_end: time, late_end: time })
      .strict(),
    departure: z
      .object({
        half_day: z.object({ start: time, end: time }).strict(),
        normal: z.object({ start: time, end: time }).strict(),
      })
      .strict(),
    absent_cutoff: time,
    absent_finalize_grace_minutes: z.number().int().min(0).max(360),
    repeat_tap_debounce_seconds: z.number().int().min(1).max(600),
    allow_reentry: z.boolean(),
    bidirectional_outside_window_action: z.literal('IGNORE_AND_FLAG'),
    classroom_tap_implies_arrival: z.boolean(),
    weekly_off: z.array(z.enum(['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'])),
    notify: z
      .object({
        arrival: z.boolean(),
        late: z.boolean(),
        departure: z.boolean(),
        absent: z.boolean(),
      })
      .strict(),
    late_counts_as: z.enum(['LATE', 'PRESENT']),
    max_clock_skew_seconds: z.number().int().min(1).max(300),
  })
  .strict()
  .superRefine((r, c) => {
    const a = r.arrival,
      d = r.departure;
    if (
      !(
        a.earliest_accept <= a.on_time_start &&
        a.on_time_start < a.on_time_end &&
        a.on_time_end < a.late_end &&
        d.half_day.start < d.half_day.end &&
        d.half_day.end <= d.normal.start &&
        d.normal.start < d.normal.end
      )
    )
      c.addIssue({
        code: 'custom',
        message: 'Windows must be ordered; overnight windows are unsupported',
      });
  });
export type RuleSet = z.infer<typeof ruleSchema>;
export const eventSchema = z
  .object({
    event_id: uuid,
    device_id: z.string().min(1).max(64),
    card_uid: z.string().regex(/^[0-9A-F]{8,32}$/),
    event_timestamp: z.string().datetime(),
    time_source: z.enum(['RTC_SYNCED', 'RTC_UNSYNCED', 'NTP', 'MONOTONIC', 'UNKNOWN']),
    sequence_number: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    boot_id: uuid,
    firmware_version: z.string().min(1).max(40),
    uptime_ms: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  })
  .strict();
export type DeviceEvent = z.infer<typeof eventSchema>;
export const batchSchema = z
  .object({
    batch_id: uuid,
    device_id: text,
    firmware_version: text,
    sent_at: z.string().datetime(),
    events: z.array(eventSchema).min(1).max(100),
  })
  .strict()
  .superRefine((b, c) => {
    if (b.events.some((e, i) => i > 0 && e.sequence_number <= b.events[i - 1].sequence_number))
      c.addIssue({ code: 'custom', message: 'Events must be in ascending sequence order' });
  });
export const chargingStateSchema = z.enum([
  'CHARGING',
  'DISCHARGING',
  'FULL',
  'NOT_CHARGING',
  'UNKNOWN',
]);
export type ChargingState = z.infer<typeof chargingStateSchema>;
export const heartbeatSchema = z
  .object({
    device_id: text,
    boot_id: uuid,
    device_time: z.string().datetime(),
    uptime_ms: z.number().int().nonnegative(),
    firmware_version: text,
    config_version: z.number().int().positive(),
    pending_events: z.number().int().nonnegative(),
    oldest_pending_sequence: z.number().int().nullable(),
    last_sequence: z.number().int().nonnegative(),
    storage_used_pct: z.number().int().min(0).max(100),
    reader_status: z.enum(['OK', 'DEGRADED', 'FAIL', 'UNKNOWN']),
    rtc_status: z.enum(['OK', 'DRIFT', 'LOST_POWER', 'UNKNOWN']),
    last_ntp_sync: z.string().datetime().nullable(),
    wifi_rssi_dbm: z.number().int().min(-127).max(0).nullable(),
    battery_pct: z.number().int().min(0).max(100).nullable().optional(),
    charging_state: chargingStateSchema.optional().default('UNKNOWN'),
    reset_reason: text,
    logs: z
      .array(
        z
          .object({
            ts: z.string().datetime(),
            level: z.enum(['INFO', 'WARN', 'ERROR']),
            code: text,
            detail: z.record(z.string(), z.unknown()).optional(),
          })
          .strict(),
      )
      .max(20)
      .default([]),
  })
  .strict();
export const syncAckSchema = z
  .object({
    device_id: text,
    boot_id: uuid,
    purged_through_sequence: z.number().int().nonnegative(),
    pending_events: z.number().int().nonnegative(),
    queue_corruption_count: z.number().int().nonnegative(),
  })
  .strict();
export const otaSchema = z
  .object({
    device_id: text,
    target_version: text,
    state: z.enum(['OFFERED', 'DOWNLOADING', 'VERIFYING', 'INSTALLED', 'FAILED', 'ROLLED_BACK']),
    detail: z.record(z.string(), z.unknown()),
    reported_at: z.string().datetime(),
  })
  .strict();
export interface EventResult {
  event_id: string;
  status: 'RECORDED' | 'DUPLICATE_EVENT' | 'REJECTED' | 'RETRY_LATER';
  outcome?: string;
  original_status?: string;
  original_outcome?: string;
  attendance_status?: AttendanceStatus;
  movement_status?: string;
  notification_queued: boolean;
  device_action: 'DELETE' | 'RETAIN_AND_RETRY';
  processed_at?: string;
}
export interface DeviceRosterEntry {
  card_uid: string;
  student_code: string;
  student_name: string;
}
export interface DeviceRosterResponse {
  roster_version: string;
  count: number;
  cards: DeviceRosterEntry[];
}
export interface Membership {
  school_id: string;
  school_name: string;
  timezone: string;
  role: Role;
  permissions: string[];
}
export interface Me {
  security_mfa_required?: boolean;
  idle_expires_at?: string | null;
  locale?: 'en-IN' | 'hi-IN';
  id: string;
  full_name: string;
  email: string;
  memberships: Membership[];
  platform_role: string | null;
  school?: Membership;
  features: Record<string, boolean>;
  limits: Record<string, number>;
  subscription_status: string | null;
}
export interface Page<T = Record<string, unknown>> {
  next_cursor?: string | null;
  data: T[];
  page: number;
  page_size: number;
  total: number;
}
export interface TeachingClass {
  id: string;
  grade: string;
  section: string;
  is_class_teacher: boolean;
  subjects: { id: string; name: string; code: string }[];
}
export const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().max(120).optional(),
  date: date.optional(),
  class_id: uuid.optional(),
  student_id: uuid.optional(),
  exam_id: uuid.optional(),
  assessment_kind: z.enum(['OFFICIAL', 'SUBJECT_TEST']).optional(),
});
export const nfcCardSerialSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9._/-]{0,63}$/);

export const issueNfcCardSchema = z
  .object({
    student_id: uuid,
    card_uid: z.string().regex(/^[0-9A-F]{8,32}$/),
    card_serial: nfcCardSerialSchema.optional(),
    replace_existing: z.boolean().optional(),
  })
  .strict()
  .refine((card) => card.replace_existing !== false || !!card.card_serial, {
    path: ['card_serial'],
    message: 'Enter the printed card serial number.',
  });

export const resourceSchemas = {
  students: z
    .object({
      student_code: text,
      email: z.string().trim().email().max(254).nullable().optional(),
      first_name: text,
      last_name: nullableText,
      date_of_birth: date.nullable().optional(),
      gender: z.enum(['NOT_SPECIFIED', 'MALE', 'FEMALE', 'OTHER']).default('NOT_SPECIFIED'),
      user_id: uuid.nullable().optional(),
      status: z.enum(['ACTIVE', 'TRANSFERRED', 'GRADUATED', 'WITHDRAWN']).default('ACTIVE'),
    })
    .strict(),
  parents: z
    .object({
      full_name: text,
      email: z.string().email().nullable().optional(),
      phone: z.string().max(30).nullable().optional(),
      user_id: uuid.nullable().optional(),
      status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
    })
    .strict(),
  teachers: z
    .object({
      staff_code: text,
      email: z.string().trim().email().max(254).nullable().optional(),
      staff_role: z
        .enum(['teacher', 'principal', 'school_admin', 'finance_staff'])
        .default('teacher'),
      full_name: text,
      user_id: uuid.nullable().optional(),
      status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
    })
    .strict(),
  academic_sessions: z
    .object({ name: text, starts_on: date, ends_on: date, is_current: z.boolean().default(false) })
    .strict(),
  classes: z
    .object({
      academic_session_id: uuid,
      grade: text,
      section: text,
      class_teacher_id: uuid,
    })
    .strict(),
  subjects: z.object({ code: text, name: text }).strict(),
  enrollments: z
    .object({
      student_id: uuid,
      class_id: uuid,
      academic_session_id: uuid,
      roll_number: nullableText,
      starts_on: date,
      ends_on: date.nullable().optional(),
      status: z.enum(['ACTIVE', 'ENDED']).default('ACTIVE'),
    })
    .strict(),
  student_parents: z
    .object({
      student_id: uuid,
      parent_id: uuid,
      relationship: z.enum(['MOTHER', 'FATHER', 'GUARDIAN', 'OTHER']),
      is_primary_contact: z.boolean().default(false),
      can_receive_alerts: z.boolean().default(true),
      status: z.enum(['ACTIVE', 'REVOKED']).default('ACTIVE'),
    })
    .strict(),
  teacher_class_assignments: z
    .object({
      teacher_id: uuid,
      class_id: uuid,
      subject_id: uuid,
      starts_on: date,
      ends_on: date.nullable().optional(),
    })
    .strict(),
  exams: z
    .object({
      class_id: uuid,
      assessment_kind: z.enum(['OFFICIAL', 'SUBJECT_TEST']).default('OFFICIAL'),
      subject_id: uuid.nullable().optional(),
      name: text,
      exam_type: z.enum(['UNIT', 'MIDTERM', 'FINAL', 'PRACTICAL']),
      starts_on: date.nullable().optional(),
      max_score: z.number().positive().max(9999),
      status: z.enum(['DRAFT', 'OPEN', 'LOCKED', 'PUBLISHED']).default('DRAFT'),
    })
    .strict(),
  marks: z
    .object({
      exam_id: uuid,
      student_id: uuid,
      subject_id: uuid,
      score: z.number().min(0).max(9999),
      remarks: nullableText,
    })
    .strict(),
  assignments: z
    .object({
      class_id: uuid,
      subject_id: uuid.nullable().optional(),
      kind: z.enum(['HOMEWORK', 'MATERIAL']),
      title: text,
      body: nullableText,
      due_at: z.string().datetime().nullable().optional(),
      assigned_on: date.optional(),
      instructions: nullableText,
      reference_url: z
        .string()
        .url()
        .max(2000)
        .regex(/^https:\/\/[^\s]+$/)
        .nullable()
        .optional(),
      storage_path: nullableText,
    })
    .strict(),
  timetable_entries: z
    .object({
      class_id: uuid,
      subject_id: uuid,
      teacher_id: uuid,
      weekday: z.number().int().min(1).max(7),
      starts_at: time,
      ends_at: time,
      room: nullableText,
    })
    .strict(),
  school_holidays: z
    .object({
      on_date: date,
      kind: z.enum(['HOLIDAY', 'WEEKEND_OVERRIDE', 'EXAM_DAY', 'SHORT_DAY']),
      class_id: uuid.nullable().optional(),
      label: nullableText,
    })
    .strict(),
  announcements: z
    .object({
      audience: z.enum(['SCHOOL', 'CLASS', 'PARENTS', 'STAFF']),
      class_id: uuid.nullable().optional(),
      title: text,
      body: z.string().min(1).max(10000),
      published_at: z.string().datetime().nullable().optional(),
    })
    .strict(),
  fee_records: z
    .object({
      student_id: uuid,
      academic_session_id: uuid,
      fee_type: text,
      amount_due: z.number().min(0).max(999999999),
      amount_paid: z.number().min(0).max(999999999).default(0),
      currency: z
        .string()
        .regex(/^[A-Z]{3}$/)
        .default('INR'),
      due_on: date,
      status: z.enum(['UNPAID', 'PARTIAL', 'PAID', 'WAIVED']).default('UNPAID'),
    })
    .strict(),
  nfc_cards: z
    .object({
      student_id: uuid,
      card_uid: z.string().regex(/^[0-9A-F]{8,32}$/),
      card_serial: nfcCardSerialSchema.nullable().optional(),
      status: z.enum(['ACTIVE', 'BLOCKED', 'LOST', 'RETIRED']).default('ACTIVE'),
      blocked_reason: nullableText,
    })
    .strict(),
  device_locations: z
    .object({
      name: text,
      location_type: z.enum(locationTypes),
      class_id: uuid.nullable().optional(),
      campus_label: nullableText,
      is_active: z.boolean().default(true),
    })
    .strict(),
  attendance_rule_versions: z
    .object({
      class_id: uuid.nullable().optional(),
      day_type: z.enum(['REGULAR', 'EXAM', 'SHORT_DAY']),
      version_no: z.number().int().positive(),
      effective_from: date,
      effective_to: date.nullable().optional(),
      rules: ruleSchema,
    })
    .strict(),
  notification_preferences: z
    .object({
      parent_id: uuid,
      kind: text,
      channel: z.enum(['PUSH', 'EMAIL', 'SMS']),
      enabled: z.boolean(),
      quiet_start: time.nullable().optional(),
      quiet_end: time.nullable().optional(),
    })
    .strict(),
};
export type Resource = keyof typeof resourceSchemas;
export type ResourceInput<K extends Resource> = z.infer<(typeof resourceSchemas)[K]>;
export const resourceNames = Object.keys(resourceSchemas) as Resource[];
export const studentAdmissionSchema = z
  .object({
    student: resourceSchemas.students.omit({ user_id: true }),
    enrollment: z
      .object({
        class_id: uuid,
        starts_on: date,
        ends_on: date.nullable().optional(),
        roll_number: nullableText,
      })
      .strict(),
    guardians: z
      .array(
        z
          .object({
            parent_id: uuid.optional(),
            parent: resourceSchemas.parents.omit({ user_id: true, status: true }).optional(),
            relationship: resourceSchemas.student_parents.shape.relationship,
            is_primary_contact: z.boolean().default(false),
            can_receive_alerts: z.boolean().default(true),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_STUDENT_PARENTS, 'A student can have at most two parents.'),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.enrollment.ends_on && v.enrollment.ends_on < v.enrollment.starts_on)
      ctx.addIssue({
        code: 'custom',
        path: ['enrollment', 'ends_on'],
        message: 'End date must be on or after the start date.',
      });
    if (v.guardians.filter((g) => g.is_primary_contact).length > 1)
      ctx.addIssue({
        code: 'custom',
        path: ['guardians'],
        message: 'Choose at most one primary contact.',
      });
    const ids = new Set<string>();
    v.guardians.forEach((g, i) => {
      if (!!g.parent_id === !!g.parent)
        ctx.addIssue({
          code: 'custom',
          path: ['guardians', i, 'parent_id'],
          message: 'Choose an existing parent or enter a new parent.',
        });
      if (g.parent_id && ids.has(g.parent_id))
        ctx.addIssue({
          code: 'custom',
          path: ['guardians', i, 'parent_id'],
          message: 'This parent is already included.',
        });
      if (g.parent_id) ids.add(g.parent_id);
    });
  });
export * from './student-directory.js';
export * from './student-import.js';

export const classSubjectSchema = z
  .object({
    subject_id: uuid.optional(),
    subject: resourceSchemas.subjects.optional(),
    teacher_id: uuid,
    starts_on: date,
    ends_on: date.nullable().optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (!!v.subject_id === !!v.subject)
      ctx.addIssue({
        code: 'custom',
        path: ['subject_id'],
        message: 'Choose an existing subject or enter one new subject.',
      });
    if (v.ends_on && v.ends_on < v.starts_on)
      ctx.addIssue({
        code: 'custom',
        path: ['ends_on'],
        message: 'The end date must be on or after the start date.',
      });
  });
export const correctionSchema = z
  .object({
    daily_attendance_id: uuid,
    requested_status: z.enum(attendanceStatuses),
    reason: z.string().min(5).max(2000),
  })
  .strict();
export const classAttendanceSchema = z
  .object({
    class_id: uuid,
    date,
    reason: z.string().trim().min(5).max(2000),
    records: z
      .array(
        z
          .object({
            student_id: uuid,
            status: z.enum(['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT', 'EXCUSED']),
            expected_version: z.number().int().nonnegative().optional(),
          })
          .strict(),
      )
      .min(1)
      .max(500),
  })
  .strict()
  .refine(
    (b) => new Set(b.records.map((r) => r.student_id)).size === b.records.length,
    'Include each student only once.',
  );
export const feePaymentSchema = z
  .object({
    amount: z
      .number()
      .min(0.01)
      .max(999999999)
      .refine(
        (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.00001,
        'Use at most two decimal places.',
      ),
    payment_method: z
      .enum(['CASH', 'UPI', 'CHEQUE', 'BANK_TRANSFER', 'CARD', 'OTHER'])
      .default('CASH'),
    note: z.string().trim().max(500).optional(),
  })
  .strict();
export const reportKinds = ['ATTENDANCE', 'ACADEMIC', 'FEES'] as const;
export const reportFeeStatuses = ['UNPAID', 'PARTIAL', 'PAID', 'WAIVED'] as const;
export const reportSchema = z
  .object({
    kind: z.enum(reportKinds),
    format: z.enum(['PDF', 'CSV']).optional(),
    student_id: uuid.optional(),
    class_id: uuid.optional(),
    academic_session_id: uuid.optional(),
    attendance_status: z.enum(attendanceStatuses).optional(),
    exam_id: uuid.optional(),
    subject_id: uuid.optional(),
    fee_status: z.enum(reportFeeStatuses).optional(),
    from: date,
    to: date,
  })
  .strict()
  .refine((x) => x.to >= x.from, { path: ['to'], message: 'End date must follow start date.' })
  .superRefine((report, ctx) => {
    const filters = {
      attendance_status: 'ATTENDANCE',
      exam_id: 'ACADEMIC',
      subject_id: 'ACADEMIC',
      fee_status: 'FEES',
    } as const;
    for (const key of Object.keys(filters) as (keyof typeof filters)[]) {
      if (report[key] && report.kind !== filters[key])
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'This filter does not apply to the report type.',
        });
    }
  });
export const inviteSchema = z
  .object({
    record_id: uuid,
    email: z
      .string()
      .trim()
      .email()
      .max(254)
      .transform((v) => v.toLowerCase()),
    full_name: text,
    role: z.enum(roles),
  })
  .strict();
export const firstAdminSchema = inviteSchema
  .pick({ email: true, full_name: true })
  .extend({ resend: z.boolean().optional() })
  .strict();
export interface SchoolInvitation {
  id: string;
  school_id: string;
  school_name?: string;
  email?: string;
  full_name?: string;
  role_code: Role;
  status?: 'SENDING' | 'SENT' | 'READY' | 'ACCEPTED' | 'REVOKED' | 'FAILED';
  expires_at: string;
}
export interface InvitationResult {
  id: string;
  status: string;
  email?: string;
  email_sent?: boolean;
}
export interface AdminOnboarding {
  state: 'missing' | 'invited' | 'assigned';
  invitation_id?: string;
  email?: string;
  full_name?: string;
  status?: string;
}
export const manualSchema = z
  .object({
    student_id: uuid,
    date: date,
    status: z.enum(attendanceStatuses),
    reason: z.string().min(5).max(2000),
    expected_version: z.number().int().nonnegative().optional(),
  })
  .strict();

export { bulkMarksSchema, singleMarkSchema } from './bulk.js';
export * from './operations.js';
export * from './academics.js';
export * from './calendar.js';
export * from './attendance-calendar.js';

export interface InvitationCandidate {
  id: string;
  full_name: string;
  email: string;
  code: string;
}
export * from './timetable.js';

export * from './fees.js';
export * from './sessions.js';
export * from './notifications.js';
export * from './account.js';
export * from './parent-workspace.js';
export * from './student-profile.js';
export * from './student-learning.js';
export * from './materials.js';
export * from './marks-entry.js';
export * from './homework.js';
export * from './promotion.js';
export * from './school-profile.js';
export * from './results.js';
export * from './academic-intelligence.js';
export * from './operations-assistant.js';
export * from './person-profiles.js';

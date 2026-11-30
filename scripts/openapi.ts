import { writeFile, mkdir } from 'node:fs/promises';
import { z } from 'zod';
import {
  resourceSchemas,
  firmwareManifestSchema,
  firmwareApprovalSchema,
  hardwareVerificationSchema,
  firmwareAssignmentSchema,
  securityPolicySchema,
  exportRequestSchema,
  reconciliationRequestSchema,
  retirementSchema,
  notificationPrivacySchema,
  customNotificationSchema,
  platformDailyNotificationSchema,
  platformNotificationSchema,
  notificationSettingsSchema,
  campusAssociationSchema,
  supportRequestSchema,
  supportResponseSchema,
  deviceProtocol,
  eventSchema,
  batchSchema,
  heartbeatSchema,
  syncAckSchema,
  otaSchema,
  ruleSchema,
  correctionSchema,
  manualSchema,
  reportSchema,
  inviteSchema,
  memberCategories,
  membershipStatuses,
  invitationDisplayStatuses,
  roles,
  bulkMarksSchema,
  resultPolicySchema,
  operationsQuestionSchema,
  singleMarkSchema,
  firstAdminSchema,
  deviceTuningSchema,
  retentionPolicySchema,
  classAttendanceSchema,
  feeAdjustmentReversalSchema,
  feeAdjustmentSchema,
  feePaymentSchema,
  feePaymentUpdateSchema,
  feeDate,
  feeStructureSchema,
  feeStudentStructureSchema,
  feeStudentConcessionSchema,
  feeAssessmentSchema,
  feeCollectionSchema,
  feeGatewayConfigSchema,
  feeOnlineOrderSchema,
  feeOnlineVerifySchema,
  feeReasonSchema,
  transportRouteSchema,
  transportAssignmentSchema,
  classSubjectSchema,
  studentAdmissionSchema,
  studentImportRequestSchema,
  studentImportRowSchema,
  calendarEventSchema,
  calendarEventUpdateSchema,
  calendarDeleteSchema,
  schoolTimingsSchema,
  schoolTimingsUpdateSchema,
  prepareYearSchema,
  promotionPlanSchema,
  schoolProfileUpdateSchema,
  schoolProfileDetailsSchema,
  schoolProfileAdminSchema,
  schoolCreateSchema,
  schoolAssetSchema,
} from '@vidyalayaa/contracts';
// Generate from the same schemas used by Express and the browser. Do not edit JSON by hand.
function json(schema: z.core.$ZodType): Record<string, unknown> {
  const d = (schema as z.core.$ZodTypes)._zod.def;
  const checks = (d.checks ?? []).map((check) => (check as z.core.$ZodChecks)._zod.def);
  switch (d.type) {
    case 'union':
      return { oneOf: d.options.map(json) };
    case 'pipe':
      return json(d.in._zod.def.type === 'transform' ? d.out : d.in);
    case 'optional':
      return json(d.innerType);
    case 'nullable':
      return { anyOf: [json(d.innerType), { type: 'null' }] };
    case 'default':
    case 'prefault':
      return { ...json(d.innerType), default: d.defaultValue };
    case 'object': {
      const shape = Object.entries(d.shape);
      return {
        type: 'object',
        properties: Object.fromEntries(shape.map(([key, value]) => [key, json(value)])),
        required: shape
          .filter(([, value]) => !(value as z.ZodType).isOptional())
          .map(([key]) => key),
        additionalProperties: d.catchall?._zod.def.type !== 'never',
      };
    }
    case 'string': {
      const result: Record<string, unknown> = { type: 'string' };
      const formats: Record<string, string> = {
        guid: 'uuid',
        uuid: 'uuid',
        datetime: 'date-time',
        email: 'email',
      };
      const formatsAndChecks = 'check' in d ? [d as z.core.$ZodStringFormatDef, ...checks] : checks;
      for (const check of formatsAndChecks) {
        if (check.check === 'min_length') result.minLength = check.minimum;
        if (check.check === 'max_length') result.maxLength = check.maximum;
        if (check.check === 'string_format') {
          if (formats[check.format]) result.format = formats[check.format];
          if (check.format === 'regex' && 'pattern' in check && check.pattern instanceof RegExp)
            result.pattern = check.pattern.source;
        }
      }
      return result;
    }
    case 'number': {
      const result: Record<string, unknown> = {
        type: checks.some((check) => check.check === 'number_format' && check.format === 'safeint')
          ? 'integer'
          : 'number',
      };
      for (const check of checks) {
        if (check.check === 'greater_than')
          result[check.inclusive ? 'minimum' : 'exclusiveMinimum'] = check.value;
        if (check.check === 'less_than')
          result[check.inclusive ? 'maximum' : 'exclusiveMaximum'] = check.value;
      }
      return result;
    }
    case 'boolean':
      return { type: 'boolean' };
    case 'literal':
      return { const: d.values[0] };
    case 'enum':
      return { type: 'string', enum: Object.values(d.entries) };
    case 'array': {
      const result: Record<string, unknown> = { type: 'array', items: json(d.element) };
      for (const check of checks) {
        if (check.check === 'min_length') result.minItems = check.minimum;
        if (check.check === 'max_length') result.maxItems = check.maximum;
        if (check.check === 'length_equals') {
          result.minItems = check.length;
          result.maxItems = check.length;
        }
      }
      return result;
    }
    case 'record':
      return { type: 'object', additionalProperties: json(d.valueType) };
    default:
      return {};
  }
}
const schemas = {
  SchoolProfileUpdate: schoolProfileUpdateSchema,
  SchoolPublicProfile: schoolProfileDetailsSchema,
  SchoolProfileAdministration: schoolProfileAdminSchema,
  SchoolRegistration: schoolCreateSchema,
  SchoolProfileAsset: schoolAssetSchema,
  FirmwareManifest: firmwareManifestSchema,
  FirmwareApproval: firmwareApprovalSchema,
  HardwareVerification: hardwareVerificationSchema,
  FirmwareAssignment: firmwareAssignmentSchema,
  SchoolSecurity: securityPolicySchema,
  SchoolExport: exportRequestSchema,
  Reconciliation: reconciliationRequestSchema,
  Retirement: retirementSchema,
  NotificationPrivacy: notificationPrivacySchema,
  CustomNotification: customNotificationSchema,
  PlatformNotification: platformNotificationSchema,
  PlatformDailyNotification: platformDailyNotificationSchema,
  SchoolNotificationSettings: notificationSettingsSchema,
  CampusAssociation: campusAssociationSchema,
  SupportRequest: supportRequestSchema,
  SupportResponse: supportResponseSchema,
  DeviceEvent: eventSchema,
  DeviceBatch: batchSchema,
  Heartbeat: heartbeatSchema,
  SyncAck: syncAckSchema,
  OtaStatus: otaSchema,
  AttendanceRules: ruleSchema,
  Correction: correctionSchema,
  ManualAttendance: manualSchema,
  ClassAttendance: classAttendanceSchema,
  FeePayment: feePaymentSchema,
  FeePaymentUpdate: feePaymentUpdateSchema,
  FeeStructure: feeStructureSchema,
  FeeStudentStructure: feeStudentStructureSchema,
  FeeStudentConcession: feeStudentConcessionSchema,
  FeeAdjustment: feeAdjustmentSchema,
  FeeAdjustmentReversal: feeAdjustmentReversalSchema,
  FeeAssessment: feeAssessmentSchema,
  FeeCollection: feeCollectionSchema,
  FeeGatewayConfig: feeGatewayConfigSchema,
  FeeOnlineOrder: feeOnlineOrderSchema,
  FeeOnlineVerify: feeOnlineVerifySchema,
  FeeCorrection: feeReasonSchema,
  FeeTransportEnd: feeReasonSchema.extend({ ended_on: feeDate }),
  FeeTransportRoute: transportRouteSchema,
  FeeTransportAssignment: transportAssignmentSchema,
  ClassSubject: classSubjectSchema,
  StudentAdmission: studentAdmissionSchema,
  StudentImportRequest: studentImportRequestSchema,
  StudentImportRow: studentImportRowSchema,
  CalendarEvent: calendarEventSchema,
  CalendarEventUpdate: calendarEventUpdateSchema,
  CalendarEventDelete: calendarDeleteSchema,
  SchoolTimings: schoolTimingsSchema,
  SchoolTimingsUpdate: schoolTimingsUpdateSchema,
  AcademicYearPreparation: prepareYearSchema,
  AcademicPromotionPlan: promotionPlanSchema,
  AcademicPromotionActivation: z
    .object({
      plan: promotionPlanSchema,
      token: z.string().max(300),
      confirmation: z.literal('ACTIVATE'),
    })
    .strict(),
  ReportRequest: reportSchema,
  Invitation: inviteSchema,
  BulkMarks: bulkMarksSchema,
  ResultPolicy: resultPolicySchema,
  OperationsQuestion: operationsQuestionSchema,
  AcademicResultSelection: z
    .object({ student_id: z.guid().optional(), exam_id: z.guid().optional() })
    .strict(),
  AcademicAssistantQuestion: z
    .object({
      student_id: z.guid().optional(),
      exam_id: z.guid().optional(),
      question: z.string().min(3).max(500),
    })
    .strict(),
  AcademicStudyProgress: z
    .object({
      plan_id: z.string().regex(/^[0-9a-f]{64}$/),
      task: z.number().int().min(0).max(20),
      completed: z.boolean(),
    })
    .strict(),
  AcademicSharing: z.object({ share_class_averages: z.boolean() }).strict(),
  AcademicCohortFilters: z
    .object({
      session_id: z.guid().optional(),
      exam_id: z.guid().optional(),
      class_id: z.guid().optional(),
      grade: z.string().min(1).max(500).optional(),
      subject_id: z.guid().optional(),
      student_id: z.guid().optional(),
    })
    .strict(),
  SingleMark: singleMarkSchema,
  FirstSchoolAdministrator: firstAdminSchema,
  DeviceTuning: deviceTuningSchema,
  RetentionPolicy: retentionPolicySchema,
  ...resourceSchemas,
};
const paths: Record<string, Record<string, unknown>> = {};
function operation(
  path: string,
  method: string,
  summary: string,
  schema?: string,
  security = 'UserJWT',
  extra: Record<string, unknown> = {},
) {
  paths[path] ??= {};
  paths[path][method] = {
    summary,
    security: [{ [security]: [] }],
    parameters:
      security === 'DeviceCredential'
        ? [{ name: 'X-Device-Id', in: 'header', required: true, schema: { type: 'string' } }]
        : security === 'UserJWT'
          ? [
              {
                name: 'X-School-Id',
                in: 'header',
                required:
                  !['/me', '/invitations/pending', '/invitations/{id}/respond'].includes(path) &&
                  !path.startsWith('/account/') &&
                  !path.startsWith('/platform/'),
                schema: { type: 'string', format: 'uuid' },
              },
            ]
          : [],
    ...(schema
      ? {
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { $ref: `#/components/schemas/${schema}` } } },
          },
        }
      : {}),
    responses: {
      '200': {
        description:
          'Successful response; see docs/API.md for projection and per-event acknowledgement semantics.',
      },
      '401': { description: 'Missing/invalid credential or expired session' },
      '403': { description: 'Permission, MFA, scope or entitlement denied' },
      '404': { description: 'Resource absent or outside the authorized scope' },
      '409': { description: 'Constraint, idempotency or version conflict' },
      '422': { description: 'Validation failed' },
      '429': { description: 'Rate limited; honor Retry-After' },
      '503': { description: 'Dependency unavailable; do not discard unacknowledged device events' },
    },
    ...Object.fromEntries(Object.entries(extra).filter(([key]) => key !== 'parameters')),
  };
  if (Array.isArray(extra.parameters)) {
    const op = paths[path][method] as { parameters: { name: string; in: string }[] };
    const merged = [...op.parameters, ...extra.parameters] as { name: string; in: string }[];
    op.parameters = [...new Map(merged.map((p) => [`${p.in}:${p.name}`, p])).values()];
  }
}
operation(
  '/promotion/workspace',
  'get',
  'School Admin only: academic years, configurations and promotion runs',
);
operation(
  '/promotion/{id}/students',
  'get',
  'School Admin only: source-year active promotion roster',
);
operation(
  '/promotion/prepare',
  'post',
  'Prepare an inactive year without enrolling students or assessing fees; Idempotency-Key required',
  'AcademicYearPreparation',
  'UserJWT',
  {
    parameters: [
      {
        name: 'Idempotency-Key',
        in: 'header',
        required: true,
        schema: { type: 'string', maxLength: 128 },
      },
    ],
    responses: {
      '201': { description: 'Prepared year and immutable class-copy mapping' },
      '403': { description: 'School Admin or required management permission unavailable' },
      '409': { description: 'Existing target records or idempotency conflict' },
      '422': { description: 'Invalid year configuration' },
    },
  },
);
operation(
  '/promotion/preview',
  'post',
  'Read-only review: pupil outcomes, new fees, retained debts, blockers and 15-minute confirmation',
  'AcademicPromotionPlan',
);
operation(
  '/promotion/activate',
  'post',
  'School Admin only: atomically end source enrollments, activate destination and assess reviewed pupils once',
  'AcademicPromotionActivation',
);
operation(
  '/promotion/history/{sessionId}',
  'get',
  'Read-only historical records; selecting a year never activates or promotes',
  undefined,
  'UserJWT',
  {
    parameters: [
      {
        name: 'section',
        in: 'query',
        schema: {
          type: 'string',
          enum: [
            'students',
            'attendance',
            'results',
            'homework',
            'subjects',
            'timetable',
            'fees',
            'payments',
          ],
          default: 'students',
        },
      },
      { name: 'class_id', in: 'query', schema: { type: 'string', format: 'uuid' } },
      { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
    ],
  },
);
for (const base of ['/school-profile', '/platform/schools/{schoolId}/profile']) {
  operation(
    base,
    'get',
    'Read school information with restricted administration fields for school leadership',
  );
  operation(
    base,
    'put',
    'Save an incomplete or complete school profile; version checked, School Admin/Super Admin or explicitly delegated Principal',
    'SchoolProfileUpdate',
  );
  operation(
    base + '/timings',
    'put',
    'Update the existing school timings; School Admin or Super Admin only',
    'SchoolTimingsUpdate',
  );
  operation(
    base + '/assets',
    'post',
    'Upload a private school logo/image (5 MB) or official policy PDF (10 MB)',
    undefined,
    'UserJWT',
    {
      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              required: ['kind', 'title', 'file'],
              properties: {
                kind: { type: 'string', enum: ['LOGO', 'IMAGE', 'POLICY'] },
                title: { type: 'string', minLength: 1, maxLength: 150 },
                file: { type: 'string', format: 'binary' },
              },
            },
          },
        },
      },
    },
  );
  operation(
    base + '/assets/{id}',
    'get',
    'Download a currently published school profile image or policy; authorized school membership required',
  );
  operation(
    base + '/assets/{id}',
    'delete',
    'Remove a profile asset from visibility while retaining its historical metadata and storage object',
  );
}
for (const name of Object.keys(resourceSchemas)) {
  operation(
    `/resources/${name}`,
    'get',
    `List scoped ${name}`,
    undefined,
    'UserJWT',
    ['marks', 'subjects', 'exams'].includes(name)
      ? {
          parameters: [
            {
              name: 'X-School-Id',
              in: 'header',
              required: true,
              schema: { type: 'string', format: 'uuid' },
            },
            {
              name: 'class_id',
              in: 'query',
              schema: { type: 'string', format: 'uuid' },
              description:
                'Exact class/section record. Marks are filtered through the examination class; subjects use configured section assignments.',
            },
            ...(name === 'marks'
              ? [
                  {
                    name: 'exam_id',
                    in: 'query',
                    schema: { type: 'string', format: 'uuid' },
                    description:
                      'Combines with class_id; an examination from another class returns no matching marks.',
                  },
                ]
              : []),
          ],
        }
      : {},
  );
  operation(`/resources/${name}`, 'post', `Create ${name}`, name, 'UserJWT', {
    parameters: [{ name: 'Idempotency-Key', in: 'header', schema: { type: 'string' } }],
  });
  operation(`/resources/${name}/{id}`, 'get', `Read scoped ${name}`);
  operation(`/resources/${name}/{id}`, 'patch', `Update ${name}`);
}
operation('/me', 'get', 'Verified identity, memberships, permissions and entitlements');
operation(
  '/parent/children',
  'get',
  'Parent: active linked children and their current class/section',
);
for (const section of [
  'profile',
  'attendance',
  'academics',
  'homework',
  'results',
  'results/insights',
  'fees',
  'payments',
  'reports',
  'announcements',
  'notifications',
  'corrections',
  'calendar/classes',
  'calendar/events',
  'timetable/settings',
  'timetable/clock',
  'timetable/classes',
  'timetable/classes/{id}/entries',
])
  operation(
    `/parent/children/{childId}/${section}`,
    'get',
    `Parent: selected-child ${section}; live ownership and database RLS required`,
  );
operation(
  '/account/credentials',
  'get',
  'Current account email, pending email and password presence only; no user ID accepted and no credentials returned',
);
operation(
  '/account/sessions',
  'get',
  'List only the current user’s provider sessions and recent account security alerts; no school selection required',
);
operation(
  '/account/sessions/activity',
  'post',
  'Extend the current active provider session after user interaction and return its inactivity deadline',
);
operation(
  '/account/sessions/logout-others',
  'post',
  'End all owned provider sessions except the current session; no user ID accepted',
);
operation(
  '/account/sessions/{id}',
  'delete',
  'End one owned provider session, cascade its refresh credentials and report whether it was current',
  undefined,
  'UserJWT',
  {
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
    ],
  },
);
operation('/dashboard', 'get', 'Role-scoped school dashboard');
operation(
  '/materials/upload',
  'post',
  'Issue a private upload ticket for an authorized class and optional exact subject',
  undefined,
  'UserJWT',
  {
    requestBody: {
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            additionalProperties: false,
            required: ['class_id', 'filename'],
            properties: {
              class_id: { type: 'string', format: 'uuid' },
              subject_id: { type: 'string', format: 'uuid' },
              filename: { type: 'string', pattern: '^[a-zA-Z0-9._-]{1,100}\\.(pdf|png|jpg|jpeg)$' },
            },
          },
        },
      },
    },
  },
);
operation(
  '/materials/{id}/download',
  'get',
  'Issue an authenticated user- and school-bound short-lived material file address',
  undefined,
  'UserJWT',
  {
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
    ],
  },
);
operation(
  '/materials/{id}/file',
  'get',
  'Reauthorize and fetch the private material bytes',
  undefined,
  'UserJWT',
  {
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      { name: 'expires', in: 'query', required: true, schema: { type: 'integer' } },
      {
        name: 'signature',
        in: 'query',
        required: true,
        schema: { type: 'string', pattern: '^[a-f0-9]{64}$' },
      },
    ],
  },
);
operation(
  '/materials',
  'get',
  'Read existing MATERIAL assignments for an authorized class and exact configured subject',
  undefined,
  'UserJWT',
  {
    parameters: [
      { name: 'class_id', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
      {
        name: 'subject_id',
        in: 'query',
        required: true,
        schema: { type: 'string', format: 'uuid' },
      },
      { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
      {
        name: 'page_size',
        in: 'query',
        schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
      },
    ],
  },
);
operation(
  '/parent/children/{childId}/materials',
  'get',
  'Subject materials scoped to the checked linked child and exact class/subject',
  undefined,
  'UserJWT',
  {
    parameters: [
      { name: 'childId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      { name: 'class_id', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
      {
        name: 'subject_id',
        in: 'query',
        required: true,
        schema: { type: 'string', format: 'uuid' },
      },
      { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
      {
        name: 'page_size',
        in: 'query',
        schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
      },
    ],
  },
);
operation(
  '/student/profile',
  'get',
  'Student-only own profile, active guardians and enrollment history; authenticated identity only, no query parameters or record IDs accepted',
);
operation(
  '/student/academics',
  'get',
  'Student-only current class, section, session, class teacher and class subjects; authenticated identity only, no query parameters accepted',
);
operation(
  '/student/results',
  'get',
  'Student-only published marks, historical exam/class labels and performance charts; own account only',
  undefined,
  'UserJWT',
  {
    parameters: [
      { name: 'exam_id', in: 'query', schema: { type: 'string', format: 'uuid' } },
      { name: 'subject_id', in: 'query', schema: { type: 'string', format: 'uuid' } },
      { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
      {
        name: 'page_size',
        in: 'query',
        schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
      },
    ],
  },
);
operation(
  '/timetable/settings',
  'get',
  'School timing template; configured=false means unsaved defaults',
);
operation(
  '/timetable/settings',
  'put',
  'School Admin-only versioned timing update; preserves existing lectures',
  'SchoolTimingsUpdate',
  'UserJWT',
  {
    parameters: [
      {
        name: 'X-School-Id',
        in: 'header',
        required: true,
        schema: { type: 'string', format: 'uuid' },
      },
      { name: 'Idempotency-Key', in: 'header', schema: { type: 'string' } },
    ],
  },
);
operation('/timetable/classes', 'get', 'Paginated authorized timetable classes and sections');
operation(
  '/timetable/clock',
  'get',
  'Uncached API UTC clock and the active school timezone for live lecture highlighting',
);
operation(
  '/timetable/mine',
  'get',
  'Teacher-only paginated own lectures across currently assigned classes and subjects; identity comes from the authenticated session',
  undefined,
  'UserJWT',
  {
    parameters: [
      {
        name: 'X-School-Id',
        in: 'header',
        required: true,
        schema: { type: 'string', format: 'uuid' },
      },
      { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
      { name: 'page_size', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
    ],
  },
);
for (const child of ['entries', 'assignments'])
  operation(
    `/timetable/classes/{id}/${child}`,
    'get',
    child === 'entries'
      ? 'Paginated weekly class lectures with labels'
      : 'School Admin-only active subject/teacher assignments for this class',
    undefined,
    'UserJWT',
    {
      parameters: [
        {
          name: 'X-School-Id',
          in: 'header',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
        { name: 'page_size', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
      ],
    },
  );
operation('/attendance', 'get', 'Paginated daily attendance');
operation(
  '/cards/issue',
  'post',
  'Assign a chip UID and optional printed serial to a student',
  'IssueNfcCard',
);
for (const [base, family] of [
  ['/attendance/calendar', false],
  ['/parent/children/{childId}/attendance/calendar', true],
] as const) {
  const child = family
    ? [{ name: 'childId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }]
    : [];
  const filters = [
    ...child,
    ...['academic_session_id', ...(!family ? ['class_id', 'student_id'] : [])].map((name) => ({
      name, in: 'query', schema: { type: 'string', format: 'uuid' },
    })),
    ...(!family ? [{ name: 'grade', in: 'query', schema: { type: 'string' } }] : []),
  ];
  operation(base + '/options', 'get', 'Authorized attendance sessions and classes', undefined, 'UserJWT', { parameters: child });
  operation(base, 'get', 'Daily working schedule and attendance counts for a period of up to 366 days', undefined, 'UserJWT', {
    parameters: [...filters, ...['from', 'to'].map((name) => ({ name, in: 'query', required: true, schema: { type: 'string', format: 'date' } }))],
  });
  operation(base + '/day', 'get', 'Paginated authorized records for one calendar date', undefined, 'UserJWT', {
    parameters: [
      ...filters,
      { name: 'date', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
      { name: 'status', in: 'query', schema: { type: 'string', enum: ['PENDING', 'PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'EXCUSED'] } },
      ...['page', 'page_size'].map((name) => ({ name, in: 'query', schema: { type: 'integer', minimum: 1 } })),
    ],
  });
  if (!family)
    operation(base + '/students', 'get', 'Staff lookup of students within the attendance filters', undefined, 'UserJWT', {
      parameters: [...filters.filter((p) => p.name !== 'student_id'), { name: 'search', in: 'query', schema: { type: 'string' } }],
    });
}
operation('/attendance/manual', 'post', 'Manual classroom attendance', 'ManualAttendance');
operation(
  '/attendance/bulk',
  'post',
  'Atomic class register; enrollment, NFC and version checks; up to 500 unique students',
  'ClassAttendance',
  'UserJWT',
  {
    parameters: [{ name: 'Idempotency-Key', in: 'header', schema: { type: 'string' } }],
  },
);
operation(
  '/fees/{id}/pay',
  'post',
  'Record an exact fee payment; retry returns the original receipt',
  'FeePayment',
  'UserJWT',
  {
    parameters: [
      {
        name: 'Idempotency-Key',
        in: 'header',
        required: true,
        schema: { type: 'string', minLength: 8, maxLength: 200 },
      },
    ],
  },
);
operation(
  '/corrections',
  'get',
  'Scoped correction requests; optional status and other-author reviewer filters',
  undefined,
  'UserJWT',
  {
    parameters: [
      {
        name: 'status',
        in: 'query',
        schema: {
          type: 'string',
          enum: ['REQUESTED', 'APPROVED', 'REJECTED', 'APPLIED', 'CANCELLED'],
        },
      },
      {
        name: 'reviewable',
        in: 'query',
        description: '1 excludes requests by the current reviewer; approval permission required.',
        schema: { type: 'string', enum: ['1'] },
      },
    ],
  },
);
operation('/corrections', 'post', 'Request a correction', 'Correction');
operation('/corrections/{id}/decision', 'post', 'Approve/reject; self-approval prohibited');
operation('/marks/bulk', 'post', 'Atomic, idempotent upload of up to 500 mark rows', 'BulkMarks');
operation(
  '/marks/entry',
  'post',
  'Save exactly one student/subject mark with normal per-user rate limits',
  'SingleMark',
);
operation(
  '/marks/entry-sheet',
  'get',
  'Authorized open-exam roster, configured subjects and existing marks in numeric roll order',
  undefined,
  'UserJWT',
  {
    parameters: [
      { name: 'exam_id', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
    ],
  },
);
operation(
  '/invitations',
  'post',
  'Invite an existing same-school record; requires record_id and matching email/role',
  'Invitation',
);
operation(
  '/invitation-candidates',
  'get',
  'Eligible existing records; users.manage; role required; optional page, page_size and search',
);
const memberListParameters = [
  { name: 'category', in: 'query', schema: { type: 'string', enum: memberCategories } },
  { name: 'role', in: 'query', schema: { type: 'string', enum: roles } },
  { name: 'search', in: 'query', schema: { type: 'string', maxLength: 120 } },
  { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
  { name: 'page_size', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
];
operation(
  '/invitations',
  'get',
  'Paginated school invitations with display status; users.manage',
  undefined,
  'UserJWT',
  {
    parameters: [
      ...memberListParameters,
      { name: 'status', in: 'query', schema: { type: 'string', enum: invitationDisplayStatuses } },
    ],
  },
);
operation(
  '/invitations/pending',
  'get',
  'Own invitations matched to a verified Auth email; no school required',
);
operation(
  '/invitations/{id}/respond',
  'post',
  'Accept or decline the authenticated recipient’s invitation; {accept:boolean}',
);
operation(
  '/invitations/{id}/resend',
  'post',
  'Retry an invitation; users.manage; preserves current sending lease',
);
operation(
  '/invitations/{id}/cancel',
  'post',
  'Cancel an unaccepted school invitation; users.manage',
);
operation(
  '/lookups/accounts',
  'get',
  'Paginated active school accounts, filtered by teacher/parent/student role; users.manage',
);
operation(
  '/teaching/classes',
  'get',
  'Current teacher assigned classes, sections, subjects and Class Teacher designation; classrooms.read',
);
for (const child of ['classes', 'students', 'parents', 'enrollment-classes'])
  operation(
    `/student-directory/${child}`,
    'get',
    ['classes', 'students'].includes(child)
      ? 'School Admin or Principal; school-scoped class-wise student directory'
      : 'School Admin only; school-scoped student admission lookups',
    undefined,
    'UserJWT',
    {
      parameters: [
        {
          name: 'X-School-Id',
          in: 'header',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
        { name: 'search', in: 'query', schema: { type: 'string', maxLength: 120 } },
        { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
        { name: 'page_size', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
        ...(child === 'students'
          ? [
              { name: 'class_id', in: 'query', schema: { type: 'string', format: 'uuid' } },
              { name: 'unassigned', in: 'query', schema: { type: 'string', enum: ['1'] } },
            ]
          : []),
      ],
      description:
        child === 'students'
          ? 'Select exactly one of class_id or unassigned=1. Current dated placements include all student statuses; future/former/unplaced students remain visible in the unassigned group.'
          : 'Classes are paginated with matching student counts and an unassigned_count. Admission choices exclude archived classes/sessions and inactive parents.',
    },
  );
operation(
  '/student-directory/admissions',
  'post',
  'School Admin only; save student, class enrollment, parents and family links atomically',
  'StudentAdmission',
  'UserJWT',
  {
    parameters: [
      {
        name: 'X-School-Id',
        in: 'header',
        required: true,
        schema: { type: 'string', format: 'uuid' },
      },
      {
        name: 'Idempotency-Key',
        in: 'header',
        required: true,
        schema: { type: 'string', minLength: 8, maxLength: 200 },
      },
    ],
    description:
      'Requires students.write and parents.write as well as directory read permissions. Supply one or two guardians, each with exactly one parent_id or parent details. At most one primary contact. The academic session is derived from the selected class. Existing email matches require explicit selection; existing parents are never overwritten. No Auth accounts or invitations are created.',
  },
);
const admissionResponses = (
  paths['/student-directory/admissions'].post as { responses: Record<string, unknown> }
).responses;
admissionResponses['201'] = {
  description:
    'Student, enrollment, parents and family connections saved together; safe retries return the same saved records.',
};
delete admissionResponses['200'];
operation(
  '/student-directory/imports',
  'post',
  'School Admin only; validate or atomically import complete student admissions with enrollments and family connections',
  'StudentImportRequest',
  'UserJWT',
  {
    parameters: [
      {
        name: 'X-School-Id',
        in: 'header',
        required: true,
        schema: { type: 'string', format: 'uuid' },
      },
      {
        name: 'Idempotency-Key',
        in: 'header',
        schema: { type: 'string', minLength: 8, maxLength: 200 },
        description: 'Required when validate_only is false.',
      },
    ],
    description:
      'Requires users.manage, students.write and parents.write plus directory reads. Rows follow StudentImportRow (1-500). Class grade/section/session resolve only inside the selected school. Blank session uses the current one. Each row supplies one or two NEW or explicit EXISTING guardians; EXISTING uses a unique active same-school parent email and leaves name/phone blank. Preview rolls back all records/audits. Commit saves the entire file or nothing, with idempotent retries. Does not create accounts, invitations or passwords.',
  },
);
operation(
  '/student-directory/export.csv',
  'get',
  'School Admin only; stream school-scoped full student, enrollment and family CSV',
  undefined,
  'UserJWT',
  {
    parameters: [
      {
        name: 'X-School-Id',
        in: 'header',
        required: true,
        schema: { type: 'string', format: 'uuid' },
      },
      { name: 'search', in: 'query', schema: { type: 'string', maxLength: 120 } },
      { name: 'academic_session_id', in: 'query', schema: { type: 'string', format: 'uuid' } },
    ],
    description:
      'UTF-8 CSV with BOM, no-store and attachment disposition. Streams keyset batches under a repeatable-read snapshot, including inactive/unassigned students. Current enrollment is preferred, otherwise latest enrollment. Includes all linked parents, including read-only parent/link/enrollment statuses and extra parent columns when existing records have more than two active. Spreadsheet formulas are neutralized. Does not export credentials, attendance, marks or fee histories.',
  },
);
const studentImportResponses = (
  paths['/student-directory/imports'].post as { responses: Record<string, unknown> }
).responses;
studentImportResponses['200'] = {
  description:
    'Entire file validated without retaining admission records; returns validated and imported counts (imported is zero).',
};
studentImportResponses['201'] = {
  description:
    'Entire file imported atomically; returns validated and imported counts. Matching retry keys return the same result.',
};
const studentExportResponses = (
  paths['/student-directory/export.csv'].get as { responses: Record<string, unknown> }
).responses;
studentExportResponses['200'] = {
  description: 'UTF-8 CSV attachment; school-scoped student, enrollment and parent records.',
  content: { 'text/csv': { schema: { type: 'string', format: 'binary' } } },
};
operation(
  '/calendar/classes',
  'get',
  'Calendar read: paginated accessible class/section choices; families see only current authorized enrollment sections',
  undefined,
  'UserJWT',
  {
    parameters: [
      { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
      { name: 'page_size', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
    ],
  },
);
operation(
  '/calendar/events',
  'get',
  'Calendar read: all applicable events overlapping an inclusive date range, with current role/ownership enforcement',
  undefined,
  'UserJWT',
  {
    parameters: [
      { name: 'from', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
      { name: 'to', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
      {
        name: 'kind',
        in: 'query',
        schema: {
          type: 'string',
          enum: [
            'HOLIDAY',
            'SCHOOL_EVENT',
            'EXAM_DAY',
            'ACTIVITY',
            'ANNOUNCEMENT',
            'OTHER',
            'WEEKEND_OVERRIDE',
            'SHORT_DAY',
          ],
        },
      },
      {
        name: 'class_ids',
        in: 'query',
        schema: { type: 'string' },
        description:
          'Comma-separated accessible section UUIDs; school-wide events remain included.',
      },
      { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
      { name: 'page_size', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
    ],
    description:
      'calendar.read; date span <=366 days. Returns paginated events with id,title,description,kind,start_date,end_date,audience,class_ids,targets,version. Target labels are projected through class authorization. Existing multi-day events overlapping the range are included even when they start before it.',
  },
);
const calendarId = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'string', format: 'uuid' },
};
operation(
  '/calendar/events/{id}',
  'get',
  'Calendar read: one applicable event or scope-safe 404',
  undefined,
  'UserJWT',
  { parameters: [calendarId] },
);
operation(
  '/calendar/events',
  'post',
  'School Admin calendar.write only: create one school-wide or multi-section event',
  'CalendarEvent',
  'UserJWT',
  { parameters: [{ name: 'Idempotency-Key', in: 'header', schema: { type: 'string' } }] },
);
const calendarResponses = (paths['/calendar/events'].post as { responses: Record<string, unknown> })
  .responses;
calendarResponses['201'] = {
  description: 'Calendar event created; idempotent retries return the same event.',
};
delete calendarResponses['200'];
operation(
  '/calendar/events/{id}',
  'patch',
  'School Admin only: update complete event details and targets with expected_version',
  'CalendarEventUpdate',
  'UserJWT',
  {
    parameters: [calendarId, { name: 'Idempotency-Key', in: 'header', schema: { type: 'string' } }],
  },
);
operation(
  '/calendar/events/{id}',
  'delete',
  'School Admin only: remove event from calendars while preserving audited history',
  'CalendarEventDelete',
  'UserJWT',
  {
    parameters: [calendarId, { name: 'Idempotency-Key', in: 'header', schema: { type: 'string' } }],
  },
);
operation(
  '/academics/classes',
  'get',
  'School Admin or Principal; class/section summaries with student_count, male_count, female_count, other_count, unspecified_count for dated active enrollments, assigned subjects, Class Teacher and school sessions with dates',
  undefined,
  'UserJWT',
  {
    parameters: [
      {
        name: 'X-School-Id',
        in: 'header',
        required: true,
        schema: { type: 'string', format: 'uuid' },
      },
      { name: 'session_id', in: 'query', schema: { type: 'string', format: 'uuid' } },
      { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
      { name: 'page_size', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
    ],
  },
);
operation(
  '/academics/classes/{id}/subjects',
  'post',
  'School Admin only; atomically create or select a subject and assign its required teacher to this section; academics.write and teachers.write',
  'ClassSubject',
  'UserJWT',
  {
    parameters: [
      {
        name: 'X-School-Id',
        in: 'header',
        required: true,
        schema: { type: 'string', format: 'uuid' },
      },
      { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      { name: 'Idempotency-Key', in: 'header', schema: { type: 'string' } },
    ],
    description:
      'Supply exactly one of subject_id or subject {code,name}. teacher_id and starts_on are required. Both records commit together; invalid teachers roll back new subjects. Other sections are unchanged.',
  },
);
for (const child of ['subjects', 'subject-choices', 'enrollments', 'unconfigured-assignments'])
  operation(
    `/academics/classes/{id}/${child}`,
    'get',
    `${['subjects', 'unconfigured-assignments'].includes(child) ? 'School Admin or Principal' : 'School Admin only'}; school- and class-scoped ${child}`,
    undefined,
    'UserJWT',
    {
      parameters: [
        {
          name: 'X-School-Id',
          in: 'header',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
        { name: 'page_size', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
        ...(child === 'enrollments'
          ? [
              {
                name: 'view',
                in: 'query',
                schema: { type: 'string', enum: ['current', 'all'], default: 'current' },
              },
            ]
          : []),
      ],
    },
  );
operation(
  '/lookups/class-teachers',
  'get',
  'Eligible active Teacher profiles for class_id designation, including new classes; academics.write',
  undefined,
  'UserJWT',
  {
    parameters: [
      { name: 'class_id', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
    ],
  },
);
operation(
  '/school',
  'patch',
  'Update school name, IANA timezone and notification locale; school.manage',
);
operation(
  '/school/retention',
  'get',
  'Read approved document/notification retention policy; school.manage',
);
operation(
  '/school/retention',
  'put',
  'Record an approved retention policy; no child/audit record deletion',
  'RetentionPolicy',
);
operation('/school/retention', 'delete', 'Stop future retention cleanup; school.manage');
operation('/support-access', 'get', 'Current school approved support-access notice');
operation(
  '/devices/{id}/configurations',
  'get',
  'Paginated append-only configuration history; devices.read',
);
operation(
  '/devices/{id}',
  'patch',
  'Change reader state and safe tuning; partial config preserves omitted keys',
);
operation(
  '/notifications/members',
  'get',
  'School Admin: paginated active members and push-device counts; search/role filters. Never returns raw tokens.',
);
operation(
  '/notifications/preview',
  'post',
  'School Admin: validate school recipients and preview FCM readiness.',
  'CustomNotification',
);
operation(
  '/notifications/messages',
  'post',
  'School Admin: queue custom FCM message with mandatory Idempotency-Key; durable recipient snapshot.',
  'CustomNotification',
);
operation(
  '/notifications/messages',
  'get',
  'School Admin / Principal: paginated school outbox; kind/status filters.',
);
operation(
  '/notifications/messages/{id}/deliveries',
  'get',
  'School Admin / Principal: paginated delivery status, no device credentials.',
);
operation(
  '/notifications/messages/{id}/cancel',
  'post',
  'School Admin: cancel pending work with audited reason; cannot recall accepted messages.',
  'Reconciliation',
);
operation(
  '/notifications/settings',
  'get',
  'School Admin: school channel and event controls, optimistic version.',
);
operation(
  '/notifications/settings',
  'put',
  'School Admin: save versioned school notification controls.',
  'SchoolNotificationSettings',
);
operation(
  '/push-tokens',
  'post',
  'Any active school member: register encrypted FCM endpoint for own account.',
);
operation('/push-tokens', 'delete', 'Unregister only own endpoint by SHA-256 token_hash.');
operation('/reports', 'get', 'Own reports');
operation('/reports', 'post', 'Queue a private report', 'ReportRequest');
operation('/reports/academic-sessions', 'get', 'List academic sessions available for reports');
operation('/reports/{id}/download', 'get', 'Obtain a short-lived authorized download');
for (const [p, m, n] of [
  ['/device/events/batch', 'post', 'DeviceBatch'],
  ['/device/heartbeat', 'post', 'Heartbeat'],
  ['/device/config', 'get', null],
  ['/device/sync-ack', 'post', 'SyncAck'],
  ['/device/ota/status', 'post', 'OtaStatus'],
] as const)
  operation(p, m, p, n || undefined, 'DeviceCredential');
for (const p of [
  '/devices',
  '/notifications',
  '/subscription',
  '/audit',
  '/memberships',
  '/support-grants',
]) {
  if (p !== '/memberships') {
    operation(p, 'get', `Read ${p}`);
    continue;
  }
  operation(p, 'get', 'Paginated school memberships; users.manage', undefined, 'UserJWT', {
    parameters: [
      ...memberListParameters,
      { name: 'status', in: 'query', schema: { type: 'string', enum: membershipStatuses } },
    ],
  });
  operation(
    '/memberships/counts',
    'get',
    'School membership counts by category across all statuses; users.manage',
  );
}
for (const p of ['/schools', '/devices', '/plans', '/support-grants']) {
  operation('/platform' + p, 'get', `Platform metadata ${p}`);
  if (p !== '/plans') operation('/platform' + p, 'post', `Platform operation ${p}`);
}
operation(
  '/platform/schools',
  'post',
  'Register a school with required identity, plan and optional basic contact details; full profile remains resumable',
  'SchoolRegistration',
);
operation(
  '/platform/operations',
  'get',
  'MFA-protected aggregate usage, backlog and private worker health',
);
operation(
  '/platform/notifications',
  'get',
  'MFA-protected history of platform school notifications',
);
operation(
  '/platform/notifications',
  'post',
  'Queue or schedule a push notification for one school with an Idempotency-Key',
  'PlatformNotification',
);
operation(
  '/platform/notifications/{id}/cancel',
  'post',
  'Cancel a platform notification before the worker claims it',
);
operation(
  '/platform/notifications/daily',
  'get',
  'List MFA-protected daily school notification schedules',
);
operation(
  '/platform/notifications/daily',
  'post',
  'Create a daily school-local notification schedule with an Idempotency-Key',
  'PlatformDailyNotification',
  'UserJWT',
  {
    parameters: [
      {
        name: 'Idempotency-Key',
        in: 'header',
        required: true,
        schema: { type: 'string', minLength: 8, maxLength: 200 },
      },
    ],
    responses: {
      '201': { description: 'Daily schedule ID' },
      '403': { description: 'Super Admin with MFA required' },
      '409': { description: 'School is ineligible or the retry key has different details' },
      '422': { description: 'Invalid daily time or message details' },
    },
  },
);
operation(
  '/platform/notifications/daily/{id}/cancel',
  'post',
  'Stop future daily occurrences',
  undefined,
  'UserJWT',
  {
    parameters: [
      { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
    ],
    responses: {
      '204': { description: 'Daily schedule stopped' },
      '403': { description: 'Super Admin with MFA required' },
      '409': { description: 'Schedule unavailable or already stopped' },
    },
  },
);
operation(
  '/platform/plans/{id}',
  'patch',
  'Edit defined plan features/limits; reason and MFA required',
);
operation(
  '/platform/schools/{id}/subscription',
  'patch',
  'Edit subscription; omitted overrides and grace period are preserved',
);
operation(
  '/platform/schools/{id}/administrator-invitation',
  'post',
  'Invite first School Admin only; email side effect, verified email acceptance and MFA',
  'FirstSchoolAdministrator',
);
operation(
  '/platform/schools/{id}/administrator-invitation/{invitation}/cancel',
  'post',
  'Cancel first-admin invitation before acceptance; MFA required',
);
operation(
  '/platform/support-grants/{id}/{feature}',
  'get',
  'Approved, scoped, paginated support read; live grant lock and audit in one transaction',
);
const resultSchoolHeader = {
  name: 'X-School-Id',
  in: 'header',
  required: true,
  schema: { type: 'string', format: 'uuid' },
};
const resultIdParameter = (name: string, location: 'path' | 'query', required = true) => ({
  name,
  in: location,
  required,
  schema: { type: 'string', format: 'uuid' },
});
operation(
  '/results/examinations',
  'get',
  'School Admin and Principal examination catalogue with session cohort identifiers',
  undefined,
  'UserJWT',
  {
    parameters: [resultSchoolHeader, resultIdParameter('session_id', 'query')],
  },
);
operation(
  '/results/exams/{id}/students',
  'get',
  'School Admin and Principal paginated examination roster',
  undefined,
  'UserJWT',
  {
    parameters: [
      resultSchoolHeader,
      resultIdParameter('id', 'path'),
      { name: 'search', in: 'query', schema: { type: 'string', maxLength: 120 } },
      { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
      { name: 'page_size', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
    ],
  },
);
operation(
  '/results/exams/{id}/students/{student}',
  'get',
  'School Admin and Principal individual result, marks and applicable ranks',
  undefined,
  'UserJWT',
  {
    parameters: [
      resultSchoolHeader,
      resultIdParameter('id', 'path'),
      resultIdParameter('student', 'path'),
    ],
  },
);
operation(
  '/results/analytics',
  'get',
  'School Admin and Principal class, subject, ranking and performance analytics',
  undefined,
  'UserJWT',
  {
    parameters: [
      resultSchoolHeader,
      resultIdParameter('session_id', 'query'),
      resultIdParameter('cohort_id', 'query'),
      resultIdParameter('class_id', 'query', false),
      { name: 'grade', in: 'query', schema: { type: 'string' } },
    ],
  },
);
operation('/results/policy', 'get', 'School Admin and Principal grading policy');
operation(
  '/operations-assistant',
  'post',
  'Answer a supported school operations question or generate a permission-scoped daily brief',
  'OperationsQuestion',
);
const academicParameters = (names: string[]) => [
  resultSchoolHeader,
  ...names.map((name) => resultIdParameter(name, 'query', false)),
];
operation(
  '/academic-intelligence/selection',
  'get',
  'Authorized published result filters',
  undefined,
  'UserJWT',
  { parameters: academicParameters(['student_id']) },
);
operation(
  '/academic-intelligence/performance',
  'get',
  'Published report card and comparable academic history',
  undefined,
  'UserJWT',
  { parameters: academicParameters(['student_id', 'exam_id']) },
);
operation(
  '/academic-intelligence/cohort',
  'get',
  'School or teaching-assignment academic analytics',
  undefined,
  'UserJWT',
  {
    parameters: [
      ...academicParameters(['session_id', 'exam_id', 'class_id', 'subject_id', 'student_id']),
      { name: 'grade', in: 'query', schema: { type: 'string' } },
    ],
  },
);
operation(
  '/academic-intelligence/guidance',
  'post',
  'Generate or retrieve personalized academic advice',
  'AcademicResultSelection',
);
operation(
  '/academic-intelligence/assistant',
  'post',
  'Ask about a student’s authorized academic results',
  'AcademicAssistantQuestion',
);
operation(
  '/academic-intelligence/cohort/insights',
  'post',
  'Generate insights from scoped academic aggregates',
  'AcademicCohortFilters',
);
operation(
  '/academic-intelligence/progress',
  'put',
  'Update own study plan activity progress',
  'AcademicStudyProgress',
);
operation('/academic-intelligence/sharing', 'get', 'Read school class average sharing policy');
operation(
  '/academic-intelligence/sharing',
  'put',
  'Update school class average sharing policy',
  'AcademicSharing',
);
operation(
  '/platform/support-grants/{id}/academic-intelligence',
  'get',
  'Read school-level academic aggregates with an approved marks grant',
  undefined,
  'UserJWT',
  { parameters: [resultIdParameter('id', 'path')] },
);
operation(
  '/results/policy',
  'put',
  'School Admin updates the school grading policy',
  'ResultPolicy',
);
for (const [path, method, summary, schema] of [
  ['/support-requests', 'get', 'Own school support requests; no implied support grant', undefined],
  ['/support-requests', 'post', 'School Admin support intake', 'SupportRequest'],
  ['/platform/support-requests', 'get', 'School support queue', undefined],
  ['/platform/support-requests/{id}', 'patch', 'Platform support response', 'SupportResponse'],
  ['/platform/notices', 'get', 'Metadata-only lifecycle and device escalations', undefined],
  ['/school/security', 'get', 'Read approved school security policy', undefined],
  [
    '/school/security',
    'put',
    'Versioned School Admin policy update with confirmation and verified recovery for stricter MFA',
    'SchoolSecurity',
  ],
  [
    '/school/security/history',
    'get',
    'School Admin only: read immutable school security policy versions',
    undefined,
  ],
  [
    '/school/security/audit',
    'get',
    'School Admin only: read scoped, sanitized security events',
    undefined,
  ],
  ['/analytics', 'get', 'Current authorized academic and attendance aggregates', undefined],
  ['/attendance/events', 'get', 'Scoped raw movement history', undefined],
  [
    '/attendance/events/{id}/reconcile',
    'post',
    'Request review without rewriting the raw event',
    'Reconciliation',
  ],
  ['/attendance/reviews', 'get', 'Scoped review queue', undefined],
  ['/profile/family', 'get', 'Own permitted family profile', undefined],
  ['/profile/preferences', 'get', 'Parent lock-screen privacy', undefined],
  ['/profile/preferences', 'put', 'Update parent privacy', 'NotificationPrivacy'],
  ['/exports', 'get', 'School Admin exports', undefined],
  ['/exports', 'post', 'Request consistent full-school export', 'SchoolExport'],
  ['/exports/{id}', 'get', 'Current authorized export manifest', undefined],
  ['/exports/{id}/files/{index}', 'get', 'Authorized private export object', undefined],
  ['/offboarding', 'get', 'Own school closure proposal', undefined],
  ['/offboarding/{id}/approve', 'post', 'School Admin contractual approval', undefined],
  ['/usage', 'get', 'Own persisted daily usage', undefined],
  [
    '/organization/campuses',
    'get',
    'Same organization campuses with explicit membership',
    undefined,
  ],
  ['/notifications/{id}/retry', 'post', 'Admin retry with reason', 'Reconciliation'],
  ['/devices/{id}/health', 'get', 'Paginated device health history', undefined],
  ['/platform/audit', 'get', 'Platform metadata audit only', undefined],
  ['/platform/usage', 'get', 'Persisted platform usage', undefined],
  ['/platform/organizations', 'get', 'Campus groups', undefined],
  ['/platform/organizations', 'post', 'Create campus group', undefined],
  [
    '/platform/schools/{id}/organization',
    'patch',
    'Associate Enterprise campus; never grants membership',
    'CampusAssociation',
  ],
  ['/platform/offboarding', 'get', 'School closure review', undefined],
  [
    '/platform/schools/{id}/offboarding',
    'post',
    'Propose contractual export/retention windows',
    undefined,
  ],
  [
    '/platform/offboarding/{id}/close',
    'post',
    'Close after distinct school approval and device synchronization',
    undefined,
  ],
  ['/platform/offboarding/{id}/hold', 'post', 'Record legal hold decision', undefined],
  [
    '/platform/offboarding/{id}/purge',
    'post',
    'Queue approved operational-data deletion',
    undefined,
  ],
] as const)
  operation(path, method, summary, schema);
for (const name of [
  'students',
  'parents',
  'teachers',
  'student_parents',
  'teacher_class_assignments',
])
  operation('/imports/' + name, 'post', 'Validate or atomically import up to 500 named records');
for (const name of [
  'academic_sessions',
  'classes',
  'subjects',
  'exams',
  'assignments',
  'timetable_entries',
  'school_holidays',
  'announcements',
  'teacher_class_assignments',
])
  operation(
    '/resources/' + name + '/{id}/retire',
    'post',
    'Retire record; preserve history',
    'Retirement',
  );
operation(
  '/platform/firmware-releases',
  'get',
  'Paginated immutable signed release metadata; platform MFA',
);
operation(
  '/platform/firmware-releases',
  'post',
  'Publish disabled signed image; approved RSA-3072 public key required',
  undefined,
  'UserJWT',
  {
    requestBody: {
      required: true,
      content: {
        'multipart/form-data': {
          schema: {
            type: 'object',
            required: ['image', 'manifest'],
            properties: {
              image: {
                type: 'string',
                format: 'binary',
                description: 'ESP-IDF signed app image; 1024..1245184 bytes',
              },
              manifest: { type: 'string', description: 'JSON encoding of FirmwareManifest' },
            },
            additionalProperties: false,
          },
        },
      },
    },
    responses: {
      '201': { description: 'Immutable release published, enabled=false' },
      '413': { description: 'Image exceeds application partition size' },
      '422': { description: 'Invalid manifest, hash, signature or image' },
      '403': { description: 'Platform MFA required' },
      '503': { description: 'Signing configuration or private storage unavailable' },
    },
  },
);
operation(
  '/platform/firmware-releases/{version}',
  'patch',
  'Enable accepted release or disable future offers',
  'FirmwareApproval',
);
operation(
  '/platform/devices/{id}/hardware',
  'patch',
  'Record physical hardware verification; never infer from device name',
  'HardwareVerification',
);
operation(
  '/platform/devices/{id}/ota',
  'post',
  'Assign accepted release or withdraw reader assignment',
  'FirmwareAssignment',
);
operation(
  '/device/ota/image/{version}',
  'get',
  'Assigned reader authenticated image download; SHA-256 checked',
  '',
  'DeviceCredential',
  {
    responses: {
      '200': {
        description: 'Private signed application bytes',
        content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } },
      },
      '404': { description: 'No matching active assignment' },
      '503': { description: 'Storage unavailable or integrity failed' },
    },
  },
);
for (const [path, method, summary, schema] of [
  ['/fees/options', 'get', 'Accessible fee year and class choices', ''],
  ['/fees/students', 'get', 'Paginated authorized fee students; academic_session_id required', ''],
  [
    '/fees/students/{id}',
    'get',
    'Authoritative academic/transport statement and payment history; academic_session_id required',
    '',
  ],
  [
    '/fees/assessments/{id}',
    'get',
    'Authorized installment lookup for existing student-profile payment links',
    '',
  ],
  ['/fees/payments/{id}', 'get', 'Authorized immutable receipt and reversal status', ''],
  [
    '/fees/payments/{id}/receipt',
    'get',
    'Download official PDF receipt for an authorized fee payment',
    '',
  ],
  [
    '/fees/payments/{id}/update',
    'post',
    'Atomically supersede/update payment metadata or status with audit correction log',
    'FeePaymentUpdate',
  ],
  ['/fees/online/status', 'get', 'Public online payment gateway availability status', ''],
  [
    '/fees/online/orders',
    'post',
    'Create a verified-pending online payment gateway order without marking fees paid',
    'FeeOnlineOrder',
  ],
  [
    '/fees/online/verify',
    'post',
    'Cryptographically verify and settle an online fee payment order',
    'FeeOnlineVerify',
  ],
  ['/fees/gateway', 'get', 'Read non-secret online gateway & automation configuration', ''],
  [
    '/fees/gateway',
    'post',
    'School Admin only: configure payment gateway credentials, auto-reminders and late fees',
    'FeeGatewayConfig',
  ],
  [
    '/fees/structures',
    'get',
    'Paginated class fee versions; academic_session_id and grade required',
    '',
  ],
  [
    '/fees/structures',
    'post',
    'Create an immutable class-wide or section fee version',
    'FeeStructure',
  ],
  [
    '/fees/student-structures',
    'get',
    'List student-specific custom fee structures; student_id required',
    '',
  ],
  [
    '/fees/student-structures',
    'post',
    'Create and optionally auto-generate a student-specific fee structure version',
    'FeeStudentStructure',
  ],
  ['/fees/concessions', 'get', 'List student scholarships, discounts and concessions', ''],
  [
    '/fees/concessions',
    'post',
    'Create standing student discount/scholarship/concession and apply to unpaid dues',
    'FeeStudentConcession',
  ],
  [
    '/fees/concessions/{id}/deactivate',
    'post',
    'Deactivate a standing student concession with reason',
    'FeeCorrection',
  ],
  [
    '/fees/adjustments',
    'post',
    'Apply discount, scholarship, concession or late fee to a fee installment',
    'FeeAdjustment',
  ],
  [
    '/fees/adjustments/{id}/reverse',
    'post',
    'Reverse an applied fee adjustment with audit reason',
    'FeeAdjustmentReversal',
  ],
  [
    '/fees/assessments/preview',
    'post',
    'Preview only unassessed enrollment installments',
    'FeeAssessment',
  ],
  [
    '/fees/assessments',
    'post',
    'Idempotently assess class-section or student without rewriting prior charges',
    'FeeAssessment',
  ],
  [
    '/fees/assessments/auto-generate',
    'post',
    'Idempotently generate dues from all auto-generate class and student structures',
    '',
  ],
  [
    '/fees/assessments/{id}/void',
    'post',
    'Void an unpaid assessment with audit reason',
    'FeeCorrection',
  ],
  [
    '/fees/payments',
    'post',
    'Record balanced multi-installment payment; required durable Idempotency-Key; manual receipt override School Admin-only',
    'FeeCollection',
  ],
  [
    '/fees/payments/{id}/reverse',
    'post',
    'Reverse full payment with immutable original receipt; required Idempotency-Key',
    'FeeCorrection',
  ],
  ['/fees/routes', 'get', 'List transport routes for authorized school staff', ''],
  ['/fees/routes', 'post', 'Create transport route', 'FeeTransportRoute'],
  [
    '/fees/routes/{id}',
    'patch',
    'Edit or deactivate route; posted student prices unchanged',
    'FeeTransportRoute',
  ],
  [
    '/fees/transport',
    'post',
    'Assign service and assess transport installments; required Idempotency-Key',
    'FeeTransportAssignment',
  ],
  [
    '/fees/transport/{id}/end',
    'post',
    'End service; reason plus ended_on date; void future unpaid installments',
    'FeeTransportEnd',
  ],
  [
    '/fees/reports',
    'get',
    'Staff-only year/class/section/student/category summaries, paginated assessments and date-wise net collections',
    '',
  ],
  [
    '/fees/reports/export',
    'get',
    'Staff-only Excel-compatible CSV JSON download; max 10000 rows, spreadsheet formula protection',
    '',
  ],
] as const)
  operation(path, method, summary, schema || undefined);
for (const path of [
  '/fees/students',
  '/fees/students/{id}',
  '/fees/structures',
  '/fees/reports',
  '/fees/reports/export',
]) {
  const op = paths[path].get as { parameters: unknown[] };
  const fields =
    path === '/fees/structures'
      ? ['academic_session_id', 'grade', 'page', 'page_size']
      : path === '/fees/students/{id}'
        ? ['academic_session_id']
        : path.startsWith('/fees/reports')
          ? [
              'academic_session_id',
              'grade',
              'class_id',
              'student_id',
              'category',
              'search',
              'from',
              'to',
              'page',
              'page_size',
            ]
          : ['academic_session_id', 'grade', 'class_id', 'search', 'page', 'page_size'];
  for (const name of fields)
    op.parameters.push({
      name,
      in: 'query',
      required:
        (name === 'academic_session_id' && !path.startsWith('/fees/reports')) ||
        (path === '/fees/structures' && name === 'grade'),
      schema: name.endsWith('_id')
        ? { type: 'string', format: 'uuid' }
        : name === 'page' || name === 'page_size'
          ? { type: 'integer', minimum: 1, ...(name === 'page_size' ? { maximum: 100 } : {}) }
          : name === 'from' || name === 'to'
            ? { type: 'string', format: 'date' }
            : { type: 'string' },
    });
}
for (const path of [
  '/fees/payments',
  '/fees/payments/{id}/reverse',
  '/fees/payments/{id}/update',
  '/fees/transport',
  '/fees/student-structures',
]) {
  const op = paths[path].post as { parameters: unknown[] };
  op.parameters.push({
    name: 'Idempotency-Key',
    in: 'header',
    required: true,
    schema: { type: 'string', minLength: 8, maxLength: 200, pattern: '^[a-zA-Z0-9:_-]+$' },
  });
}
for (const [path, methods] of Object.entries(paths))
  for (const op of Object.values(methods)) {
    const o = op as {
      parameters: { name: string; in: string; required?: boolean; schema: unknown }[];
    };
    for (const m of path.matchAll(/\{([^}]+)\}/g))
      if (!o.parameters.some((p) => p.in === 'path' && p.name === m[1]))
        o.parameters.push({
          name: m[1],
          in: 'path',
          required: true,
          schema:
            m[1] === 'version'
              ? { type: 'string', pattern: '^\\d{1,5}\\.\\d{1,5}\\.\\d{1,5}$' }
              : m[1] === 'index'
                ? { type: 'integer', minimum: 0 }
                : m[1] === 'feature'
                  ? { type: 'string', enum: ['students', 'attendance', 'marks', 'fees'] }
                  : { type: 'string', format: 'uuid' },
        });
  }
const spec = {
  openapi: '3.1.0',
  info: {
    title: 'Vidyalayaa REST & NFC Device API',
    version: '1.0.0',
    description:
      'SAS v1.0. All paths are relative to /api/v1. School selection is never authority. Zod refinements (ordering and window consistency) execute on the server in addition to this JSON Schema.',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      UserJWT: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      DeviceCredential: {
        type: 'http',
        scheme: 'bearer',
        description: 'Per-device random bearer secret plus required X-Device-Id',
      },
    },
    schemas: Object.fromEntries(Object.entries(schemas).map(([k, v]) => [k, json(v)])),
  },
  paths,
};
await mkdir('docs/api', { recursive: true });
await writeFile('docs/api/openapi.json', JSON.stringify(spec, null, 2) + '\n');
console.info('Generated OpenAPI from shared Zod contracts.');

await writeFile(
  'firmware/include/protocol.generated.h',
  `// Generated by npm run contracts. Do not edit.\n#pragma once\n#define VIDYALAYAA_PROTOCOL_VERSION ${deviceProtocol.version}\n#define VIDYALAYAA_MAX_BATCH_EVENTS ${deviceProtocol.maxBatchEvents}\n#define VIDYALAYAA_DEVICE_CODE_MAX ${deviceProtocol.maxDeviceCodeLength}\n`,
);

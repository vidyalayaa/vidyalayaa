import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, useAuth } from '../../lib/auth';
import { useRows } from '../../lib/use-records';
import { Button } from '../../components/ui/button';
import { PageHeading, Panel, DataTable, Loading, ErrorState, Empty, AttendanceTabs } from '../../components/common';
import { ActionDialog } from '../../components/ActionDialog';
import RecordSelect from '../../components/RecordSelect';
import Pagination from '../../components/Pagination';
import { display } from '../../lib/utils';

export function AttendanceHistory() {
  const a = useAuth(),
    [student, setStudent] = useState(''),
    [date, setDate] = useState(''),
    [review, setReview] = useState(false),
    [selected, setSelected] = useState<Record<string, unknown> | null>(null);
  const q = useRows(
    `/attendance/events?${student ? 'student_id=' + student + '&' : ''}${date ? 'date=' + date + '&' : ''}${review ? 'review=1' : ''}`,
  );
  return (
    <>
      <PageHeading
        title="Every arrival. Every departure."
        description="A history of recorded events, within your current access."
      />
      <AttendanceTabs active="history" />
      <Panel
        title="Movement history"
        action={
          a.me?.school?.permissions.includes('attendance.correct_approve') ? (
            <label className="flex gap-2">
              <input
                type="checkbox"
                checked={review}
                onChange={(e) => setReview(e.target.checked)}
              />
              Needs review
            </label>
          ) : undefined
        }
      >
        <div className="table-toolbar flex flex-wrap gap-4">
          <div className="w-64">
            <label className="field-label" htmlFor="event-student">
              Student
            </label>
            <RecordSelect
              id="event-student"
              name="student_id"
              endpoint="/resources/students"
              value={student}
              onChange={setStudent}
              optional
              label="student"
            />
          </div>
          <div>
            <label className="field-label" htmlFor="event-date">
              Date
            </label>
            <input
              id="event-date"
              className="input"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </div>
        {q.isLoading ? (
          <Loading />
        ) : q.error ? (
          <ErrorState error={q.error} retry={() => q.refetch()} />
        ) : q.data?.data.length ? (
          <DataTable
            rows={q.data.data}
            columns={[
              'first_name',
              'student_code',
              'effective_ts',
              'device_name',
              'location_type',
              'outcome',
              'timestamp_trust',
            ]}
            actions={
              a.me?.school?.permissions.includes('attendance.correct_approve')
                ? (row) =>
                    ['QUARANTINED_TIMESTAMP', 'STORED_PENDING_RULES'].includes(
                      String(row.outcome),
                    ) ? (
                      <Button variant="outline" size="sm" onClick={() => setSelected(row)}>
                        Request reconciliation
                      </Button>
                    ) : null
                : undefined
            }
          />
        ) : (
          <Empty title="No events in this view" description="Try another student or date." />
        )}
        <Pagination
          page={q.page}
          total={q.data?.total}
          pageSize={q.data?.page_size}
          onPage={q.setPage}
        />
      </Panel>
      {a.me?.school?.permissions.includes('attendance.correct_approve') && <ReviewRequests />}
      {selected && (
        <ActionDialog
          open
          close={() => setSelected(null)}
          title="Request event reconciliation"
          endpoint={`/attendance/events/${selected.id}/reconcile`}
          fields={[{ key: 'reason', type: 'textarea' }]}
        />
      )}
    </>
  );
}
function ReviewRequests() {
  const q = useRows('/attendance/reviews');
  return (
    <Panel
      title="Reconciliation requests"
      subtitle="Raw timestamps remain unchanged. Missing clock or schedule evidence requires further information."
    >
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorState error={q.error} retry={() => q.refetch()} />
      ) : (
        <DataTable
          rows={q.data?.data || []}
          columns={['created_at', 'reason', 'status', 'result_code']}
        />
      )}
      <Pagination
        page={q.page}
        total={q.data?.total}
        pageSize={q.data?.page_size}
        onPage={q.setPage}
      />
    </Panel>
  );
}
export function FamilyProfile() {
  const a = useAuth(),
    q = useQuery({
      queryKey: [a.school, 'family-profile'],
      queryFn: () =>
        api<{ profile: Record<string, unknown> | null; children: Record<string, unknown>[] }>(
          '/profile/family',
        ),
      enabled: ['parent', 'student'].includes(a.me?.school?.role || ''),
    });
  if (!['parent', 'student'].includes(a.me?.school?.role || '')) return null;
  return (
    <Panel
      title="Your family records"
      subtitle="Your school controls the authorized links and contact records."
    >
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorState error={q.error} retry={() => q.refetch()} />
      ) : (
        <div className="settings-body">
          {q.data?.profile && (
            <dl className="grid gap-3 sm:grid-cols-3">
              {['full_name', 'email', 'phone'].map((k) => (
                <div key={k}>
                  <dt className="field-label">{k.replace('_', ' ')}</dt>
                  <dd>{display(q.data!.profile![k])}</dd>
                </div>
              ))}
            </dl>
          )}
          <DataTable
            rows={q.data?.children || []}
            columns={['student_code', 'first_name', 'last_name']}
          />
        </div>
      )}
    </Panel>
  );
}
interface AcademicRow {
  grade: string;
  section: string;
  subject: string;
  students: number;
  assessments: number;
  percentage: number | string | null;
}

interface AttendanceMonthRow {
  month: string;
  records: number;
  present: number;
  absent: number;
}

function scoreColor(pct: number | null) {
  if (pct === null || !Number.isFinite(pct)) return 'var(--muted)';
  if (pct >= 75) return 'var(--success-ink)';
  if (pct >= 50) return 'var(--warning-ink)';
  return 'var(--danger-ink)';
}

function scoreBadgeClass(pct: number | null) {
  if (pct === null || !Number.isFinite(pct)) return 'badge badge-neutral';
  if (pct >= 75) return 'badge badge-green';
  if (pct >= 50) return 'badge badge-amber';
  return 'badge badge-red';
}

function formatMonth(isoDate: string) {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return isoDate;
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])));
}

function Meter({ pct }: { pct: number | null }) {
  const clamped = pct !== null && Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  return (
    <div className="flex items-center justify-end gap-2.5">
      <div
        aria-hidden="true"
        className="hidden h-2 w-24 overflow-hidden rounded-full sm:block"
        style={{ background: 'var(--surface-muted)' }}
      >
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${clamped}%`, background: scoreColor(pct) }}
        />
      </div>
      <span className={scoreBadgeClass(pct)} style={{ fontVariantNumeric: 'tabular-nums' }}>
        {pct !== null && Number.isFinite(pct) ? `${pct.toFixed(2)}%` : '—'}
      </span>
    </div>
  );
}

export function AcademicOverview() {
  const a = useAuth(),
    [student, setStudent] = useState(''),
    [selectedClass, setSelectedClass] = useState(''),
    family = ['parent', 'student'].includes(a.me?.school?.role || ''),
    q = useQuery({
      queryKey: [a.school, 'academic-overview', student],
      queryFn: () =>
        api<{ academics: AcademicRow[]; attendance: AttendanceMonthRow[] }>(
          '/analytics' + (student ? '?student_id=' + student : ''),
        ),
      enabled: !!a.me?.school?.permissions.includes('marks.read'),
    });

  const academics = q.data?.academics || [];
  const attendance = q.data?.attendance || [];

  const classMap = new Map<string, { label: string; rows: AcademicRow[] }>();
  for (const row of academics) {
    const key = `${row.grade}-${row.section}`;
    const existing = classMap.get(key);
    if (existing) existing.rows.push(row);
    else classMap.set(key, { label: `Grade ${row.grade} · Section ${row.section}`, rows: [row] });
  }
  const classGroups = Array.from(classMap.entries()).map(([key, g]) => {
    const totalAssessments = g.rows.reduce((s, r) => s + Number(r.assessments || 0), 0);
    const weightedSum = g.rows.reduce(
      (s, r) =>
        r.percentage !== null && Number.isFinite(Number(r.percentage))
          ? s + Number(r.percentage) * Number(r.assessments || 0)
          : s,
      0,
    );
    const avg = totalAssessments > 0 ? weightedSum / totalAssessments : null;
    return { key, ...g, totalAssessments, avg };
  });

  const activeClassKey = selectedClass && classMap.has(selectedClass) ? selectedClass : '';
  const visibleGroups = activeClassKey
    ? classGroups.filter((g) => g.key === activeClassKey)
    : classGroups;

  const overallAssessments = academics.reduce((s, r) => s + Number(r.assessments || 0), 0);
  const overallWeighted = academics.reduce(
    (s, r) =>
      r.percentage !== null && Number.isFinite(Number(r.percentage))
        ? s + Number(r.percentage) * Number(r.assessments || 0)
        : s,
    0,
  );
  const overallAvg = overallAssessments > 0 ? overallWeighted / overallAssessments : null;

  const attTotals = attendance.reduce(
    (acc, r) => ({
      records: acc.records + Number(r.records || 0),
      present: acc.present + Number(r.present || 0),
      absent: acc.absent + Number(r.absent || 0),
    }),
    { records: 0, present: 0, absent: 0 },
  );
  const attRate = attTotals.records > 0 ? (attTotals.present / attTotals.records) * 100 : null;

  return (
    <div className="space-y-5">
      <Panel
        title={family ? 'Learning and progress' : 'Academic performance'}
        subtitle="Published assessments only. Percentages use recorded scores and exam maxima; missing subjects are not treated as zero."
      >
        {family && (
          <div className="table-toolbar max-w-sm">
            <label className="field-label" htmlFor="progress-student">
              Student
            </label>
            <RecordSelect
              id="progress-student"
              name="student_id"
              endpoint="/resources/students"
              value={student}
              onChange={(val) => {
                setStudent(val);
                setSelectedClass('');
              }}
              optional
              label="student"
            />
          </div>
        )}
        {q.isLoading ? (
          <Loading />
        ) : q.error ? (
          <ErrorState error={q.error} retry={() => q.refetch()} />
        ) : !academics.length ? (
          <Empty title="No published assessment results yet" />
        ) : (
          <div className="space-y-5 p-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['Classes', String(classGroups.length)],
                ['Subject records', String(academics.length)],
                ['Assessments', String(overallAssessments)],
                ['Avg. score', overallAvg !== null ? `${overallAvg.toFixed(2)}%` : '—'],
              ].map(([k, v]) => (
                <div
                  key={k}
                  className="rounded-xl border border-line px-4 py-3"
                  style={{ background: 'var(--surface-muted)' }}
                >
                  <p className="text-xs" style={{ color: 'var(--muted)' }}>
                    {k}
                  </p>
                  <p
                    className="mt-1 text-lg font-semibold"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {v}
                  </p>
                </div>
              ))}
            </div>

            {classGroups.length > 1 && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by class">
                <Button
                  size="sm"
                  variant={!activeClassKey ? 'lime' : 'outline'}
                  onClick={() => setSelectedClass('')}
                >
                  All classes
                </Button>
                {classGroups.map((g) => (
                  <Button
                    key={g.key}
                    size="sm"
                    variant={activeClassKey === g.key ? 'lime' : 'outline'}
                    onClick={() => setSelectedClass(g.key)}
                  >
                    {g.label}
                  </Button>
                ))}
              </div>
            )}

            <div className="space-y-4">
              {visibleGroups.map((group) => (
                <div
                  key={group.key}
                  className="overflow-hidden rounded-xl border border-line"
                  style={{ background: 'var(--surface)' }}
                >
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3"
                    style={{ background: 'var(--surface-muted)' }}
                  >
                    <div>
                      <h3 className="text-sm font-semibold">{group.label}</h3>
                      <p className="text-xs" style={{ color: 'var(--muted)' }}>
                        {group.rows.length} subject{group.rows.length === 1 ? '' : 's'} ·{' '}
                        {group.totalAssessments} assessment
                        {group.totalAssessments === 1 ? '' : 's'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span style={{ color: 'var(--muted)' }}>Class avg</span>
                      <span
                        className={scoreBadgeClass(group.avg)}
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                      >
                        {group.avg !== null ? `${group.avg.toFixed(2)}%` : '—'}
                      </span>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr
                          className="border-b border-line text-left text-xs"
                          style={{ color: 'var(--muted)' }}
                        >
                          <th scope="col" className="px-4 py-2.5 font-medium">
                            Subject
                          </th>
                          <th scope="col" className="px-4 py-2.5 text-right font-medium">
                            Students
                          </th>
                          <th scope="col" className="px-4 py-2.5 text-right font-medium">
                            Assessments
                          </th>
                          <th scope="col" className="px-4 py-2.5 text-right font-medium">
                            Percentage
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.rows.map((row) => {
                          const pct = row.percentage !== null ? Number(row.percentage) : null;
                          return (
                            <tr
                              key={`${group.key}-${row.subject}`}
                              className="border-b border-line last:border-b-0"
                            >
                              <td className="px-4 py-3 font-medium">{row.subject}</td>
                              <td
                                className="px-4 py-3 text-right"
                                style={{ fontVariantNumeric: 'tabular-nums' }}
                              >
                                {row.students}
                              </td>
                              <td
                                className="px-4 py-3 text-right"
                                style={{ fontVariantNumeric: 'tabular-nums' }}
                              >
                                {row.assessments}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <Meter pct={pct} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Panel>

      {!!attendance.length && (
        <Panel
          title="Monthly attendance summary"
          subtitle="Recorded daily attendance over the last 6 months."
        >
          <div className="space-y-5 p-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div
                className="rounded-xl border border-line px-4 py-3"
                style={{ background: 'var(--surface-muted)' }}
              >
                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                  Total records
                </p>
                <p
                  className="mt-1 text-lg font-semibold"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {attTotals.records}
                </p>
              </div>
              <div
                className="rounded-xl border border-line px-4 py-3"
                style={{ background: 'var(--surface-muted)' }}
              >
                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                  Present
                </p>
                <p
                  className="mt-1 text-lg font-semibold"
                  style={{ color: 'var(--success-ink)', fontVariantNumeric: 'tabular-nums' }}
                >
                  {attTotals.present}
                </p>
              </div>
              <div
                className="rounded-xl border border-line px-4 py-3"
                style={{ background: 'var(--surface-muted)' }}
              >
                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                  Absent
                </p>
                <p
                  className="mt-1 text-lg font-semibold"
                  style={{ color: 'var(--danger-ink)', fontVariantNumeric: 'tabular-nums' }}
                >
                  {attTotals.absent}
                </p>
              </div>
              <div
                className="rounded-xl border border-line px-4 py-3"
                style={{ background: 'var(--surface-muted)' }}
              >
                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                  Attendance rate
                </p>
                <p
                  className="mt-1 text-lg font-semibold"
                  style={{ color: scoreColor(attRate), fontVariantNumeric: 'tabular-nums' }}
                >
                  {attRate !== null ? `${attRate.toFixed(1)}%` : '—'}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr
                    className="border-b border-line text-left text-xs"
                    style={{ background: 'var(--surface-muted)', color: 'var(--muted)' }}
                  >
                    <th scope="col" className="px-4 py-2.5 font-medium">
                      Month
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-medium">
                      Records
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-medium">
                      Present
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-medium">
                      Absent
                    </th>
                    <th scope="col" className="px-4 py-2.5 text-right font-medium">
                      Attendance rate
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {attendance.map((row) => {
                    const rate =
                      Number(row.records) > 0
                        ? (Number(row.present) / Number(row.records)) * 100
                        : null;
                    return (
                      <tr key={row.month} className="border-b border-line last:border-b-0">
                        <td className="px-4 py-3 font-medium">{formatMonth(row.month)}</td>
                        <td
                          className="px-4 py-3 text-right"
                          style={{ fontVariantNumeric: 'tabular-nums' }}
                        >
                          {row.records}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span
                            className="badge badge-green"
                            style={{ fontVariantNumeric: 'tabular-nums' }}
                          >
                            {row.present}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span
                            className={Number(row.absent) > 0 ? 'badge badge-red' : 'badge badge-neutral'}
                            style={{ fontVariantNumeric: 'tabular-nums' }}
                          >
                            {row.absent}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Meter pct={rate} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}

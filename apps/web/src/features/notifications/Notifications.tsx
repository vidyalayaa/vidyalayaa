import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, ChevronDown, ChevronUp, Layers, Send, Settings2 } from 'lucide-react';
import {
  customNotificationSchema,
  notificationRoles,
  schoolNotificationKinds,
  type NotificationMember,
  type NotificationPreview,
  type SchoolNotificationSettings,
} from '@vidyalayaa/contracts';
import { api, useAuth } from '../../lib/auth';
import { enablePush, disablePush } from '../../lib/push';
import { label, display } from '../../lib/utils';
import { PageHeading, Panel, Badge, Loading, ErrorState } from '../../components/common';
import { Button } from '../../components/ui/button';
import { Dialog } from '../../components/ui/dialog';

type Page<T> = {
  data: T[];
  total: number;
  page: number;
  page_size: number;
  enabled_channels?: string[];
};
type BatchTotals = {
  batches: number;
  items: number;
  accepted: number;
  failed: number;
  expired: number;
  suppressed: number;
  pending: number;
};
type BatchPage = Page<BatchNotice> & { totals?: BatchTotals };
interface NoticePayload {
  title?: string;
  body?: string;
  attendance_status?: string;
  attendance_date?: string;
  statuses?: string[];
  amount?: string | number;
  amount_due?: string | number;
  amount_paid?: string | number;
  currency?: string;
  receipt_no?: string;
  due_on?: string;
  subscription_status?: string;
}
interface Notice {
  id: string;
  kind: string;
  status: string;
  created_at: string;
  sent_at?: string;
  last_error?: string;
  cancelled_at?: string;
  payload: NoticePayload;
  student_name?: string | null;
  is_bulk?: boolean;
  recipients?: number;
  accepted?: number;
  failed?: number;
  expired?: number;
  suppressed?: number;
  pending?: number;
  channel?: string;
  full_name?: string;
  email?: string;
}
interface BatchNotice {
  batch_key: string;
  kind: string;
  batch_at: string;
  first_created_at: string;
  last_activity_at: string;
  item_count: number;
  student_count: number;
  recipients: number;
  accepted: number;
  failed: number;
  expired: number;
  suppressed: number;
  pending: number;
  status: string;
  outbox_id: string | null;
  payload: NoticePayload;
}
type InboxGroup =
  | { type: 'single'; key: string; date: string; item: Notice }
  | { type: 'bulk'; key: string; date: string; kind: string; items: Notice[]; created_at: string };

const categories = [
  { key: '', label: 'All' },
  { key: 'MESSAGES', label: 'Messages' },
  { key: 'ATTENDANCE', label: 'Attendance' },
  { key: 'FEES', label: 'Fees' },
  { key: 'SYSTEM', label: 'System' },
] as const;

function categoryLabel(kind: string) {
  if (['STUDENT_ARRIVED', 'STUDENT_DEPARTED', 'STUDENT_ABSENT', 'ATTENDANCE_CORRECTED'].includes(kind))
    return 'Attendance';
  if (['FEE_REMINDER', 'FEE_PAYMENT_RECEIVED'].includes(kind)) return 'Fees';
  if (['CUSTOM', 'ANNOUNCEMENT', 'HOMEWORK'].includes(kind)) return 'Messages';
  if (['DEVICE_ALERT', 'SUBSCRIPTION_UPDATE'].includes(kind)) return 'System';
  return 'Other';
}

function statusText(status: string) {
  switch (status) {
    case 'SENT':
      return 'SENT';
    case 'EXPIRED_STALE':
      return 'EXPIRED';
    case 'SUPPRESSED':
      return 'SKIPPED';
    case 'FAILED':
      return 'FAILED';
    case 'DEAD':
      return 'DEAD';
    case 'PENDING':
      return 'PENDING';
    case 'PROCESSING':
      return 'PROCESSING';
    case 'COMPLETED':
      return 'COMPLETED';
    case 'CANCELLED':
      return 'CANCELLED';
    default:
      return status;
  }
}

function formatSummary(n: { kind: string; payload?: NoticePayload }) {
  const p = n.payload || {};
  if (n.kind === 'CUSTOM') return p.body || '';
  if (n.kind === 'HOMEWORK') return p.title ? `Homework diary updated: ${p.title}` : 'Homework diary updated.';
  if (n.kind === 'ANNOUNCEMENT') return p.body || (p.title ? `Announcement: ${p.title}` : 'New school announcement.');
  if (n.kind === 'ATTENDANCE_CORRECTED') {
    const st = p.attendance_status ? label(p.attendance_status) : p.statuses?.length ? p.statuses.map(label).join(', ') : '';
    const dt = p.attendance_date ? ` (${p.attendance_date})` : '';
    return st ? `Attendance updated to ${st}${dt}.` : `Attendance record updated${dt}.`;
  }
  if (n.kind === 'STUDENT_ARRIVED')
    return p.attendance_status === 'LATE' ? 'Student arrived late at school.' : 'Student arrived at school.';
  if (n.kind === 'STUDENT_DEPARTED') return 'Student departed from school.';
  if (n.kind === 'STUDENT_ABSENT')
    return p.attendance_date ? `Student marked absent (${p.attendance_date}).` : 'Student marked absent.';
  if (n.kind === 'FEE_PAYMENT_RECEIVED') {
    const parts = [
      p.amount !== undefined ? `${p.currency || ''} ${Number(p.amount).toFixed(2)}`.trim() : '',
      p.receipt_no ? `Receipt ${p.receipt_no}` : '',
    ].filter(Boolean);
    return parts.length ? `Fee payment received (${parts.join(' · ')}).` : 'Fee payment received.';
  }
  if (n.kind === 'FEE_REMINDER') {
    const due = Number(p.amount_due || 0) - Number(p.amount_paid || 0);
    const dt = p.due_on ? ` due ${String(p.due_on).slice(0, 10)}` : '';
    return p.amount_due !== undefined
      ? `Fee balance ${p.currency || ''} ${due.toFixed(2)}${dt}.`.trim()
      : `Fee reminder${dt}.`;
  }
  if (n.kind === 'DEVICE_ALERT') return 'A school NFC device needs attention.';
  if (n.kind === 'SUBSCRIPTION_UPDATE')
    return p.subscription_status
      ? `School subscription is ${label(p.subscription_status)}.`
      : 'School subscription status updated.';
  return '';
}

function dayKey(iso: string, timezone?: string) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone || undefined,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

function dayHeading(iso: string, timezone?: string) {
  const target = dayKey(iso, timezone);
  const now = dayKey(new Date().toISOString(), timezone);
  const yesterday = dayKey(new Date(Date.now() - 86400000).toISOString(), timezone);
  if (target === now) return 'Today';
  if (target === yesterday) return 'Yesterday';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: timezone || undefined,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

function deliveryCountsText(n: {
  recipients?: number;
  accepted?: number;
  pending?: number;
  expired?: number;
  suppressed?: number;
  failed?: number;
}) {
  const parts: string[] = [];
  if (n.recipients) parts.push(`${n.recipients} recipient(s)`);
  parts.push(`${n.accepted || 0} accepted`);
  if (n.pending) parts.push(`${n.pending} pending`);
  if (n.expired) parts.push(`${n.expired} expired`);
  if (n.suppressed) parts.push(`${n.suppressed} skipped`);
  parts.push(`${n.failed || 0} failed`);
  return parts.join(' · ');
}

function groupInboxItems(items: Notice[], timezone?: string): InboxGroup[] {
  const buckets = new Map<string, Notice[]>();
  const order: string[] = [];
  for (const item of items) {
    const date = dayHeading(item.created_at, timezone);
    const minute = item.created_at.slice(0, 16);
    const key =
      item.kind === 'CUSTOM' || item.kind === 'ANNOUNCEMENT' || item.kind === 'HOMEWORK'
        ? `single:${item.id}`
        : `batch:${date}:${item.kind}:${minute}`;
    const existing = buckets.get(key);
    if (existing) existing.push(item);
    else {
      buckets.set(key, [item]);
      order.push(key);
    }
  }
  return order.map((key) => {
    const group = buckets.get(key)!;
    const first = group[0];
    const date = dayHeading(first.created_at, timezone);
    if (group.length > 1) {
      return {
        type: 'bulk',
        key,
        date,
        kind: first.kind,
        items: group,
        created_at: first.created_at,
      };
    }
    return { type: 'single', key: first.id, date, item: first };
  });
}

const input = 'w-full rounded-xl border border-line bg-surface px-3 py-3 text-sm';
export default function Notifications() {
  const a = useAuth();
  return <SchoolNotifications key={a.school} />;
}
function SchoolNotifications() {
  const a = useAuth(),
    qc = useQueryClient(),
    manage = !!a.me?.school?.permissions.includes('notifications.manage'),
    history = ['school_admin', 'principal'].includes(a.me?.school?.role || '');
  const [tab, setTab] = useState('inbox'),
    [error, setError] = useState(''),
    [success, setSuccess] = useState(''),
    [busy, setBusy] = useState(false);
  const [title, setTitle] = useState(''),
    [body, setBody] = useState(''),
    [audience, setAudience] = useState<'ALL' | 'ROLES' | 'MEMBERS'>('MEMBERS'),
    [roles, setRoles] = useState<string[]>([]),
    [ids, setIds] = useState<string[]>([]),
    [search, setSearch] = useState(''),
    [memberPage, setMemberPage] = useState(1);
  const [preview, setPreview] = useState<NotificationPreview | null>(null),
    [sendKey, setSendKey] = useState(''),
    [page, setPage] = useState(1),
    [kind, setKind] = useState(''),
    [category, setCategory] = useState(''),
    [channelFilter, setChannelFilter] = useState(''),
    [hideSkipped, setHideSkipped] = useState(false),
    [historyScope, setHistoryScope] = useState<'individual' | 'all' | 'bulk'>('individual'),
    [status, setStatus] = useState(''),
    [details, setDetails] = useState<string | null>(null),
    [expandedBatch, setExpandedBatch] = useState<{ key: string; kind: string; batch_at: string } | null>(null),
    [expandedInbox, setExpandedInbox] = useState<Record<string, boolean>>({});
  const [action, setAction] = useState<{ path: string; title: string } | null>(null),
    [reason, setReason] = useState(''),
    [draft, setDraft] = useState<SchoolNotificationSettings | null>(null);
  const members = useQuery({
    queryKey: [a.school, 'notification-members', search, memberPage],
    queryFn: () =>
      api<Page<NotificationMember>>(
        `/notifications/members?search=${encodeURIComponent(search)}&page=${memberPage}&page_size=25`,
      ),
    enabled: manage && tab === 'compose' && audience === 'MEMBERS',
  });
  const settings = useQuery({
    queryKey: [a.school, 'notification-settings'],
    queryFn: () => api<SchoolNotificationSettings>('/notifications/settings'),
    enabled: manage && tab === 'settings',
  });
  const messages = useQuery({
    queryKey: [a.school, 'notification-history', page, kind, status, category, historyScope],
    queryFn: () =>
      api<Page<Notice>>(
        `/notifications/messages?page=${page}&kind=${encodeURIComponent(kind)}&status=${encodeURIComponent(status)}&category=${encodeURIComponent(category)}&scope=${encodeURIComponent(historyScope)}`,
      ),
    enabled: history && tab === 'history',
    refetchInterval: 15000,
  });
  const batches = useQuery({
    queryKey: [a.school, 'notification-batches', page, kind, category],
    queryFn: () =>
      api<BatchPage>(
        `/notifications/batches?page=${page}&kind=${encodeURIComponent(kind)}&category=${encodeURIComponent(category)}`,
      ),
    enabled: history && tab === 'bulk',
    refetchInterval: 15000,
  });
  const batchItems = useQuery({
    queryKey: [
      a.school,
      'notification-batch-items',
      expandedBatch?.kind,
      expandedBatch?.batch_at,
    ],
    queryFn: () =>
      api<Page<Notice>>(
        `/notifications/batches/items?kind=${encodeURIComponent(expandedBatch!.kind)}&batch_at=${encodeURIComponent(expandedBatch!.batch_at)}&page=1&page_size=50`,
      ),
    enabled: history && tab === 'bulk' && !!expandedBatch,
  });
  const inbox = useQuery({
    queryKey: [a.school, 'notification-inbox', page, category, channelFilter, hideSkipped],
    queryFn: () =>
      api<Page<Notice>>(
        `/notifications?page=${page}&category=${encodeURIComponent(category)}&channel=${encodeURIComponent(channelFilter)}&hide_skipped=${hideSkipped ? '1' : ''}`,
      ),
    enabled: tab === 'inbox',
    refetchInterval: 30000,
  });
  const deliveries = useQuery({
    queryKey: [a.school, 'notification-deliveries', details, page],
    queryFn: () => api<Page<Notice>>(`/notifications/messages/${details}/deliveries?page=${page}`),
    enabled: !!details && (tab === 'history' || tab === 'bulk'),
    refetchInterval: 15000,
  });
  const activeChannels =
    (tab === 'bulk' ? batches.data?.enabled_channels : tab === 'history' ? messages.data?.enabled_channels : inbox.data?.enabled_channels) ||
    [];
  const groupedInbox = useMemo(
    () => groupInboxItems(inbox.data?.data || [], a.me?.school?.timezone),
    [inbox.data?.data, a.me?.school?.timezone],
  );
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }
  const invalidate = () =>
    qc.invalidateQueries({
      predicate: (q) =>
        q.queryKey[0] === a.school && String(q.queryKey[1]).startsWith('notification-'),
    });
  const config = draft || settings.data;
  const list =
    details && (tab === 'history' || tab === 'bulk')
      ? deliveries
      : tab === 'history'
        ? messages
        : inbox;
  return (
    <>
      <PageHeading
        title="Notifications"
        description={
          manage
            ? 'Reach your school community and manage school alerts.'
            : 'Updates from your school, all in one place.'
        }
      />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-start gap-3">
          <Bell size={22} />
          <div>
            <h2 className="font-semibold">Notifications on this device</h2>
            <p className="mt-1 text-sm text-stone-600">
              Allow browser notifications to receive school messages through Firebase.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await enablePush();
                setSuccess('Browser notifications enabled for this school.');
                await invalidate();
              })
            }
          >
            Enable notifications
          </Button>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await disablePush();
                setSuccess('Notifications disabled on this device.');
              })
            }
          >
            Disable on this device
          </Button>
        </div>
      </div>
      <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Notification views">
        {[
          ['inbox', 'My notifications'],
          ...(history ? [['bulk', 'Bulk notifications']] : []),
          ...(manage ? [['compose', 'Send notification']] : []),
          ...(history ? [['history', 'School history']] : []),
          ...(manage ? [['settings', 'Automatic alerts']] : []),
        ].map(([key, name]) => (
          <Button
            key={key}
            variant={tab === key ? 'lime' : 'outline'}
            onClick={() => {
              setTab(key);
              setPage(1);
              setDetails(null);
              setExpandedBatch(null);
              setError('');
            }}
          >
            {name}
          </Button>
        ))}
      </div>
      {error && (
        <p role="alert" className="field-error mb-4">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="notice mb-4">
          {success}
        </p>
      )}
      {tab === 'compose' && manage && (
        <Panel
          title="A message for your community"
          subtitle="Select active school accounts. No contact information leaves your school."
        >
          <form
            className="space-y-5 p-5"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const b = customNotificationSchema.parse({
                  title,
                  body,
                  audience,
                  roles,
                  user_ids: ids,
                });
                const p = await api<NotificationPreview>('/notifications/preview', {
                  method: 'POST',
                  body: JSON.stringify(b),
                });
                setPreview(p);
                setSendKey(crypto.randomUUID());
              });
            }}
          >
            <label className="block text-sm">
              Title
              <input
                className={input + ' mt-2'}
                required
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className="block text-sm">
              Message
              <textarea
                className={input + ' mt-2 min-h-32'}
                required
                maxLength={1000}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            </label>
            <label className="block text-sm">
              Send to
              <select
                className={input + ' mt-2'}
                value={audience}
                onChange={(e) => setAudience(e.target.value as typeof audience)}
              >
                <option value="MEMBERS">Selected members</option>
                <option value="ROLES">Selected roles</option>
                <option value="ALL">Entire school</option>
              </select>
            </label>
            {audience === 'ROLES' && (
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Recipient roles</legend>
                <div className="flex flex-wrap gap-4">
                  {notificationRoles.map((role) => (
                    <label key={role} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={roles.includes(role)}
                        onChange={(e) =>
                          setRoles(
                            e.target.checked ? [...roles, role] : roles.filter((x) => x !== role),
                          )
                        }
                      />
                      {label(role)}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {audience === 'ALL' && (
              <p className="notice">
                All active accounts in this school will receive this message.
              </p>
            )}
            {audience === 'MEMBERS' && (
              <div className="space-y-3">
                <label className="block text-sm">
                  Find members
                  <input
                    className={input + ' mt-2'}
                    placeholder="Name or email"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setMemberPage(1);
                    }}
                  />
                </label>
                <p className="text-sm">
                  {ids.length} selected{' '}
                  <Button type="button" size="sm" variant="ghost" onClick={() => setIds([])}>
                    Clear selection
                  </Button>
                </p>
                {members.isLoading ? (
                  <Loading />
                ) : members.error ? (
                  <ErrorState error={members.error} />
                ) : !members.data?.total ? (
                  <p>No active members found.</p>
                ) : (
                  members.data.data.map((m) => (
                    <label
                      key={m.user_id}
                      className="flex items-start gap-3 rounded-xl border border-line p-3"
                    >
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={ids.includes(m.user_id)}
                        onChange={(e) =>
                          setIds(
                            e.target.checked
                              ? [...ids, m.user_id]
                              : ids.filter((x) => x !== m.user_id),
                          )
                        }
                      />
                      <span className="min-w-0 flex-1 break-words text-sm">
                        <strong>{m.full_name || m.email}</strong>
                        <span className="block">{m.email}</span>
                        <span className="text-stone-600">
                          {label(m.role)} ·{' '}
                          {Number(m.push_devices) > 0
                            ? `${m.push_devices} enabled device(s)`
                            : 'Push not enabled'}
                        </span>
                      </span>
                    </label>
                  ))
                )}
                <div className="flex items-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={memberPage <= 1}
                    onClick={() => setMemberPage(memberPage - 1)}
                  >
                    Previous members
                  </Button>
                  <span className="text-sm">Page {memberPage}</span>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!members.data || memberPage * 25 >= members.data.total}
                    onClick={() => setMemberPage(memberPage + 1)}
                  >
                    Next members
                  </Button>
                </div>
              </div>
            )}
            <p className="text-sm text-stone-600">
              Push requires permission on each recipient’s device. Members can also read the message
              here. Parent lock-screen privacy and quiet-hour preferences are respected.
            </p>
            <Button variant="lime" disabled={busy}>
              <Send size={16} />
              Review recipients
            </Button>
          </form>
        </Panel>
      )}
      {preview && (
        <Dialog
          open
          title="Confirm notification"
          onOpenChange={(v) => {
            if (!v && !busy) setPreview(null);
          }}
          description="Review the recipients before adding this message to the delivery queue."
        >
          <h3 className="font-semibold break-words">{title}</h3>
          <p className="my-3 whitespace-pre-wrap break-words">{body}</p>
          <p className="notice">
            {preview.recipients} recipient(s) · {preview.push_ready} with push enabled ·{' '}
            {preview.devices} device(s)
          </p>
          <p className="my-4 text-sm text-stone-600">
            School alert settings may suppress delivery. Queued messages are processed by the
            background worker.
          </p>
          {error && (
            <p role="alert" className="field-error">
              {error}
            </p>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setPreview(null)}>
              Cancel
            </Button>
            <Button
              variant="lime"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api('/notifications/messages', {
                    method: 'POST',
                    headers: { 'Idempotency-Key': sendKey },
                    body: JSON.stringify({
                      title,
                      body,
                      audience: 'MEMBERS',
                      roles: [],
                      user_ids: preview.user_ids,
                    }),
                  });
                  setPreview(null);
                  setTitle('');
                  setBody('');
                  setIds([]);
                  setSuccess('Notification queued. Follow delivery in School history.');
                  setTab('history');
                  setPage(1);
                  await invalidate();
                })
              }
            >
              {busy ? 'Queuing…' : 'Queue notification'}
            </Button>
          </div>
        </Dialog>
      )}
      {tab === 'settings' && manage && (
        <Panel
          title="School alert controls"
          subtitle="Applies to school messages sent from this point forward."
        >
          <div className="space-y-5 p-5">
            {settings.isLoading ? (
              <Loading />
            ) : settings.error ? (
              <ErrorState error={settings.error} />
            ) : (
              config && (
                <>
                  <label className="flex items-center gap-3 font-semibold">
                    <input
                      type="checkbox"
                      checked={config.enabled}
                      onChange={(e) => setDraft({ ...config, enabled: e.target.checked })}
                    />
                    Enable school notifications
                  </label>
                  <fieldset>
                    <legend className="mb-3 font-semibold">Delivery channels</legend>
                    <div className="flex flex-wrap gap-5">
                      {(['PUSH', 'EMAIL', 'SMS'] as const).map((channel) => (
                        <label key={channel} className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={config.channels[channel]}
                            onChange={(e) =>
                              setDraft({
                                ...config,
                                channels: { ...config.channels, [channel]: e.target.checked },
                              })
                            }
                          />
                          {channel === 'PUSH' ? 'Firebase push (FCM)' : label(channel)}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset>
                    <legend className="mb-3 font-semibold">Notification types</legend>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {schoolNotificationKinds.map((k) => (
                        <label key={k} className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={config.kinds[k]}
                            onChange={(e) =>
                              setDraft({
                                ...config,
                                kinds: { ...config.kinds, [k]: e.target.checked },
                              })
                            }
                          />
                          {label(k)}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <p className="text-sm text-stone-600">
                    Disabling a channel (Push, Email, or SMS) stops generating and showing
                    deliveries for that channel. Disabling notifications or a type suppresses
                    pending deliveries. It cannot recall messages already accepted by a provider.
                    Custom messages use FCM only. Private account-security alerts remain
                    independent.
                  </p>
                  <Button
                    variant="lime"
                    disabled={busy || !draft}
                    onClick={() =>
                      run(async () => {
                        const saved = await api<SchoolNotificationSettings>(
                          '/notifications/settings',
                          { method: 'PUT', body: JSON.stringify(config) },
                        );
                        qc.setQueryData([a.school, 'notification-settings'], saved);
                        setDraft(null);
                        setSuccess('School notification settings saved.');
                      })
                    }
                  >
                    <Settings2 size={16} />
                    Save alert settings
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setDraft(null);
                      void settings.refetch();
                    }}
                  >
                    Reload settings
                  </Button>
                </>
              )
            )}
          </div>
        </Panel>
      )}
      {tab === 'bulk' && history && !details && (
        <Panel
          title="Bulk notifications"
          subtitle="Grouped class roll calls, multi-recipient broadcasts, announcements, and homework alerts. Disabled channels are excluded."
        >
          <div className="space-y-4 p-5">
            {batches.data?.totals && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  ['Batches', batches.data.totals.batches],
                  ['Total alerts', batches.data.totals.items],
                  ['Accepted', batches.data.totals.accepted],
                  ['Expired', batches.data.totals.expired],
                  ['Skipped / Failed', batches.data.totals.suppressed + batches.data.totals.failed],
                ].map(([name, val]) => (
                  <div
                    key={String(name)}
                    className="rounded-xl border border-line bg-surface p-3"
                  >
                    <p className="text-xs text-stone-600">{name}</p>
                    <p className="mt-1 text-lg font-semibold">{val}</p>
                  </div>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Bulk category filter">
                {categories.map((c) => (
                  <Button
                    key={c.key || 'all'}
                    size="sm"
                    variant={category === c.key ? 'lime' : 'outline'}
                    onClick={() => {
                      setCategory(c.key);
                      setKind('');
                      setPage(1);
                      setExpandedBatch(null);
                    }}
                  >
                    {c.label}
                  </Button>
                ))}
              </div>
              <label className="text-sm">
                Type
                <select
                  className={input + ' mt-1'}
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value);
                    setPage(1);
                    setExpandedBatch(null);
                  }}
                >
                  <option value="">All types</option>
                  {[...schoolNotificationKinds, 'HOMEWORK'].map((k) => (
                    <option key={k} value={k}>
                      {label(k)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {activeChannels.length > 0 && (
              <p className="text-xs text-stone-600">
                Active channels: {activeChannels.join(', ')} (disabled channels are hidden and not
                generated).
              </p>
            )}
            {batches.isLoading ? (
              <Loading />
            ) : batches.error ? (
              <ErrorState error={batches.error} retry={() => void batches.refetch()} />
            ) : !batches.data?.total ? (
              <p className="py-8 text-center text-stone-600">No bulk notifications yet.</p>
            ) : (
              batches.data.data.map((b) => {
                const isExpanded = expandedBatch?.key === b.batch_key;
                const summaryLine = formatSummary({ kind: b.kind, payload: b.payload });
                return (
                  <article
                    key={b.batch_key}
                    className="rounded-xl border border-line bg-surface p-4"
                  >
                    <div className="flex flex-wrap justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Layers size={16} className="text-stone-600" aria-hidden="true" />
                          <h3 className="font-semibold break-words">
                            {b.payload?.title || label(b.kind)}
                          </h3>
                          <Badge>{categoryLabel(b.kind)}</Badge>
                        </div>
                        {summaryLine && (
                          <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                            {summaryLine}
                          </p>
                        )}
                        <p className="mt-2 text-xs text-stone-600">
                          {display(b.first_created_at, a.me?.school?.timezone)}
                          {b.item_count > 1 && ` · ${b.item_count} record(s)`}
                          {b.student_count > 1 && ` · ${b.student_count} student(s)`}
                          {b.recipients > 0 && ` · ${b.recipients} recipient(s)`}
                        </p>
                        <p className="mt-2 text-sm">{deliveryCountsText(b)}</p>
                      </div>
                      <div className="flex flex-wrap items-start gap-2">
                        <Badge>{statusText(b.status)}</Badge>
                        {b.outbox_id ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setDetails(b.outbox_id);
                              setPage(1);
                            }}
                          >
                            Delivery details
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setExpandedBatch(
                                isExpanded
                                  ? null
                                  : { key: b.batch_key, kind: b.kind, batch_at: b.batch_at },
                              )
                            }
                          >
                            {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                            {isExpanded ? 'Hide items' : `View ${b.item_count} items`}
                          </Button>
                        )}
                        {manage &&
                          b.outbox_id &&
                          ['PENDING', 'PROCESSING'].includes(b.status) && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setAction({
                                  path: `/notifications/messages/${b.outbox_id}/cancel`,
                                  title: 'Cancel pending notification',
                                });
                                setReason('');
                              }}
                            >
                              Cancel queued
                            </Button>
                          )}
                      </div>
                    </div>
                    {isExpanded && (
                      <div className="mt-4 space-y-2 border-t border-line pt-3">
                        {batchItems.isLoading ? (
                          <Loading />
                        ) : batchItems.error ? (
                          <ErrorState
                            error={batchItems.error}
                            retry={() => void batchItems.refetch()}
                          />
                        ) : (
                          (batchItems.data?.data || []).map((item) => (
                            <div
                              key={item.id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line px-3 py-2 text-sm"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="font-medium break-words">
                                  {item.student_name || label(item.kind)}
                                </p>
                                <p className="text-xs text-stone-600">
                                  {formatSummary(item)} · {deliveryCountsText(item)}
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <Badge>{statusText(item.status)}</Badge>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setDetails(item.id);
                                    setPage(1);
                                  }}
                                >
                                  Details
                                </Button>
                              </div>
                            </div>
                          ))
                        )}
                        {batchItems.data && batchItems.data.total > batchItems.data.data.length && (
                          <p className="text-xs text-stone-600">
                            Showing first {batchItems.data.data.length} of {batchItems.data.total}{' '}
                            records in this batch.
                          </p>
                        )}
                      </div>
                    )}
                  </article>
                );
              })
            )}
            <div className="flex items-center justify-between gap-2">
              <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous page
              </Button>
              <span className="text-xs">
                Page {page} · {batches.data?.total || 0} batch(es)
              </span>
              <Button
                variant="outline"
                disabled={!batches.data || page * batches.data.page_size >= batches.data.total}
                onClick={() => setPage(page + 1)}
              >
                Next page
              </Button>
            </div>
          </div>
        </Panel>
      )}
      {(tab === 'history' || tab === 'inbox' || (tab === 'bulk' && !!details)) && (
        <Panel
          title={
            details
              ? 'Delivery details'
              : tab === 'history'
                ? 'School delivery history'
                : 'My notifications'
          }
          subtitle="Accepted means the provider accepted delivery; it does not confirm the message was read."
        >
          <div className="space-y-4 p-5">
            {!details && (
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-wrap gap-2" role="group" aria-label="Category filter">
                  {categories.map((c) => (
                    <Button
                      key={c.key || 'all'}
                      size="sm"
                      variant={category === c.key ? 'lime' : 'outline'}
                      onClick={() => {
                        setCategory(c.key);
                        setPage(1);
                      }}
                    >
                      {c.label}
                    </Button>
                  ))}
                </div>
                {tab === 'inbox' && (
                  <div className="flex flex-wrap items-center gap-3">
                    {activeChannels.length > 1 && (
                      <label className="text-sm">
                        Channel
                        <select
                          className={input + ' mt-1'}
                          value={channelFilter}
                          onChange={(e) => {
                            setChannelFilter(e.target.value);
                            setPage(1);
                          }}
                        >
                          <option value="">All active channels</option>
                          {activeChannels.map((ch) => (
                            <option key={ch} value={ch}>
                              {label(ch)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="mt-4 flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={hideSkipped}
                        onChange={(e) => {
                          setHideSkipped(e.target.checked);
                          setPage(1);
                        }}
                      />
                      Hide skipped &amp; expired
                    </label>
                  </div>
                )}
              </div>
            )}
            {tab === 'history' && !details && (
              <div className="flex flex-wrap gap-3">
                <label className="text-sm">
                  View
                  <select
                    className={input + ' mt-1'}
                    value={historyScope}
                    onChange={(e) => {
                      setHistoryScope(e.target.value as typeof historyScope);
                      setPage(1);
                    }}
                  >
                    <option value="individual">Individual notifications</option>
                    <option value="all">All notifications</option>
                    <option value="bulk">Bulk items only</option>
                  </select>
                </label>
                <label className="text-sm">
                  Type
                  <select
                    className={input + ' mt-1'}
                    value={kind}
                    onChange={(e) => {
                      setKind(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">All types</option>
                    {schoolNotificationKinds.map((k) => (
                      <option key={k} value={k}>
                        {label(k)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  Queue status
                  <select
                    className={input + ' mt-1'}
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">All statuses</option>
                    {['PENDING', 'PROCESSING', 'COMPLETED', 'DEAD'].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {!details && activeChannels.length > 0 && (
              <p className="text-xs text-stone-600">
                Active channels: {activeChannels.join(', ')} (disabled channels are hidden and not
                generated).
              </p>
            )}
            {details && (
              <Button
                variant="outline"
                onClick={() => {
                  setDetails(null);
                  setPage(1);
                }}
              >
                {tab === 'bulk' ? 'Back to bulk notifications' : 'Back to school history'}
              </Button>
            )}
            {list.isLoading ? (
              <Loading />
            ) : list.error ? (
              <ErrorState error={list.error} retry={() => void list.refetch()} />
            ) : !list.data?.total ? (
              <p className="py-8 text-center text-stone-600">No notifications yet.</p>
            ) : tab === 'inbox' && !details ? (
              (() => {
                let lastDate = '';
                return groupedInbox.map((entry) => {
                  const showHeading = entry.date !== lastDate;
                  lastDate = entry.date;
                  if (entry.type === 'bulk') {
                    const isOpen = !!expandedInbox[entry.key];
                    const statusCounts = entry.items.reduce<Record<string, number>>((acc, x) => {
                      acc[statusText(x.status)] = (acc[statusText(x.status)] || 0) + 1;
                      return acc;
                    }, {});
                    return (
                      <div key={entry.key} className="space-y-3">
                        {showHeading && (
                          <h3 className="pt-2 text-xs font-semibold uppercase tracking-wide text-stone-600">
                            {entry.date}
                          </h3>
                        )}
                        <article className="rounded-xl border border-line bg-surface p-4">
                          <div className="flex flex-wrap justify-between gap-4">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <Layers size={16} className="text-stone-600" aria-hidden="true" />
                                <h4 className="font-semibold break-words">
                                  Bulk update: {label(entry.kind)} ({entry.items.length})
                                </h4>
                                <Badge>{categoryLabel(entry.kind)}</Badge>
                              </div>
                              <p className="mt-2 text-xs text-stone-600">
                                {display(entry.created_at, a.me?.school?.timezone)} ·{' '}
                                {Object.entries(statusCounts)
                                  .map(([st, count]) => `${count} ${st.toLowerCase()}`)
                                  .join(' · ')}
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setExpandedInbox((prev) => ({
                                  ...prev,
                                  [entry.key]: !prev[entry.key],
                                }))
                              }
                            >
                              {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                              {isOpen ? 'Hide items' : `Show ${entry.items.length} items`}
                            </Button>
                          </div>
                          {isOpen && (
                            <div className="mt-3 space-y-2 border-t border-line pt-3">
                              {entry.items.map((n) => (
                                <div
                                  key={n.id}
                                  className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-line px-3 py-2 text-sm"
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="font-medium break-words">
                                      {n.student_name
                                        ? `${n.student_name} · ${label(n.kind)}`
                                        : label(n.kind)}
                                    </p>
                                    {formatSummary(n) && (
                                      <p className="text-xs text-stone-600">{formatSummary(n)}</p>
                                    )}
                                    <p className="text-xs text-stone-600">
                                      {display(n.created_at, a.me?.school?.timezone)}
                                      {n.channel && ` · ${n.channel}`}
                                      {n.last_error && ` · ${label(n.last_error)}`}
                                    </p>
                                  </div>
                                  <Badge>{statusText(n.status)}</Badge>
                                </div>
                              ))}
                            </div>
                          )}
                        </article>
                      </div>
                    );
                  }
                  const n = entry.item;
                  const summaryText = formatSummary(n);
                  return (
                    <div key={entry.key} className="space-y-3">
                      {showHeading && (
                        <h3 className="pt-2 text-xs font-semibold uppercase tracking-wide text-stone-600">
                          {entry.date}
                        </h3>
                      )}
                      <article className="flex flex-wrap justify-between gap-4 rounded-xl border border-line p-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-semibold break-words">
                              {n.payload?.title ||
                                (n.student_name
                                  ? `${n.student_name} · ${label(n.kind)}`
                                  : label(n.kind))}
                            </h4>
                            <Badge>{categoryLabel(n.kind)}</Badge>
                          </div>
                          {summaryText && (
                            <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                              {summaryText}
                            </p>
                          )}
                          <p className="mt-2 text-xs text-stone-600">
                            {display(n.created_at, a.me?.school?.timezone)}
                            {n.channel && ` · ${n.channel}`}
                          </p>
                          {n.last_error && (
                            <p className="mt-2 break-words text-xs text-stone-600">
                              {label(n.last_error)}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-start gap-2">
                          <Badge>{n.cancelled_at ? 'CANCELLED' : statusText(n.status)}</Badge>
                        </div>
                      </article>
                    </div>
                  );
                });
              })()
            ) : (
              list.data.data.map((n) => {
                const summaryText = details ? '' : formatSummary(n);
                return (
                  <article
                    key={n.id}
                    className="flex flex-wrap justify-between gap-4 rounded-xl border border-line p-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold break-words">
                          {details
                            ? n.full_name || n.email || 'Recipient'
                            : n.payload?.title ||
                              (n.student_name
                                ? `${n.student_name} · ${label(n.kind)}`
                                : label(n.kind))}
                        </h3>
                        {!details && <Badge>{categoryLabel(n.kind)}</Badge>}
                        {!details && n.is_bulk && <Badge>Bulk</Badge>}
                      </div>
                      {summaryText && (
                        <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                          {summaryText}
                        </p>
                      )}
                      <p className="mt-2 text-xs text-stone-600">
                        {display(n.created_at, a.me?.school?.timezone)}
                        {n.channel && ` · ${n.channel}`}
                      </p>
                      {tab === 'history' && !details && (
                        <p className="mt-2 text-sm">{deliveryCountsText(n)}</p>
                      )}
                      {n.last_error && (
                        <p className="mt-2 break-words text-xs text-stone-600">
                          {label(n.last_error)}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-start gap-2">
                      <Badge>{n.cancelled_at ? 'CANCELLED' : statusText(n.status)}</Badge>
                      {tab === 'history' && !details && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setDetails(n.id);
                            setPage(1);
                          }}
                        >
                          Delivery details
                        </Button>
                      )}
                      {manage &&
                        tab === 'history' &&
                        !details &&
                        ['PENDING', 'PROCESSING'].includes(n.status) &&
                        !n.cancelled_at && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setAction({
                                path: `/notifications/messages/${n.id}/cancel`,
                                title: 'Cancel pending notification',
                              });
                              setReason('');
                            }}
                          >
                            Cancel queued
                          </Button>
                        )}
                      {manage &&
                        details &&
                        (['FAILED', 'DEAD'].includes(n.status) ||
                          (n.status === 'SUPPRESSED' &&
                            ['NO_ENABLED_DEVICE', 'SCHOOL_POLICY_DISABLED'].includes(
                              n.last_error || '',
                            ))) && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setAction({
                                path: `/notifications/${n.id}/retry`,
                                title: 'Retry delivery',
                              });
                              setReason('');
                            }}
                          >
                            Retry delivery
                          </Button>
                        )}
                    </div>
                  </article>
                );
              })
            )}
            <div className="flex items-center justify-between gap-2">
              <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous page
              </Button>
              <span className="text-xs">
                Page {page} · {list.data?.total || 0} records
              </span>
              <Button
                variant="outline"
                disabled={!list.data || page * list.data.page_size >= list.data.total}
                onClick={() => setPage(page + 1)}
              >
                Next page
              </Button>
            </div>
          </div>
        </Panel>
      )}
      {action && (
        <Dialog
          open
          title={action.title}
          onOpenChange={(v) => {
            if (!v && !busy) setAction(null);
          }}
          description="Actions are recorded in your school’s audit history. Messages already accepted by FCM cannot be recalled."
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await api(action.path, { method: 'POST', body: JSON.stringify({ reason }) });
                setAction(null);
                setSuccess('Notification updated.');
                await invalidate();
              });
            }}
          >
            <label className="block text-sm">
              Reason
              <textarea
                className={input + ' mt-2'}
                required
                minLength={5}
                maxLength={1000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            {error && (
              <p role="alert" className="field-error">
                {error}
              </p>
            )}
            <Button className="mt-4" variant="lime" disabled={busy}>
              Confirm
            </Button>
          </form>
        </Dialog>
      )}
    </>
  );
}

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Page } from '@vidyalayaa/contracts';
import { api } from '../../lib/auth';
import { display, label } from '../../lib/utils';
import { Panel, DataTable, Loading, ErrorState } from '../../components/common';
import { Button } from '../../components/ui/button';
import { ActionDialog } from '../../components/ActionDialog';

function statusTone(value: unknown): string {
  const text = String(value ?? '');
  if (/^(ONLINE|ACTIVE|OK|VERIFIED|UP_TO_DATE)$/.test(text)) return 'badge badge-green';
  if (/^(OFFLINE|FAIL|LOST_POWER|REVOKED|DISABLED|BLOCKED|ER)$/.test(text)) return 'badge badge-red';
  if (/^(DRIFT|DEGRADED|PENDING_OTA|PROVISIONED|UNVERIFIED)$/.test(text)) return 'badge badge-amber';
  return 'badge badge-neutral';
}

function otaSyncState(row: Record<string, unknown>): {
  code: string;
  note: string;
} {
  if (!row.assigned_ota_version || !row.assigned_ota_enabled) {
    return { code: 'NONE', note: 'No active OTA assignment.' };
  }
  if (row.firmware_version === row.assigned_ota_version) {
    return { code: 'UP_TO_DATE', note: 'Device is running the assigned release.' };
  }
  if (row.status !== 'ACTIVE') {
    return { code: 'BLOCKED', note: `Device status is ${String(row.status)}.` };
  }
  if (!row.hardware_verified_at) {
    return { code: 'BLOCKED', note: 'Verify physical hardware before OTA can be offered.' };
  }
  if (!row.assigned_release_enabled) {
    return { code: 'BLOCKED', note: 'Assigned firmware release is currently disabled.' };
  }
  if (row.hardware_model !== row.assigned_release_hardware_model) {
    return { code: 'BLOCKED', note: 'Device hardware model does not match release.' };
  }
  return {
    code: 'PENDING_OTA',
    note: 'Ready for download on the device’s next online heartbeat.',
  };
}

function formatSignal(rssi: unknown): string {
  if (typeof rssi !== 'number') return '—';
  const quality = rssi >= -55 ? 'Strong' : rssi >= -70 ? 'Good' : rssi >= -82 ? 'Fair' : 'Weak';
  return `${rssi} dBm (${quality})`;
}

function formatBattery(pct: unknown): string {
  return typeof pct === 'number' ? `${pct}%` : '—';
}

function batteryTone(pct: unknown, charging: unknown): string {
  const state = String(charging ?? 'UNKNOWN');
  if (state === 'CHARGING' || state === 'FULL') return 'badge badge-green';
  if (typeof pct !== 'number') return 'badge badge-neutral';
  if (pct <= 20) return 'badge badge-red';
  if (pct < 50) return 'badge badge-amber';
  return 'badge badge-green';
}

function chargingTone(charging: unknown): string {
  const state = String(charging ?? 'UNKNOWN');
  if (state === 'CHARGING' || state === 'FULL') return 'badge badge-green';
  if (state === 'DISCHARGING') return 'badge badge-amber';
  return 'badge badge-neutral';
}

function DetailRow({ name, value }: { name: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 border-b border-stone-200/15 last:border-b-0 text-sm">
      <span className="text-stone-400 shrink-0">{name}</span>
      <span className="text-right font-mono text-xs break-all">{value}</span>
    </div>
  );
}

export default function FirmwarePanel() {
  const qc = useQueryClient(),
    [page, setPage] = useState(1),
    [devicePage, setDevicePage] = useState(1),
    [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null),
    [choice, setChoice] = useState<{ kind: string; row: Record<string, unknown> } | null>(null);
  const releases = useQuery({
    queryKey: ['platform', 'firmware', page],
    queryFn: () => api<Page>(`/platform/firmware-releases?page=${page}`),
  });
  const devices = useQuery({
    queryKey: ['platform', 'firmware-devices', devicePage],
    queryFn: () => api<Page>(`/platform/devices?page=${devicePage}`),
  });
  const upload = useMutation({
    mutationFn: (body: FormData) => api('/platform/firmware-releases', { method: 'POST', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['platform', 'firmware'] }),
  });

  const deviceRows = devices.data?.data || [];
  const selectedDevice = selectedDeviceId
    ? deviceRows.find((d) => String(d.id) === selectedDeviceId) || null
    : null;
  const otaState = selectedDevice ? otaSyncState(selectedDevice) : null;

  return (
    <div className="space-y-6">
      <Panel title="Signed firmware releases">
        <p className="text-sm mb-5">
          Publish the signed application image with its release manifest. Publishing leaves updates
          disabled. Enable a release only after recording acceptance testing; each reader also needs
          a verified hardware profile and an explicit assignment.
        </p>
        <form
          className="space-y-4 mb-6"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            upload.mutate(new FormData(form), { onSuccess: () => form.reset() });
          }}
        >
          <label className="block field-label">
            Signed application image
            <input
              className="input mt-2"
              type="file"
              name="image"
              accept=".bin,application/octet-stream"
              required
              disabled={upload.isPending}
            />
          </label>
          <label className="block field-label">
            Release manifest JSON
            <textarea
              className="input mt-2 min-h-40 font-mono text-xs"
              name="manifest"
              required
              maxLength={16384}
              disabled={upload.isPending}
            />
          </label>
          {upload.error && (
            <p role="alert" className="field-error">
              {upload.error.message}
            </p>
          )}
          {upload.isSuccess && <p role="status">Release published with updates disabled.</p>}
          <Button variant="lime" disabled={upload.isPending}>
            {upload.isPending ? 'Verifying release…' : 'Publish signed release'}
          </Button>
        </form>
        {releases.isLoading ? (
          <Loading />
        ) : releases.error ? (
          <ErrorState error={releases.error} />
        ) : (
          <DataTable
            rows={releases.data?.data || []}
            columns={[
              'version',
              'channel',
              'hardware_model',
              'security_version',
              'enabled',
              'pipeline_ref',
            ]}
            actions={(row) => (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setChoice({ kind: 'release', row })}
              >
                {row.enabled ? 'Disable release' : 'Enable accepted release'}
              </Button>
            )}
          />
        )}
        <Pager page={page} change={setPage} data={releases.data} />
      </Panel>
      <Panel
        title="Reader hardware and update assignments"
        action={
          <Button
            size="sm"
            variant="outline"
            onClick={() => devices.refetch()}
            disabled={devices.isFetching}
          >
            {devices.isFetching ? 'Refreshing…' : 'Refresh devices'}
          </Button>
        }
      >
        <p className="text-sm mb-5">
          Record measured chip revision and flash size from the physical reader. This build profile
          requires ESP32 ECO3 or later with 4 MB flash. Select <strong>Inspect</strong> on any
          reader to view live health, hardware verification, and OTA status.
        </p>
        {devices.isLoading ? (
          <Loading />
        ) : devices.error ? (
          <ErrorState error={devices.error} retry={() => devices.refetch()} />
        ) : (
          <DataTable
            rows={deviceRows}
            columns={[
              'device_code',
              'school_name',
              'connectivity',
              'status',
              'firmware_version',
              'assigned_ota_version',
              'reader_status',
              'rtc_status',
              'battery_pct',
              'charging_state',
            ]}
            renderCell={(column, row) => {
              if (
                column === 'connectivity' ||
                column === 'status' ||
                column === 'reader_status' ||
                column === 'rtc_status'
              ) {
                return <span className={statusTone(row[column])}>{label(String(row[column] || 'UNKNOWN'))}</span>;
              }
              if (column === 'battery_pct') {
                return (
                  <span className={batteryTone(row.battery_pct, row.charging_state)}>
                    {formatBattery(row.battery_pct)}
                  </span>
                );
              }
              if (column === 'charging_state') {
                return (
                  <span className={chargingTone(row.charging_state)}>
                    {label(String(row.charging_state || 'UNKNOWN'))}
                  </span>
                );
              }
              if (column === 'assigned_ota_version') {
                if (!row.assigned_ota_version) return '—';
                const sync = otaSyncState(row);
                return (
                  <span className="inline-flex items-center gap-2">
                    <span className="font-mono text-xs">{String(row.assigned_ota_version)}</span>
                    <span className={statusTone(sync.code)}>{label(sync.code)}</span>
                  </span>
                );
              }
              return undefined;
            }}
            actions={(row) => {
              const isSelected = String(row.id) === selectedDeviceId;
              return (
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant={isSelected ? 'lime' : 'outline'}
                    onClick={() => setSelectedDeviceId(isSelected ? null : String(row.id))}
                  >
                    {isSelected ? 'Selected' : 'Inspect'}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setChoice({ kind: 'hardware', row })}
                  >
                    Verify hardware
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setChoice({ kind: 'assignment', row })}
                  >
                    Assign update
                  </Button>
                </div>
              );
            }}
          />
        )}
        <Pager page={devicePage} change={setDevicePage} data={devices.data} />
      </Panel>
      {selectedDevice && otaState && (
        <Panel
          title={`Device ${String(selectedDevice.device_code)} — ${String(selectedDevice.name)}`}
          subtitle={`${String(selectedDevice.school_name)} · Health, hardware verification, and OTA state`}
          action={
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setChoice({ kind: 'hardware', row: selectedDevice })}
              >
                Verify hardware
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setChoice({ kind: 'assignment', row: selectedDevice })}
              >
                Assign update
              </Button>
              <Button size="sm" variant="outline" onClick={() => setSelectedDeviceId(null)}>
                Close
              </Button>
            </div>
          }
        >
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-stone-200/15 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h3 className="text-sm font-semibold">Health & telemetry</h3>
                <span className={statusTone(selectedDevice.connectivity)}>
                  {label(String(selectedDevice.connectivity || 'OFFLINE'))}
                </span>
              </div>
              <DetailRow name="Device status" value={String(selectedDevice.status || '—')} />
              <DetailRow name="Last seen" value={display(selectedDevice.last_seen_at)} />
              <DetailRow name="Last sync" value={display(selectedDevice.last_sync_at)} />
              <DetailRow name="NFC reader" value={String(selectedDevice.reader_status || 'UNKNOWN')} />
              <DetailRow name="DS3231 RTC" value={String(selectedDevice.rtc_status || 'UNKNOWN')} />
              <DetailRow name="Wi-Fi signal" value={formatSignal(selectedDevice.wifi_rssi_dbm)} />
              <DetailRow name="Battery" value={formatBattery(selectedDevice.battery_pct)} />
              <DetailRow
                name="Charging state"
                value={label(String(selectedDevice.charging_state || 'UNKNOWN'))}
              />
              <DetailRow
                name="Storage used"
                value={
                  typeof selectedDevice.storage_used_pct === 'number'
                    ? `${selectedDevice.storage_used_pct}%`
                    : '—'
                }
              />
              <DetailRow
                name="Pending queue"
                value={String(selectedDevice.pending_event_count ?? 0)}
              />
              <DetailRow
                name="Purged seq"
                value={String(selectedDevice.last_purged_sequence ?? 0)}
              />
              <DetailRow name="Config version" value={String(selectedDevice.config_version ?? '—')} />
            </div>

            <div className="rounded-xl border border-stone-200/15 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h3 className="text-sm font-semibold">Hardware verification</h3>
                <span
                  className={statusTone(
                    selectedDevice.hardware_verified_at ? 'VERIFIED' : 'UNVERIFIED',
                  )}
                >
                  {selectedDevice.hardware_verified_at ? 'Verified' : 'Unverified'}
                </span>
              </div>
              <DetailRow name="Device code" value={String(selectedDevice.device_code)} />
              <DetailRow name="Serial" value={display(selectedDevice.hardware_serial)} />
              <DetailRow name="Hardware model" value={display(selectedDevice.hardware_model)} />
              <DetailRow
                name="Chip revision"
                value={
                  selectedDevice.verified_chip_revision
                    ? String(selectedDevice.verified_chip_revision)
                    : '—'
                }
              />
              <DetailRow
                name="Flash size"
                value={
                  selectedDevice.verified_flash_bytes
                    ? `${Number(selectedDevice.verified_flash_bytes).toLocaleString()} B`
                    : '—'
                }
              />
              <DetailRow name="Verified at" value={display(selectedDevice.hardware_verified_at)} />
              <DetailRow
                name="Verification ref"
                value={display(selectedDevice.hardware_verification_ref)}
              />
              {Boolean(selectedDevice.revoked_at) && (
                <>
                  <DetailRow name="Revoked at" value={display(selectedDevice.revoked_at)} />
                  <DetailRow name="Revoke reason" value={display(selectedDevice.revoked_reason)} />
                </>
              )}
            </div>

            <div className="rounded-xl border border-stone-200/15 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h3 className="text-sm font-semibold">OTA status</h3>
                <span className={statusTone(otaState.code)}>{label(otaState.code)}</span>
              </div>
              <p className="text-xs text-stone-400 pb-2">{otaState.note}</p>
              <DetailRow
                name="Running firmware"
                value={display(selectedDevice.firmware_version)}
              />
              <DetailRow
                name="Assigned version"
                value={display(selectedDevice.assigned_ota_version)}
              />
              <DetailRow
                name="Assignment active"
                value={
                  selectedDevice.assigned_ota_version
                    ? display(selectedDevice.assigned_ota_enabled)
                    : '—'
                }
              />
              <DetailRow name="Channel" value={display(selectedDevice.assigned_ota_channel)} />
              <DetailRow
                name="Release enabled"
                value={
                  selectedDevice.assigned_ota_version
                    ? display(selectedDevice.assigned_release_enabled)
                    : '—'
                }
              />
              <DetailRow
                name="Security version"
                value={display(selectedDevice.assigned_release_security_version)}
              />
              <DetailRow
                name="Image size"
                value={
                  selectedDevice.assigned_release_size
                    ? `${Number(selectedDevice.assigned_release_size).toLocaleString()} B`
                    : '—'
                }
              />
              <DetailRow name="Assigned at" value={display(selectedDevice.assigned_ota_at)} />
              <DetailRow name="Acceptance ref" value={display(selectedDevice.assigned_ota_ref)} />
              <DetailRow name="Reason" value={display(selectedDevice.assigned_ota_reason)} />
            </div>
          </div>
        </Panel>
      )}
      {choice && (
        <ActionDialog
          open
          close={() => setChoice(null)}
          title={
            choice.kind === 'hardware'
              ? 'Record physical hardware verification'
              : choice.kind === 'release'
                ? 'Record release acceptance'
                : 'Assign or withdraw reader update'
          }
          endpoint={
            choice.kind === 'release'
              ? `/platform/firmware-releases/${choice.row.version}`
              : `/platform/devices/${choice.row.id}/${choice.kind === 'hardware' ? 'hardware' : 'ota'}`
          }
          method={choice.kind === 'assignment' ? 'POST' : 'PATCH'}
          fields={
            choice.kind === 'hardware'
              ? [
                  { key: 'hardware_model', type: 'hidden', default: 'ESP32_ECO3_4MB' },
                  {
                    key: 'chip_revision',
                    type: 'number',
                    default: choice.row.verified_chip_revision
                      ? String(choice.row.verified_chip_revision)
                      : undefined,
                  },
                  {
                    key: 'flash_bytes',
                    type: 'number',
                    default: choice.row.verified_flash_bytes
                      ? String(choice.row.verified_flash_bytes)
                      : undefined,
                  },
                  { key: 'verification_ref' },
                ]
              : choice.kind === 'release'
                ? [
                    { key: 'enabled', type: 'boolean', default: String(!choice.row.enabled) },
                    { key: 'reason', type: 'textarea' },
                    { key: 'acceptance_ref' },
                  ]
                : [
                    {
                      key: 'version',
                      default: choice.row.assigned_ota_version
                        ? String(choice.row.assigned_ota_version)
                        : undefined,
                    },
                    { key: 'enabled', type: 'boolean', default: 'false' },
                    { key: 'reason', type: 'textarea' },
                    { key: 'acceptance_ref' },
                  ]
          }
          onResult={() =>
            qc.invalidateQueries({ predicate: (q) => q.queryKey.includes('platform') })
          }
        />
      )}
    </div>
  );
}
function Pager({ page, change, data }: { page: number; change: (v: number) => void; data?: Page }) {
  return (
    <div className="pagination">
      <span>
        Page {page} · {data?.total ?? 0} records
      </span>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={page === 1} onClick={() => change(page - 1)}>
          Previous
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!data || page * data.page_size >= data.total}
          onClick={() => change(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

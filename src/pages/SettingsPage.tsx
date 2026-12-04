import { useMemo, useState } from 'react';
import { autoDetectMapping, CANONICAL_FIELDS, type FieldMap } from '../lib/fields';
import type { Settings } from '../lib/types';
import { DEFAULT_SETTINGS } from '../lib/types';
import { useData } from '../store/DataContext';
import { Badge, Button, Card, MultiSelect, Note, PageHeader, Section, Select } from '../components/ui';

export default function SettingsPage() {
  const { settings, updateSettings, uploads, dateFieldOptions, mode } = useData();
  const [draft, setDraft] = useState<Settings>(settings);
  const [saved, setSaved] = useState(false);
  const allCols = useMemo(() => Array.from(new Set(uploads.flatMap((u) => u.columns))).sort(), [uploads]);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setSaved(false);
  };
  const setMap = (key: string, cols: string[]) => {
    const m: FieldMap = { ...draft.fieldMap };
    if (cols.length) m[key] = cols;
    else delete m[key];
    set('fieldMap', m);
  };
  const save = async () => {
    await updateSettings(draft);
    setSaved(true);
  };
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);

  return (
    <div>
      <PageHeader
        title="Settings & Column Mapping"
        subtitle={`Calculation rules and field mapping are stored ${mode === 'supabase' ? 'in Supabase and shared by all users' : 'in this browser'}. All analytics recalculate instantly from the stored raw records.`}
        actions={
          <>
            {saved && !dirty && <Badge tone="green">Saved</Badge>}
            <Button onClick={() => setDraft(settings)} disabled={!dirty}>Discard</Button>
            <Button variant="primary" onClick={() => void save()} disabled={!dirty}>Save settings</Button>
          </>
        }
      />
      <Section title="Calculation rules">
        <Card className="grid grid-cols-1 gap-5 p-5 md:grid-cols-2 xl:grid-cols-3">
          <Field label="Primary date field" help="Used for monthly, quarterly and yearly analysis and date filters.">
            <Select value={draft.primaryDateField} onChange={(v) => set('primaryDateField', v)} options={dateFieldOptions} />
          </Field>
          <Field label="Ambiguous date order" help="How text dates like 03/04/2025 are read. Unambiguous dates (e.g. 25/03/2025, ISO, Excel dates) are always parsed correctly.">
            <Select value={draft.dateOrder} onChange={(v) => set('dateOrder', v as Settings['dateOrder'])} options={[{ value: 'DMY', label: 'Day / Month / Year' }, { value: 'MDY', label: 'Month / Day / Year' }]} />
          </Field>
          <Field label="Unit for plain-number durations" help="Durations given as HH:MM:SS or '2d 3h' are parsed automatically; plain numbers use this unit. All durations are standardized to hours.">
            <Select value={draft.durationUnit} onChange={(v) => set('durationUnit', v as Settings['durationUnit'])} options={['seconds', 'minutes', 'hours', 'days'].map((u) => ({ value: u, label: u }))} />
          </Field>
          <Field label="Up Time interpretation" help="Auto: durations are used directly; date-time values are treated as restoration timestamps and Up Time = timestamp − start field.">
            <Select value={draft.uptimeMode} onChange={(v) => set('uptimeMode', v as Settings['uptimeMode'])} options={[{ value: 'auto', label: 'Auto-detect' }, { value: 'duration', label: 'Always a duration' }, { value: 'timestamp', label: 'Always a restoration timestamp' }]} />
          </Field>
          <Field label="Up Time start field" help="Start reference when Up Time is a timestamp.">
            <Select value={draft.uptimeStartField} onChange={(v) => set('uptimeStartField', v)} options={CANONICAL_FIELDS.filter((f) => f.kind === 'date').map((f) => ({ value: f.key, label: f.label }))} />
          </Field>
          <Field label="Resolution thresholds (hours)" help="Incidents above these are highlighted as delayed / critical.">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              Delayed <input type="number" min={0} value={draft.resolutionThresholdHrs} onChange={(e) => set('resolutionThresholdHrs', Number(e.target.value))} className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
              Critical <input type="number" min={0} value={draft.criticalThresholdHrs} onChange={(e) => set('criticalThresholdHrs', Number(e.target.value))} className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
            </div>
          </Field>
          <Field label="Duplicate detection key" help="Rows sharing all of these values are the same incident and counted once.">
            <MultiSelect label="Unique identifier fields" options={CANONICAL_FIELDS.map((f) => ({ value: f.key, label: f.label }))} value={draft.uniqueKeys} onChange={(v) => set('uniqueKeys', v.length ? v : ['incidentNumber'])} />
          </Field>
          <Field label="When duplicates differ, keep" help="Latest upload = treat newer files as updated snapshots of the same incident.">
            <Select value={draft.dedupStrategy} onChange={(v) => set('dedupStrategy', v as Settings['dedupStrategy'])} options={[{ value: 'latest', label: 'Most recently uploaded row' }, { value: 'first', label: 'First uploaded row' }]} />
          </Field>
          <Field label="Status classification" help="Comma-separated status values (prefix match, case-insensitive). Everything else counts as Open.">
            <div className="space-y-1.5 text-xs text-slate-500">
              <label className="block">Closed <input value={draft.closedStatuses.join(', ')} onChange={(e) => set('closedStatuses', splitList(e.target.value))} className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm text-slate-800" /></label>
              <label className="block">Pending <input value={draft.pendingStatuses.join(', ')} onChange={(e) => set('pendingStatuses', splitList(e.target.value))} className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm text-slate-800" /></label>
            </div>
          </Field>
        </Card>
      </Section>

      <Section title="Field mapping" subtitle="Each analytical field reads the first non-blank value among its mapped columns (in order). Use this when files name columns differently, or to pick between duplicate headers such as “Date” and “Date (2)”.">
        <Card className="p-5">
          <div className="mb-3 flex gap-2">
            <Button size="sm" onClick={() => set('fieldMap', autoDetectMapping(allCols, draft.fieldMap))}>Auto-detect from uploaded columns</Button>
            <Button size="sm" variant="ghost" onClick={() => set('fieldMap', DEFAULT_SETTINGS.fieldMap)}>Clear all mappings</Button>
          </div>
          <div className="grid grid-cols-1 gap-x-8 gap-y-2 lg:grid-cols-2">
            {CANONICAL_FIELDS.map((f) => {
              const cols = draft.fieldMap[f.key] ?? [];
              const missing = cols.filter((c) => !allCols.includes(c));
              return (
                <div key={f.key} className="flex items-center gap-3 border-b border-slate-50 py-1">
                  <div className="w-52 shrink-0 text-xs font-medium text-slate-700">{f.label}{f.standard && <span className="text-amber-600"> *</span>}</div>
                  <MultiSelect label={cols.length ? cols.join(' → ') : 'Not mapped'} options={[...new Set([...cols, ...allCols])]} value={cols} onChange={(v) => setMap(f.key, v)} />
                  {missing.length > 0 && <span title={`Not present in current uploads: ${missing.join(', ')}`}><Badge tone="amber">{missing.length} absent</Badge></span>}
                </div>
              );
            })}
          </div>
          <Note>* standard column checked during upload validation. Unmapped columns are still preserved and available in the Explorer and the consolidated export.</Note>
        </Card>
      </Section>
    </div>
  );
}

function splitList(s: string) {
  return s.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
}

function Field({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-xs font-semibold text-navy-900">{label}</div>
      {children}
      {help && <p className="mt-1 text-[11px] leading-snug text-slate-500">{help}</p>}
    </div>
  );
}

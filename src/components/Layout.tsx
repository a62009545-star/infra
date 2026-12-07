import clsx from 'clsx';
import {
  Activity,
  BarChart3,
  CalendarRange,
  Cpu,
  Database,
  FileBarChart,
  Filter,
  Gauge,
  LayoutDashboard,
  LogOut,
  MapPinned,
  Network,
  RefreshCcw,
  Repeat,
  Settings as SettingsIcon,
  Sparkles,
  TableProperties,
  Timer,
  Upload,
  ClipboardCheck,
  Menu,
  Sheet,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { activeFilterCount, useData } from '../store/DataContext';
import { supabase } from '../lib/store';
import { FilterPanel } from './FilterPanel';
import { Select, Spinner } from './ui';

const NAV: { group: string; items: { to: string; label: string; icon: ReactNode }[] }[] = [
  {
    group: 'Overview',
    items: [
      { to: '/', label: 'Network Overview', icon: <LayoutDashboard size={16} /> },
      { to: '/monthly', label: 'Monthly Analytics', icon: <CalendarRange size={16} /> },
      { to: '/periods', label: 'Quarterly & Yearly', icon: <BarChart3 size={16} /> },
    ],
  },
  {
    group: 'Analysis',
    items: [
      { to: '/domain', label: 'Domain & Technology', icon: <Cpu size={16} /> },
      { to: '/circle', label: 'Circle & Region', icon: <MapPinned size={16} /> },
      { to: '/resolution', label: 'Resolution & SLA', icon: <Timer size={16} /> },
      { to: '/reopen', label: 'Reopening Analysis', icon: <Repeat size={16} /> },
      { to: '/vendor', label: 'Vendor & Hardware', icon: <Gauge size={16} /> },
      { to: '/impact', label: 'Network Impact', icon: <Network size={16} /> },
      { to: '/rfo', label: 'RFO & Closure', icon: <ClipboardCheck size={16} /> },
      { to: '/advanced', label: 'Advanced Analytics', icon: <Sparkles size={16} /> },
    ],
  },
  {
    group: 'Data',
    items: [
      { to: '/workbench', label: 'Data Workbench (Excel)', icon: <Sheet size={16} /> },
      { to: '/explorer', label: 'Incident Explorer', icon: <TableProperties size={16} /> },
      { to: '/reports', label: 'Reports & Export', icon: <FileBarChart size={16} /> },
      { to: '/upload', label: 'Excel Upload', icon: <Upload size={16} /> },
      { to: '/settings', label: 'Settings & Mapping', icon: <SettingsIcon size={16} /> },
    ],
  },
];

const NO_FILTER_ROUTES = ['/upload', '/settings'];

export function Layout({ children }: { children: ReactNode }) {
  const { stats, filtered, filters, loading, progress, error, reload, settings, updateSettings, dateFieldOptions, mode, incidents } = useData();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const loc = useLocation();
  const nf = activeFilterCount(filters);
  const showFilters = !NO_FILTER_ROUTES.includes(loc.pathname);
  const undated = filtered.filter((i) => i.date === null).length;

  return (
    <div className="flex h-full">
      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-40 flex w-60 shrink-0 flex-col bg-navy-950 text-blue-100 transition-transform lg:static lg:translate-x-0',
          navOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex items-center gap-2.5 px-5 py-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-navy-700">
            <Activity size={18} className="text-blue-200" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold text-white">Network Incident</div>
            <div className="text-[11px] text-blue-300">Analytics Hub</div>
          </div>
        </div>
        <nav className="scroll-thin flex-1 overflow-y-auto px-3 pb-4">
          {NAV.map((g) => (
            <div key={g.group} className="mb-4">
              <div className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-blue-300/60">{g.group}</div>
              {g.items.map((it) => (
                <NavLink
                  key={it.to}
                  to={it.to}
                  end={it.to === '/'}
                  onClick={() => setNavOpen(false)}
                  className={({ isActive }) =>
                    clsx(
                      'mb-0.5 flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition',
                      isActive ? 'bg-navy-700 font-medium text-white' : 'text-blue-100/80 hover:bg-navy-900 hover:text-white',
                    )
                  }
                >
                  {it.icon}
                  {it.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="border-t border-white/10 px-5 py-3 text-[11px] text-blue-300/80">
          <div className="flex items-center gap-1.5">
            <Database size={12} /> {mode === 'supabase' ? 'Supabase storage' : 'Browser storage (IndexedDB)'}
          </div>
          {supabase && (
            <button className="mt-2 flex items-center gap-1.5 hover:text-white" onClick={() => supabase!.auth.signOut()}>
              <LogOut size={12} /> Sign out
            </button>
          )}
        </div>
      </aside>
      {navOpen && <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setNavOpen(false)} />}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 lg:px-6">
            <button className="rounded p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setNavOpen(true)}>
              <Menu size={18} />
            </button>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              <span>
                <b className="font-semibold text-navy-900">{stats.uniqueIncidents.toLocaleString()}</b> unique incidents
              </span>
              <span>
                <b className="font-semibold text-slate-700">{stats.totalRows.toLocaleString()}</b> rows
              </span>
              <span>
                <b className="font-semibold text-slate-700">{stats.duplicateRows.toLocaleString()}</b> duplicates removed
              </span>
              {nf > 0 && (
                <span className="text-accent-500">
                  <b className="font-semibold">{filtered.length.toLocaleString()}</b> in current filter
                </span>
              )}
            </div>
            <div className="ml-auto flex items-center gap-2">
              {showFilters && (
                <>
                  <Select
                    label="Date field"
                    value={settings.primaryDateField}
                    onChange={(v) => updateSettings({ primaryDateField: v })}
                    options={dateFieldOptions}
                  />
                  <button
                    onClick={() => setFiltersOpen((o) => !o)}
                    className={clsx(
                      'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium',
                      nf ? 'border-navy-800 bg-navy-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                    )}
                  >
                    <Filter size={14} /> Filters{nf ? ` (${nf})` : ''}
                  </button>
                </>
              )}
              <button title="Reload data" onClick={() => void reload()} className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50">
                <RefreshCcw size={15} />
              </button>
            </div>
          </div>
          {showFilters && filtersOpen && <FilterPanel onClose={() => setFiltersOpen(false)} />}
        </header>
        <main className="flex-1 px-4 py-5 lg:px-6">
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              Failed to load data: {error}
              {mode === 'supabase' && <span> — check that supabase/schema.sql has been applied.</span>}
            </div>
          )}
          {loading ? (
            <div className="flex h-64 items-center justify-center">
              <Spinner label={progress ? `${progress.label ?? 'Loading'} ${progress.done.toLocaleString()} / ${progress.total.toLocaleString()}` : 'Loading data…'} />
            </div>
          ) : (
            <>
              {showFilters && incidents.length > 0 && undated > 0 && nf === 0 && (
                <div className="mb-3 text-[11px] text-slate-500">
                  {undated.toLocaleString()} incident(s) have a blank or invalid value in the selected date field and are excluded from time-based charts.
                </div>
              )}
              {children}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

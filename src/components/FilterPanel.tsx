import { X } from 'lucide-react';
import { EMPTY_FILTERS, FILTER_DIMS, useData } from '../store/DataContext';
import { MONTH_NAMES } from '../lib/parse';
import { Button, MultiSelect } from './ui';

export function FilterPanel({ onClose }: { onClose: () => void }) {
  const { filters, setFilters, filterOptions } = useData();
  const setDim = (k: string, v: string[]) => setFilters((f) => ({ ...f, dims: { ...f.dims, [k]: v } }));
  return (
    <div className="border-t border-slate-100 bg-slate-50/80 px-4 py-3 lg:px-6">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-6">
        <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-500">
          From
          <input type="date" value={filters.dateFrom} onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))} className="w-full text-sm text-slate-800 outline-none" />
        </label>
        <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-500">
          To
          <input type="date" value={filters.dateTo} onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))} className="w-full text-sm text-slate-800 outline-none" />
        </label>
        <MultiSelect label="Year" options={filterOptions.years ?? []} value={filters.years} onChange={(v) => setFilters((f) => ({ ...f, years: v }))} />
        <MultiSelect
          label="Month"
          options={MONTH_NAMES.map((m, i) => ({ value: String(i + 1).padStart(2, '0'), label: m }))}
          value={filters.months}
          onChange={(v) => setFilters((f) => ({ ...f, months: v }))}
        />
        <MultiSelect label="Quarter" options={['Q1', 'Q2', 'Q3', 'Q4']} value={filters.quarters} onChange={(v) => setFilters((f) => ({ ...f, quarters: v }))} />
        {FILTER_DIMS.map((d) => (
          <MultiSelect key={d.key} label={d.label} options={filterOptions[d.key] ?? []} value={filters.dims[d.key] ?? []} onChange={(v) => setDim(d.key, v)} />
        ))}
      </div>
      <div className="mt-2 flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => setFilters(EMPTY_FILTERS)}>
          Clear all
        </Button>
        <Button size="sm" onClick={onClose}>
          <X size={12} /> Close
        </Button>
      </div>
    </div>
  );
}

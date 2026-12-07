import clsx from 'clsx';
import { useMemo, useRef, useState, forwardRef, useImperativeHandle } from 'react';
import { FUNCTION_HELP } from '../../lib/formula';

export interface FormulaInputHandle {
  insert: (text: string) => void;
  focus: () => void;
}

/** Formula text box with [column] autocomplete (type "[" to get suggestions). */
export const FormulaInput = forwardRef<
  FormulaInputHandle,
  { value: string; onChange: (v: string) => void; columns: string[]; rows?: number; placeholder?: string; onFocus?: () => void; className?: string; invalid?: boolean; onEnter?: () => void }
>(function FormulaInput({ value, onChange, columns, rows = 3, placeholder, onFocus, className, invalid, onEnter }, ref) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState(0);
  const [focused, setFocused] = useState(false);
  const [hi, setHi] = useState(0);

  const query = useMemo(() => {
    const before = value.slice(0, caret);
    const open = before.lastIndexOf('[');
    if (open < 0 || before.lastIndexOf(']') > open) return null;
    return { start: open, text: before.slice(open + 1).replace(/^@/, '').replace(/^\[/, ''), at: before[open + 1] === '@' };
  }, [value, caret]);
  const suggestions = useMemo(() => {
    if (!query) return [];
    const q = query.text.toLowerCase();
    return columns.filter((c) => c.toLowerCase().includes(q)).slice(0, 12);
  }, [query, columns]);

  const insertAt = (text: string, from: number, to: number) => {
    const next = value.slice(0, from) + text + value.slice(to);
    onChange(next);
    const pos = from + text.length;
    requestAnimationFrame(() => {
      ta.current?.focus();
      ta.current?.setSelectionRange(pos, pos);
      setCaret(pos);
    });
  };
  const pick = (name: string) => {
    if (!query) return;
    insertAt(`[${query.at ? '@' : ''}${name}]`, query.start, caret);
  };

  useImperativeHandle(ref, () => ({
    insert: (text: string) => {
      const el = ta.current;
      const from = el ? el.selectionStart : value.length;
      const to = el ? el.selectionEnd : value.length;
      insertAt(text, from, to);
    },
    focus: () => ta.current?.focus(),
  }));

  const open = focused && suggestions.length > 0;
  return (
    <div className={clsx('relative', className)}>
      <textarea
        ref={ta}
        value={value}
        rows={rows}
        spellCheck={false}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          setCaret(e.target.selectionStart);
          setHi(0);
        }}
        onSelect={(e) => setCaret((e.target as HTMLTextAreaElement).selectionStart)}
        onFocus={() => {
          setFocused(true);
          onFocus?.();
        }}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, suggestions.length - 1)); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); return; }
            if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(suggestions[hi]); return; }
            if (e.key === 'Escape') { setFocused(false); return; }
          }
          if (e.key === 'Enter' && !e.shiftKey && onEnter) {
            e.preventDefault();
            onEnter();
          }
        }}
        className={clsx(
          'w-full resize-y rounded-lg border bg-white px-3 py-2 font-mono text-[13px] leading-5 text-slate-800 outline-none',
          invalid ? 'border-red-300 focus:border-red-400' : 'border-slate-200 focus:border-accent-400',
        )}
      />
      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-80 rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
          <div className="px-3 pb-1 text-[10px] uppercase tracking-wider text-slate-400">Columns</div>
          {suggestions.map((s, i) => (
            <button
              key={s}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(s);
              }}
              className={clsx('block w-full truncate px-3 py-1 text-left text-sm', i === hi ? 'bg-accent-100 text-navy-900' : 'text-slate-700 hover:bg-slate-50')}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

export function FunctionReference({ onInsert, columns }: { onInsert: (text: string) => void; columns: string[] }) {
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'fn' | 'col'>('fn');
  const l = q.toLowerCase();
  return (
    <div className="flex h-full flex-col">
      <div className="mb-2 flex gap-1">
        {(['fn', 'col'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={clsx('rounded-md px-2.5 py-1 text-xs font-medium', tab === t ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-100')}>
            {t === 'fn' ? 'Functions' : 'Columns'}
          </button>
        ))}
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="mb-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm outline-none focus:border-accent-400" />
      <div className="scroll-thin min-h-0 flex-1 overflow-auto">
        {tab === 'fn'
          ? FUNCTION_HELP.filter((f) => !l || f.name.toLowerCase().includes(l) || f.desc.toLowerCase().includes(l)).map((f) => (
              <button key={f.name} onClick={() => onInsert(f.sig)} className="block w-full rounded px-2 py-1.5 text-left hover:bg-accent-50" title="Insert example">
                <div className="text-xs font-semibold text-navy-900">{f.name}</div>
                <div className="truncate font-mono text-[11px] text-accent-500">{f.sig}</div>
                <div className="text-[11px] text-slate-500">{f.desc}</div>
              </button>
            ))
          : columns.filter((c) => !l || c.toLowerCase().includes(l)).map((c) => (
              <button key={c} onClick={() => onInsert(`[${c}]`)} className="block w-full truncate rounded px-2 py-1 text-left text-sm text-slate-700 hover:bg-accent-50">
                [{c}]
              </button>
            ))}
      </div>
    </div>
  );
}

import type { Session } from '@supabase/supabase-js';
import { Activity } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { supabase } from '../lib/store';
import { Button, Spinner } from './ui';

/** Requires a Supabase session when Supabase storage is configured. */
export function AuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!supabase) return <>{children}</>;
  if (!ready) return <div className="flex h-full items-center justify-center"><Spinner label="Connecting…" /></div>;
  if (session) return <>{children}</>;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = mode === 'signin' ? await supabase!.auth.signInWithPassword({ email, password }) : await supabase!.auth.signUp({ email, password });
    setBusy(false);
    if (res.error) setMsg(res.error.message);
    else if (mode === 'signup' && !res.data.session) setMsg('Account created. Check your email to confirm, then sign in.');
  };

  return (
    <div className="flex h-full items-center justify-center bg-gradient-to-br from-navy-950 to-navy-800 p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-2xl">
        <div className="mb-6 flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-navy-900"><Activity size={20} className="text-blue-200" /></div>
          <div>
            <div className="font-semibold text-navy-900">Network Incident Analytics Hub</div>
            <div className="text-xs text-slate-500">{mode === 'signin' ? 'Sign in to continue' : 'Create an account'}</div>
          </div>
        </div>
        <label className="mb-3 block text-xs font-medium text-slate-600">
          Email
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-accent-400" />
        </label>
        <label className="mb-4 block text-xs font-medium text-slate-600">
          Password
          <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-accent-400" />
        </label>
        {msg && <div className="mb-3 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-700">{msg}</div>}
        <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Sign up'}</Button>
        <button type="button" className="ml-3 text-xs text-accent-500 hover:underline" onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}>
          {mode === 'signin' ? 'Create an account' : 'Have an account? Sign in'}
        </button>
      </form>
    </div>
  );
}

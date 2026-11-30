import { useState, type FormEvent } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Brand } from '@/components/bati/primitives';
import { batiHead } from '@/features/bati/routing';
import { dashboardForRole } from '@/features/bati/model';

export const Route = createFileRoute('/auth')({
  head: () => batiHead('Sign in', 'Sign in to your Backspace AI Trust™ assessment workspace.'),
  component: SignIn,
});

function SignIn() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const result = await supabase.auth.signInWithPassword({email, password});
      if (result.error) throw result.error;
      const user = await supabase.auth.getUser();
      if (user.error || !user.data.user) throw new Error('Please sign in again.');
      const roles = await supabase.from('user_roles').select('role').eq('user_id', user.data.user.id);
      if (roles.error) throw roles.error;
      if (!roles.data.length) {setError('Your account has no workspace access yet. Contact your administrator.'); return;}
      await navigate({to:'/$role/$section', params:{role:dashboardForRole(roles.data.map(row => row.role)), section:'dashboard'}});
    } catch (cause) {setError(cause instanceof Error ? cause.message : 'Sign-in failed. Please try again.');}
    finally {setBusy(false);}
  }
  return <main className="auth-page"><div className="w-full max-w-[420px]"><div className="auth-brand"><Brand/></div><section className="auth-card"><h1>Sign in to your workspace</h1><p>Backspace AI Trust™ Assessment Platform</p><form className="form-grid" onSubmit={submit}><label className="field">Email address<input required type="email" autoComplete="username" value={email} onChange={event=>setEmail(event.target.value)}/></label><label className="field">Password<input required type="password" autoComplete="current-password" value={password} onChange={event=>setPassword(event.target.value)}/></label>{error && <p role="alert" className="form-error">{error}</p>}<Button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button></form><div className="auth-foot"><Link to="/">Return to demonstration dashboard</Link></div></section></div></main>;
}
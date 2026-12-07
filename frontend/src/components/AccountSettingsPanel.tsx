import { useEffect, useState, type CSSProperties } from 'react';
import type { User } from '@supabase/supabase-js';
import { requestEmailSignInCode, supabase, verifyEmailSignInCode } from '@/lib/supabase';

export default function AccountSettingsPanel() {
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getUser().then(({ data }) => setUser(data.user));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  const sendCode = async () => {
    setBusy(true); setMessage('');
    try { await requestEmailSignInCode(email.trim()); setSent(true); setCode(''); setMessage(`Enter the 6-digit sign-in code sent to ${email.trim()}. Keep BitPads open on this device.`); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not send a sign-in code.'); }
    finally { setBusy(false); }
  };

  const verifyCode = async () => {
    setBusy(true); setMessage('');
    try { await verifyEmailSignInCode(email.trim(), code); setMessage('You’re signed in. Your notes will sync when you’re online.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'That code could not be verified. Check it and try again.'); }
    finally { setBusy(false); }
  };

  const card: CSSProperties = { padding: 14, borderRadius: 10, background: 'var(--surface)', border: '1px solid var(--border)' };
  const field: CSSProperties = { width: '100%', boxSizing: 'border-box', marginTop: 8 };
  if (!supabase) return <div style={{ ...card, color: 'var(--text-muted)', fontSize: 13 }}>Account sign-in will be available after cloud configuration is deployed.</div>;
  if (user) {
    const linkedOwner = localStorage.getItem('bitpads-cloud-owner-v1');
    const workspaceConflict = linkedOwner && linkedOwner !== user.id;
    return <div style={{ display: 'grid', gap: 12 }}>
    <div style={card}>
      <div style={{ fontWeight: 800, marginBottom: 6 }}>Signed in</div>
      <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{user.email}</div>
    </div>
    <div style={{ fontSize: 12, lineHeight: 1.6, color: workspaceConflict ? 'var(--pixel-yellow)' : 'var(--text-muted)' }}>{workspaceConflict ? 'This device’s notes are linked to a different account, so they are not being uploaded here.' : 'Notes save on this device first. When you’re online, your private workspace syncs to your account.'}</div>
    <button className="btn secondary" onClick={() => void supabase.auth.signOut()}>Sign out</button>
    {message && <div role="status" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{message}</div>}
  </div>;
  }
  return <div style={{ display: 'grid', gap: 12 }}>
    <div style={{ ...card, fontSize: 12, lineHeight: 1.6, color: 'var(--text-muted)' }}>Sign in with a one-time email code. Enter it here to keep this iPad app signed in. Your notes remain available locally, even offline.</div>
    <label style={{ fontSize: 12, fontWeight: 700 }}>Email<input className="input" style={field} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></label>
    {!sent ? <button className="btn primary" disabled={busy || !email.trim()} onClick={() => void sendCode()}>{busy ? 'Sending…' : 'Send me a sign-in code'}</button> : <>
      <label style={{ fontSize: 12, fontWeight: 700 }}>6-digit code<input className="input" style={{ ...field, letterSpacing: '0.18em', fontVariantNumeric: 'tabular-nums' }} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" /></label>
      <button className="btn primary" disabled={busy || code.length !== 6} onClick={() => void verifyCode()}>{busy ? 'Checking…' : 'Verify code and sign in'}</button>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn secondary" disabled={busy} onClick={() => void sendCode()}>Send a new code</button>
        <button className="btn secondary" disabled={busy} onClick={() => { setSent(false); setEmail(''); setCode(''); setMessage(''); }}>Use a different email</button>
      </div>
    </>}
    {message && <div role="status" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{message}</div>}
  </div>;
}

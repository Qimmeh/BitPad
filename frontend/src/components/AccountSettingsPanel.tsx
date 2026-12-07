import { useEffect, useState, type CSSProperties } from 'react';
import type { User } from '@supabase/supabase-js';
import { requestEmailSignInLink, supabase } from '@/lib/supabase';

export default function AccountSettingsPanel() {
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getUser().then(({ data }) => setUser(data.user));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  const sendLink = async () => {
    setBusy(true); setMessage('');
    try {
      await requestEmailSignInLink(email.trim());
      setSent(true);
      setMessage(`Check ${email.trim()} and open the sign-in link on this iPad to finish signing in to BitPads.`);
    }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not send a sign-in link.'); }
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
    <div style={{ ...card, fontSize: 12, lineHeight: 1.6, color: 'var(--text-muted)' }}>We’ll email you a one-time sign-in link. Open it on this iPad to sign in to BitPads. Your notes remain available locally, even offline.</div>
    <label style={{ fontSize: 12, fontWeight: 700 }}>Email<input className="input" style={field} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></label>
    {!sent ? <button className="btn primary" disabled={busy || !email.trim()} onClick={() => void sendLink()}>{busy ? 'Sending…' : 'Email me a sign-in link'}</button> : <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn secondary" disabled={busy} onClick={() => void sendLink()}>Send a new link</button>
        <button className="btn secondary" disabled={busy} onClick={() => { setSent(false); setEmail(''); setMessage(''); }}>Use a different email</button>
      </div>
    </>}
    {message && <div role="status" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{message}</div>}
  </div>;
}

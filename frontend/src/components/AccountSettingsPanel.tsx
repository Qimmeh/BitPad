import { useEffect, useState, type CSSProperties } from 'react';
import type { User } from '@supabase/supabase-js';
import { requestEmailSignInLink, signInWithGoogle, supabase, verifyPastedEmailSignInLink } from '@/lib/supabase';

export default function AccountSettingsPanel() {
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState('');
  const [pastedLink, setPastedLink] = useState('');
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
      setMessage(`Check ${email.trim()}. Copy the sign-in link without opening it, return to BitPads, and paste it below.`);
    }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not send a sign-in link.'); }
    finally { setBusy(false); }
  };

  const signInWithGoogleAccount = async () => {
    setBusy(true); setMessage('');
    try { await signInWithGoogle(); }
    catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not start Google sign-in.');
      setBusy(false);
    }
  };

  const signInWithPastedLink = async () => {
    setBusy(true); setMessage('');
    try {
      await verifyPastedEmailSignInLink(pastedLink.trim());
      setPastedLink('');
      setMessage('You’re signed in. Your notes will sync when you’re online.');
    }
    catch (error) { setMessage(error instanceof Error ? error.message : 'That sign-in link could not be verified. Request a new link and try again.'); }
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
    <button className="btn secondary" onClick={() => { if (supabase) void supabase.auth.signOut(); }}>Sign out</button>
    {message && <div role="status" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{message}</div>}
  </div>;
  }
  return <div style={{ display: 'grid', gap: 12 }}>
    <button className="btn primary" disabled={busy} onClick={() => void signInWithGoogleAccount()}>{busy ? 'Opening Google…' : 'Continue with Google'}</button>
    <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 11 }}>or use email</div>
    <div style={{ ...card, fontSize: 12, lineHeight: 1.6, color: 'var(--text-muted)' }}>We’ll email you a one-time sign-in link. Copy the link from the email without opening it, return here, and paste it below. Opening the link in Safari first uses it up. Your notes remain available locally, even offline.</div>
    <label style={{ fontSize: 12, fontWeight: 700 }}>Email<input className="input" style={field} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></label>
    {!sent ? <button className="btn primary" disabled={busy || !email.trim()} onClick={() => void sendLink()}>{busy ? 'Sending…' : 'Email me a sign-in link'}</button> : <>
      <label style={{ fontSize: 12, fontWeight: 700 }}>Paste sign-in link<textarea className="input" style={{ ...field, minHeight: 86, resize: 'vertical', overflowWrap: 'anywhere' }} autoCapitalize="off" autoCorrect="off" spellCheck={false} value={pastedLink} onChange={(e) => setPastedLink(e.target.value)} placeholder="Copy the sign-in link from your email and paste it here" /></label>
      <button className="btn primary" disabled={busy || !pastedLink.trim()} onClick={() => void signInWithPastedLink()}>{busy ? 'Verifying…' : 'Verify link and sign in'}</button>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn secondary" disabled={busy} onClick={() => void sendLink()}>Send a new link</button>
        <button className="btn secondary" disabled={busy} onClick={() => { setSent(false); setEmail(''); setPastedLink(''); setMessage(''); }}>Use a different email</button>
      </div>
    </>}
    {message && <div role="status" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{message}</div>}
  </div>;
}

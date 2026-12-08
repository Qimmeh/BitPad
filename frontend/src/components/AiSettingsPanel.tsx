import { useEffect, useState } from 'react';
import {
  AI_SETTINGS_CHANGED_EVENT,
  AI_SETTINGS_SYNC_STATUS_EVENT,
  getAiSettingsSyncStatus,
  readAiSettings,
  readAiSettingsForUser,
  writeAiSettings,
  type AiSettingsSyncStatus,
} from '@/lib/ai-settings';
import { useAuthUser } from '@/lib/useAuthUser';

export default function AiSettingsPanel({ onSignIn }: { onSignIn?: () => void }) {
  const [settings, setSettings] = useState(readAiSettings);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [actionDraft, setActionDraft] = useState('');
  const [syncStatus, setSyncStatus] = useState<AiSettingsSyncStatus>('loading');
  const { user, loading, configured } = useAuthUser();

  useEffect(() => {
    if (!user) return;
    const ownerId = user.id;
    setSettings(readAiSettingsForUser(ownerId));
    setHasUnsavedChanges(false);
    setSyncStatus(getAiSettingsSyncStatus(ownerId) ?? 'loading');
    const handleSettingsChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ settings: typeof settings; ownerId?: string; source?: 'local' | 'cloud' }>).detail;
      if (detail?.ownerId === ownerId && detail.source === 'cloud') {
        setSettings(detail.settings);
        setHasUnsavedChanges(false);
      }
    };
    const handleSyncStatus = (event: Event) => {
      const detail = (event as CustomEvent<{ ownerId: string; status: AiSettingsSyncStatus }>).detail;
      if (detail?.ownerId === ownerId) {
        setSyncStatus(detail.status);
        if (detail.status === 'error') setHasUnsavedChanges(true);
      }
    };
    window.addEventListener(AI_SETTINGS_CHANGED_EVENT, handleSettingsChanged);
    window.addEventListener(AI_SETTINGS_SYNC_STATUS_EVENT, handleSyncStatus);
    return () => {
      window.removeEventListener(AI_SETTINGS_CHANGED_EVENT, handleSettingsChanged);
      window.removeEventListener(AI_SETTINGS_SYNC_STATUS_EVENT, handleSyncStatus);
    };
  }, [user?.id]);

  const update = (next: typeof settings) => {
    setSettings(next);
    setHasUnsavedChanges(true);
  };

  const save = () => {
    if (!user || !hasUnsavedChanges) return;
    writeAiSettings(settings, user.id);
    setHasUnsavedChanges(false);
  };

  const addAction = () => {
    const text = actionDraft.trim();
    if (!text) return;
    update({ ...settings, quickActions: [...settings.quickActions, text] });
    setActionDraft('');
  };

  if (loading) return <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>Checking account…</div>;
  if (!configured) return <div style={{ padding: 14, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text-muted)', fontSize: 12, lineHeight: 1.6 }}>AI settings require account sign-in. Account sign-in is not configured in this build.</div>;
  if (!user) return (
    <div style={{ padding: 16, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', display: 'grid', gap: 10 }}>
      <div style={{ fontWeight: 800, fontSize: 13 }}>Sign in to configure AI</div>
      <div style={{ color: 'var(--text-muted)', fontSize: 12, lineHeight: 1.6 }}>Your OpenRouter key, model, and custom actions are only editable while you’re signed in.</div>
      {onSignIn && <button className="btn primary" onClick={onSignIn} style={{ justifySelf: 'start' }}>Go to account</button>}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '60vh', overflowY: 'auto', paddingRight: 3 }}>
      <div style={{ color: 'var(--text-muted)', fontSize: 12, lineHeight: 1.5 }}>
        Connect an OpenRouter account. Your key, model, and quick actions sync with your BitPads account across devices.
      </div>
      <div role="status" style={{ color: syncStatus === 'error' ? 'var(--coral)' : 'var(--text-muted)', fontSize: 11 }}>
        {syncStatus === 'loading' ? 'Loading account AI settings…' : hasUnsavedChanges ? 'You have unsaved changes.' : syncStatus === 'saving' ? 'Saving to your account…' : syncStatus === 'error' ? 'Could not sync. Your changes are still saved on this device. Try Save again.' : 'Saved and synced with your account.'}
      </div>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 700 }}>
        OpenRouter API key
        <input
          className="input"
          type="password"
          autoComplete="off"
          value={settings.apiKey}
          disabled={syncStatus === 'loading'}
          onChange={(event) => update({ ...settings, apiKey: event.target.value })}
          placeholder="sk-or-v1-…"
          style={{ padding: '8px 10px', fontSize: 12 }}
        />
      </label>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 700 }}>
        Model ID
        <input
          className="input"
          autoComplete="off"
          value={settings.model}
          disabled={syncStatus === 'loading'}
          onChange={(event) => update({ ...settings, model: event.target.value })}
          placeholder="Type any OpenRouter model ID"
          style={{ padding: '8px 10px', fontSize: 12 }}
        />
        <span style={{ color: 'var(--text-muted)', fontSize: 11, fontWeight: 400 }}>
          Type or paste any model ID supported by OpenRouter, for example nvidia/nemotron-3-nano-30b-a3b:free.
        </span>
      </label>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700 }}>Custom quick actions</div>
        {settings.quickActions.map((action, index) => (
          <div key={`${action}-${index}`} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 9px', border: '1px solid var(--border)', borderRadius: 8, background: 'var(--surface)' }}>
            <span style={{ flex: 1, minWidth: 0, fontSize: 12 }}>{action}</span>
            <button className="icon-btn" aria-label={`Remove ${action}`} title="Remove quick action" disabled={syncStatus === 'loading'} style={{ width: 24, height: 24 }} onClick={() => update({ ...settings, quickActions: settings.quickActions.filter((_, i) => i !== index) })}>×</button>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 6 }}>
          <input className="input" value={actionDraft} disabled={syncStatus === 'loading'} onChange={(event) => setActionDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addAction(); } }} placeholder="e.g. Turn this page into flashcards" style={{ minWidth: 0, flex: 1, padding: '7px 9px', fontSize: 11 }} />
          <button className="btn secondary" onClick={addAction} disabled={syncStatus === 'loading' || !actionDraft.trim()} style={{ padding: '6px 9px', fontSize: 11 }}>Add</button>
        </div>
      </div>
      <button
        className="btn primary"
        onClick={save}
        disabled={syncStatus === 'loading' || syncStatus === 'saving' || !hasUnsavedChanges}
        style={{ alignSelf: 'flex-start', minWidth: 96 }}
      >
        {syncStatus === 'saving' ? 'Saving…' : hasUnsavedChanges ? 'Save changes' : 'Saved'}
      </button>
    </div>
  );
}

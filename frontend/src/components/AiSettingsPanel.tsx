import { useState } from 'react';
import { readAiSettings, writeAiSettings } from '@/lib/ai-settings';

export default function AiSettingsPanel() {
  const [settings, setSettings] = useState(readAiSettings);
  const [actionDraft, setActionDraft] = useState('');

  const update = (next: typeof settings) => {
    setSettings(next);
    writeAiSettings(next);
  };

  const addAction = () => {
    const text = actionDraft.trim();
    if (!text) return;
    update({ ...settings, quickActions: [...settings.quickActions, text] });
    setActionDraft('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '60vh', overflowY: 'auto', paddingRight: 3 }}>
      <div style={{ color: 'var(--text-muted)', fontSize: 12, lineHeight: 1.5 }}>
        Connect an OpenRouter account. Your key and preferences are stored locally on this device.
      </div>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 700 }}>
        OpenRouter API key
        <input
          className="input"
          type="password"
          autoComplete="off"
          value={settings.apiKey}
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
            <button className="icon-btn" aria-label={`Remove ${action}`} title="Remove quick action" style={{ width: 24, height: 24 }} onClick={() => update({ ...settings, quickActions: settings.quickActions.filter((_, i) => i !== index) })}>×</button>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 6 }}>
          <input className="input" value={actionDraft} onChange={(event) => setActionDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addAction(); } }} placeholder="e.g. Turn this page into flashcards" style={{ minWidth: 0, flex: 1, padding: '7px 9px', fontSize: 11 }} />
          <button className="btn secondary" onClick={addAction} disabled={!actionDraft.trim()} style={{ padding: '6px 9px', fontSize: 11 }}>Add</button>
        </div>
      </div>
    </div>
  );
}

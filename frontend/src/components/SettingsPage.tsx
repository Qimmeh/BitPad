import { useRef, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import AccountSettingsPanel from '@/components/AccountSettingsPanel';
import AiSettingsPanel from '@/components/AiSettingsPanel';
import Icon from '@/components/Icon';
import { useAuthUser } from '@/lib/useAuthUser';
import { decodeNoteFile } from '@/lib/notability-import';
import { db } from '@/lib/db';
import { importCourseFile } from '@/lib/course-import';
import type { Note, PaperStyle } from '@/types';

const PAPER_CHOICES: { id: PaperStyle; label: string }[] = [
  { id: 'blank', label: 'Blank' },
  { id: 'dots', label: 'Dot Grid' },
  { id: 'ruled', label: 'Ruled' },
  { id: 'grid', label: 'Square Grid' },
];

export function AccountPage({ onBack }: { onBack: () => void }) {
  return (
    <SettingsFrame title="Account" subtitle="Manage sign-in and sync for this device." action={<button className="btn secondary" onClick={onBack}>Back to settings</button>}>
      <AccountSettingsPanel />
    </SettingsFrame>
  );
}

export default function SettingsPage({
  onOpenAccount,
  onOpenNote,
  appZoom = 1,
  onAppZoomChange,
}: {
  onOpenAccount: () => void;
  onOpenNote: (noteId: string) => void;
  appZoom?: number;
  onAppZoomChange?: (factor: number) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState('');
  const { user, loading, configured } = useAuthUser();
  const scanlines = useAppStore((s) => s.scanlines);
  const setScanlines = useAppStore((s) => s.setScanlines);
  const penMode = useAppStore((s) => s.penMode);
  const setPenMode = useAppStore((s) => s.setPenMode);
  const defaultPaperStyle = useAppStore((s) => s.defaultPaperStyle);
  const setDefaultPaperStyle = useAppStore((s) => s.setDefaultPaperStyle);
  const paperTheme = useAppStore((s) => s.paperTheme);
  const setPaperTheme = useAppStore((s) => s.setPaperTheme);
  const clearAllData = useAppStore((s) => s.clearAllData);

  const importNote = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setImportError('');
    try {
      if (!file.name.toLowerCase().endsWith('.note')) {
        const { dataUrl, pageBackgrounds } = await importCourseFile(file);
        const title = file.name.replace(/\.[^.]+$/, '') || 'Imported Course File';
        const id = useAppStore.getState().addNote({ title, folderId: null });
        const createdAt = Date.now();
        const attachment = { name: file.name, type: file.type || 'application/octet-stream', dataUrl };
        await db.saveNote({ id, title, strokes: [], folderId: null, createdAt, updatedAt: createdAt, pageCount: pageBackgrounds.length, pageBackgrounds, attachment });
        useAppStore.getState().updateNote(id, { attachment, pageBackgrounds, pageCount: pageBackgrounds.length });
        onOpenNote(id);
        return;
      }
      const buffer = await file.arrayBuffer();
      const decoded = window.api?.notabilityImport ? await window.api.notabilityImport(buffer) : await decodeNoteFile(buffer);
      const imported = decoded.notes?.[0];
      if (!imported) throw new Error('No notes were found in that file.');
      const title = imported.title || file.name.replace(/\.note$/i, '') || 'Imported Note';
      const state = useAppStore.getState();
      const id = state.addNote({ title, folderId: null });
      state.updateNote(id, { strokes: imported.strokes ?? [], texts: imported.texts ?? [], pageCount: imported.pageCount });
      await db.saveNote({
        id, title, strokes: imported.strokes ?? [], texts: imported.texts ?? [],
        folderId: null, createdAt: Date.now(), updatedAt: Date.now(),
        pageCount: imported.pageCount,
      } as Note);
      onOpenNote(id);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Import failed.');
    } finally {
      event.target.value = '';
    }
  };

  const profileLabel = loading ? 'Checking account…' : user?.email ?? 'Local workspace';
  return (
    <SettingsFrame title="Settings" subtitle="Personalize your notebook and AI tools.">
      <input ref={fileRef} type="file" accept=".note,.pdf,image/*,.docx,.pptx,.xlsx,.txt,.rtf,.md,.html,.csv" hidden onChange={(event) => void importNote(event)} />

      <section style={{ ...card, display: 'flex', alignItems: 'center', gap: 14, padding: 16 }}>
        <div style={{ width: 48, height: 48, borderRadius: 14, display: 'grid', placeItems: 'center', flexShrink: 0, background: user ? 'rgba(52,211,153,.14)' : 'rgba(250,204,21,.12)', border: `1px solid ${user ? 'rgba(52,211,153,.4)' : 'rgba(250,204,21,.35)'}`, color: user ? 'var(--mint)' : 'var(--pixel-yellow)', fontWeight: 900, fontSize: 20 }}>
          {(user?.email?.[0] ?? 'U').toUpperCase()}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 10, fontFamily: 'var(--font-pixel)', color: 'var(--text-muted)', marginBottom: 5 }}>PROFILE</div>
          <div style={{ fontSize: 15, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{profileLabel}</div>
          <div style={{ marginTop: 4, color: user ? 'var(--mint)' : 'var(--text-dim)', fontSize: 11 }}>{user ? 'Signed in · Sync enabled' : configured ? 'Local only · Sign in to sync and configure AI' : 'Local workspace'}</div>
        </div>
        <button className="btn secondary" onClick={onOpenAccount} style={{ flexShrink: 0 }}>{user ? 'Manage account' : 'Sign in'}</button>
      </section>

      <section style={card}>
        <SectionTitle>General</SectionTitle>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>Default paper style</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(105px, 1fr))', gap: 8 }}>
          {PAPER_CHOICES.map((choice) => {
            const active = defaultPaperStyle === choice.id;
            return <button key={choice.id} className={`btn ${active ? 'primary' : 'secondary'}`} onClick={() => setDefaultPaperStyle(choice.id)} style={{ padding: '8px 10px', fontSize: 11 }}>{choice.label}</button>;
          })}
        </div>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginTop: 14, marginBottom: 8 }}>Default paper color</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {([
            { id: 'dark', label: 'Midnight' },
            { id: 'warm', label: 'Warm Paper' },
            { id: 'light', label: 'Crisp Light' },
          ] as const).map((choice) => {
            const active = paperTheme === choice.id;
            return <button key={choice.id} className={`btn ${active ? 'primary' : 'secondary'}`} onClick={() => setPaperTheme(choice.id)} style={{ padding: '8px 10px', fontSize: 11 }}>{choice.label}</button>;
          })}
        </div>
        {onAppZoomChange && (
          <div style={{ ...row, marginTop: 14 }}>
            <div><strong>App UI scale</strong><div style={muted}>Fine-tune interface size (50%–200%, Ctrl +/-)</div></div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button className="btn secondary" style={{ padding: '5px 10px' }} onClick={() => onAppZoomChange(appZoom - 0.05)}>−</button>
              <input
                type="range"
                min="0.5"
                max="2"
                step="0.01"
                value={appZoom}
                onChange={(e) => onAppZoomChange(Number(e.target.value))}
                style={{ width: 110, accentColor: 'var(--pixel-yellow)', cursor: 'pointer' }}
              />
              <button className="btn secondary" style={{ padding: '5px 10px', minWidth: 54 }} onClick={() => onAppZoomChange(1)}>{Math.round(appZoom * 100)}%</button>
              <button className="btn secondary" style={{ padding: '5px 10px' }} onClick={() => onAppZoomChange(appZoom + 0.05)}>+</button>
            </div>
          </div>
        )}
        <div style={{ ...row, marginTop: 14 }}>
          <div><strong>Retro CRT scanlines</strong><div style={muted}>Subtle arcade screen overlay</div></div>
          <button className={`btn ${scanlines ? 'primary' : 'secondary'}`} onClick={() => setScanlines(!scanlines)}>{scanlines ? 'ON' : 'OFF'}</button>
        </div>
        <div style={{ ...row, marginTop: 10 }}>
          <div><strong>Pen Mode</strong><div style={muted}>Stylus draws; finger gestures scroll pages</div></div>
          <button className={`btn ${penMode ? 'primary' : 'secondary'}`} aria-pressed={penMode} onClick={() => setPenMode(!penMode)}>{penMode ? 'ON' : 'OFF'}</button>
        </div>
        <div style={{ ...row, marginTop: 10 }}>
          <div><strong>Import course files</strong><div style={muted}>PDFs, images, DOCX, PPTX, XLSX, text, and Notability notes · 8 MB max · 80 pages</div></div>
          <button className="btn secondary" onClick={() => fileRef.current?.click()}><Icon name="upload" size={14} /> Import file</button>
        </div>
        {importError && <div role="alert" style={{ marginTop: 9, color: 'var(--coral)', fontSize: 12 }}>{importError}</div>}
      </section>

      <section style={card}>
        <SectionTitle>AI</SectionTitle>
        <AiSettingsPanel onSignIn={onOpenAccount} />
      </section>

      <section style={{ ...card, borderColor: 'rgba(251,113,133,.3)' }}>
        <SectionTitle>Workspace data</SectionTitle>
        <div style={{ ...row }}>
          <div><strong>Reset workspace</strong><div style={muted}>Delete all notes and folders stored on this device.</div></div>
          <button className="btn danger" onClick={() => { if (window.confirm('Delete ALL notes and folders? This cannot be undone.')) clearAllData(); }}><Icon name="trash" size={14} /> Reset</button>
        </div>
      </section>
    </SettingsFrame>
  );
}

function SettingsFrame({ title, subtitle, action, children }: { title: string; subtitle: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={{ width: '100%', height: '100%', minHeight: 0, overflowY: 'auto', padding: 'clamp(18px, 4vw, 44px)', background: 'var(--bg)' }}>
      <div style={{ width: '100%', maxWidth: 920, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <header style={{ marginBottom: 4 }}>
          <div style={{ fontFamily: 'var(--font-pixel)', color: 'var(--pixel-yellow)', fontSize: 11, letterSpacing: 1, marginBottom: 8 }}>BITPADS / PREFERENCES</div>
          <h1 style={{ fontFamily: 'var(--font-pixel)', fontSize: 20 }}>{title}</h1>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginTop: 7 }}>
            <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>{subtitle}</p>
            {action}
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 style={{ fontFamily: 'var(--font-pixel)', fontSize: 12, color: 'var(--pixel-yellow)', marginBottom: 14 }}>{children}</h2>;
}

const card: React.CSSProperties = { borderRadius: 12, padding: 16, background: 'var(--bg-elevated)', border: '1px solid var(--border)' };
const row: React.CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 12px', borderRadius: 9, background: 'var(--surface)' };
const muted: React.CSSProperties = { color: 'var(--text-muted)', fontSize: 11, marginTop: 3 };

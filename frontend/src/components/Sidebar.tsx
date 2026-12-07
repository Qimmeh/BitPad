/* frontend/src/components/Sidebar.tsx — Codédex-styled navigation & folder sidebar. */
import { useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { useAppStore } from '@/store/useAppStore';
import { decodeNoteFile } from '@/lib/notability-import';
import { db } from '@/lib/db';
import Icon from '@/components/Icon';
import AiSettingsPanel from '@/components/AiSettingsPanel';
import AccountSettingsPanel from '@/components/AccountSettingsPanel';
import { supabase } from '@/lib/supabase';
import type { IconName } from '@/components/Icon';
import type { Folder, Note, PaperStyle } from '@/types';

type NavId = 'home' | 'notes' | 'gallery';

const NAV: { id: NavId; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'notes', label: 'All Notes', icon: 'note' },
  { id: 'gallery', label: 'Gallery', icon: 'grid' },
];

const PAPER_CHOICES: { id: PaperStyle; label: string }[] = [
  { id: 'blank', label: 'Blank' },
  { id: 'dots', label: 'Dot Grid' },
  { id: 'ruled', label: 'Ruled' },
  { id: 'grid', label: 'Square Grid' },
];

export default function Sidebar({
  folders,
  notes,
  activeNav,
  activeFolderId,
  onNav,
  onOpenFolder,
  onNewFolder,
  onImportNote,
}: {
  folders: Folder[];
  notes: Note[];
  activeNav: string;
  activeFolderId: string | null;
  onNav: (id: NavId) => void;
  onOpenFolder: (id: string | null) => void;
  onNewFolder: () => void;
  onImportNote?: (noteId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'general' | 'ai' | 'account'>('general');
  const [accountUser, setAccountUser] = useState<User | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const updateFolder = useAppStore((s) => s.updateFolder);
  const deleteFolder = useAppStore((s) => s.deleteFolder);
  const scanlines = useAppStore((s) => s.scanlines);
  const setScanlines = useAppStore((s) => s.setScanlines);
  const defaultPaperStyle = useAppStore((s) => s.defaultPaperStyle);
  const setDefaultPaperStyle = useAppStore((s) => s.setDefaultPaperStyle);
  const clearAllData = useAppStore((s) => s.clearAllData);
  const addNote = useAppStore((s) => s.addNote);
  const setStrokes = useAppStore((s) => s.setStrokes);
  const initHistory = useAppStore((s) => s.initHistory);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getUser().then(({ data }) => setAccountUser(data.user));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setAccountUser(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  const openAccountSettings = () => {
    setSettingsTab('account');
    setShowSettings(true);
  };

  const commitRename = () => {
    if (editingId) {
      const folder = folders.find((f) => f.id === editingId);
      const title = draft.trim() || folder?.title || 'Untitled Folder';
      if (folder && title !== folder.title) updateFolder(editingId, { title });
    }
    setEditingId(null);
    setDraft('');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.note')) {
      alert('Please select a .note file (Notability export).');
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      const decoded = window.api?.notabilityImport
        ? await window.api.notabilityImport(buffer)
        : decodeNoteFile(buffer);
      const first = decoded.notes?.[0];
      if (!first) {
        alert('No notes found in that .note file.');
        return;
      }
      const title = first.title || file.name.replace(/\.note$/i, '') || 'Imported Note';
      const id = addNote({ title, folderId: null });
      setStrokes(first.strokes ?? []);
      initHistory(first.strokes ?? []);
      void db.saveNote({
        id,
        title,
        strokes: first.strokes ?? [],
        folderId: null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      setShowSettings(false);
      onImportNote?.(id);
    } catch (err) {
      console.error('[Sidebar] import failed:', err);
      alert('Import failed: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  const visibleFolders = query.trim()
    ? folders.filter((f) => f.title.toLowerCase().includes(query.trim().toLowerCase()))
    : folders;

  const countFor = (id: string) => notes.filter((n) => n.folderId === id).length;
  const unfiledCount = notes.filter((n) => !n.folderId).length;

  return (
    <>
      <aside
        style={{
          width: 248,
          flexShrink: 0,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-elevated)',
          borderRight: '1px solid var(--border)',
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".note"
          style={{ display: 'none' }}
          onChange={handleImportFile}
        />

        {/* Workspace header */}
        <div
          style={{
            padding: '14px 16px 10px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="badge-pixel gold">Notebook</span>
          </div>
          <button
            title="Workspace Settings"
            className="icon-btn"
            style={{ width: 32, height: 32 }}
            onClick={() => setShowSettings(true)}
          >
            <Icon name="gear" size={16} />
          </button>
        </div>

        {/* Search */}
        <div style={{ padding: '4px 14px 12px' }}>
          <div style={{ position: 'relative' }}>
            <Icon
              name="search"
              size={14}
              color="var(--text-dim)"
              style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
            />
            <input
              className="input"
              type="text"
              placeholder="Filter folders..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ width: '100%', padding: '8px 10px 8px 32px', fontSize: 13 }}
            />
          </div>
        </div>

        {/* Navigation */}
        <nav style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '0 12px 12px' }}>
          {NAV.map((item) => {
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onNav(item.id)}
                style={{
                  height: 38,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '0 12px',
                  borderRadius: 10,
                  fontSize: 13,
                  fontWeight: 700,
                  color: active ? 'var(--text)' : 'var(--text-muted)',
                  background: active ? 'var(--surface-lift)' : 'transparent',
                  border: active ? '1px solid var(--border-focus)' : '1px solid transparent',
                  textAlign: 'left',
                  transition: 'background 0.12s ease, color 0.12s ease',
                }}
              >
                <Icon name={item.icon} size={16} color={active ? 'var(--pixel-yellow)' : 'currentColor'} />
                <span style={{ flex: 1 }}>{item.label}</span>
                {item.id === 'notes' && (
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11,
                      color: 'var(--text-dim)',
                    }}
                  >
                    {notes.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Folders section */}
        <div style={{ padding: '10px 14px 8px', display: 'flex', alignItems: 'center' }}>
          <span className="section-header" style={{ margin: 0 }}>
            Folders
          </span>
          <div style={{ flex: 1 }} />
          <button
            title="New folder"
            onClick={onNewFolder}
            className="icon-btn"
            style={{
              width: 26,
              height: 26,
              color: 'var(--pixel-yellow)',
              background: 'rgba(250, 204, 21, 0.1)',
              borderColor: 'rgba(250, 204, 21, 0.3)',
            }}
          >
            <Icon name="plus" size={13} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '0 10px 12px' }}>
          {visibleFolders.length === 0 && (
            <div style={{ padding: '10px 8px', fontSize: 12, color: 'var(--text-dim)' }}>
              {query ? 'No matching folders' : 'No folders yet'}
            </div>
          )}

          {visibleFolders.map((folder) => {
            const active = activeFolderId === folder.id && activeNav === 'notes';
            return (
              <div
                key={folder.id}
                onClick={() => onOpenFolder(folder.id)}
                style={{
                  height: 36,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '0 10px',
                  marginBottom: 3,
                  borderRadius: 9,
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: 600,
                  color: active ? 'var(--text)' : 'var(--text-muted)',
                  background: active ? 'var(--surface-lift)' : 'transparent',
                  border: active ? '1px solid var(--border-focus)' : '1px solid transparent',
                }}
              >
                <span
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 5,
                    background: folder.color,
                    color: '#0f1523',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Icon name="folder" size={11} strokeWidth={2.2} />
                </span>

                {editingId === folder.id ? (
                  <input
                    autoFocus
                    className="input"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={commitRename}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename();
                      if (e.key === 'Escape') {
                        setEditingId(null);
                        setDraft('');
                      }
                    }}
                    style={{ flex: 1, minWidth: 0, padding: '3px 7px', fontSize: 12 }}
                  />
                ) : (
                  <span
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setEditingId(folder.id);
                      setDraft(folder.title);
                    }}
                    title="Double-click to rename"
                    style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    {folder.title}
                  </span>
                )}

                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-dim)' }}>
                  {countFor(folder.id)}
                </span>

                <button
                  title="Delete folder (notes are kept)"
                  className="icon-btn"
                  style={{ width: 22, height: 22 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (window.confirm(`Delete "${folder.title}"? Its notes stay in All Notes.`)) {
                      deleteFolder(folder.id);
                    }
                  }}
                >
                  <Icon name="close" size={11} />
                </button>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div style={{ padding: '12px 14px 14px', borderTop: '1px solid var(--border)' }}>
          <button className="btn primary" onClick={onNewFolder} style={{ width: '100%' }}>
            <Icon name="plus" size={14} /> New Folder
          </button>
          <div
            style={{
              marginTop: 8,
              fontSize: 12,
              color: 'var(--text-dim)',
              fontFamily: 'var(--font-mono)',
              textAlign: 'center',
            }}
          >
            {notes.length} notes · {unfiledCount} unfiled
          </div>
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <div className="section-header" style={{ margin: '0 0 7px 2px' }}>User</div>
            <button
              type="button"
              aria-label={accountUser ? `Account: ${accountUser.email}` : 'Sign in to your account'}
              onClick={openAccountSettings}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '9px 10px',
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: 'var(--surface)',
                color: 'var(--text)',
                textAlign: 'left',
                cursor: 'pointer',
              }}
            >
              <span style={{
                width: 32,
                height: 32,
                flexShrink: 0,
                borderRadius: 9,
                display: 'grid',
                placeItems: 'center',
                background: accountUser ? 'rgba(34, 197, 94, 0.16)' : 'rgba(250, 204, 21, 0.12)',
                border: `1px solid ${accountUser ? 'rgba(34, 197, 94, 0.38)' : 'rgba(250, 204, 21, 0.35)'}`,
                color: accountUser ? '#86efac' : 'var(--pixel-yellow)',
                fontWeight: 900,
                fontSize: 14,
              }}>{(accountUser?.email?.[0] ?? 'U').toUpperCase()}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 12, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {accountUser?.email ?? 'Local workspace'}
                </span>
                <span style={{ display: 'block', marginTop: 3, fontSize: 10, color: accountUser ? '#86efac' : 'var(--text-dim)', fontFamily: 'var(--font-mono)' }}>
                  {accountUser ? 'SIGNED IN · SYNC ON' : 'SIGN IN TO SYNC'}
                </span>
              </span>
              <Icon name="chevron-right" size={14} color="var(--text-dim)" />
            </button>
          </div>
        </div>
      </aside>

      {/* Settings Modal */}
      {showSettings && (
        <div
          onClick={() => setShowSettings(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(8, 12, 22, 0.72)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 120,
          }}
        >
          <div
            className="popover-panel"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: settingsTab === 'ai' || settingsTab === 'account' ? 500 : 400,
              maxWidth: '92vw',
              maxHeight: '90vh',
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Icon name="gear" size={18} color="var(--pixel-yellow)" />
                <span style={{ fontFamily: 'var(--font-pixel)', fontSize: 14 }}>Settings</span>
              </div>
              <button className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => setShowSettings(false)}>
                <Icon name="close" size={14} />
              </button>
            </div>

            <div style={{ display: 'flex', gap: 6, borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
              {(['general', 'ai', 'account'] as const).map((tab) => (
                <button key={tab} className={`btn ${settingsTab === tab ? 'primary' : 'secondary'}`} onClick={() => setSettingsTab(tab)} style={{ padding: '6px 12px', fontSize: 11 }}>
                  {tab === 'general' ? 'General' : tab === 'ai' ? 'AI' : 'Account'}
                </button>
              ))}
            </div>

            {settingsTab === 'account' ? <AccountSettingsPanel /> : settingsTab === 'ai' ? <AiSettingsPanel /> : <>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>
                Default Paper Style
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                {PAPER_CHOICES.map((opt) => {
                  const active = defaultPaperStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => setDefaultPaperStyle(opt.id)}
                      style={{
                        padding: '8px 6px',
                        borderRadius: 9,
                        fontSize: 12,
                        fontWeight: 700,
                        background: active ? 'rgba(168, 85, 247, 0.22)' : 'var(--surface)',
                        border: active ? '1px solid var(--accent)' : '1px solid var(--border)',
                        color: active ? '#e9d5ff' : 'var(--text-muted)',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 12px',
                borderRadius: 10,
                background: 'var(--surface)',
                border: '1px solid var(--border)',
              }}
            >
              <div>
                <div style={{ fontSize: 13, fontWeight: 700 }}>Retro CRT Scanlines</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Subtle arcade screen overlay</div>
              </div>
              <button
                className={`btn ${scanlines ? 'primary' : ''}`}
                style={{ padding: '6px 12px', fontSize: 11 }}
                onClick={() => setScanlines(!scanlines)}
              >
                {scanlines ? 'ON' : 'OFF'}
              </button>
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                className="btn secondary"
                style={{ flex: 1 }}
                onClick={() => {
                  const input = fileInputRef.current;
                  if (!input) return;
                  input.value = '';
                  input.click();
                }}
              >
                <Icon name="upload" size={14} /> Import .note
              </button>
              <button
                className="btn danger"
                style={{ flex: 1 }}
                onClick={() => {
                  if (window.confirm('Delete ALL notes and folders? This cannot be undone.')) {
                    clearAllData();
                    setShowSettings(false);
                  }
                }}
              >
                <Icon name="trash" size={14} /> Reset Workspace
              </button>
            </div>
            </>}
          </div>
        </div>
      )}
    </>
  );
}

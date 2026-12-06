/* frontend/src/components/Sidebar.tsx — Codédex dark sidebar.
 *
 * Holds the real folder hierarchy: Home / All Notes / Gallery, then the
 * folder list with per-folder note counts, search and rename/delete.
 */
import { useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import Icon from '@/components/Icon';
import type { IconName } from '@/components/Icon';
import type { Folder, Note } from '@/types';

type NavId = 'home' | 'notes' | 'gallery';

const NAV: { id: NavId; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'notes', label: 'All Notes', icon: 'note' },
  { id: 'gallery', label: 'Gallery', icon: 'grid' },
];

export default function Sidebar({
  folders,
  notes,
  activeNav,
  activeFolderId,
  onNav,
  onOpenFolder,
  onNewFolder,
}: {
  folders: Folder[];
  notes: Note[];
  activeNav: string;
  activeFolderId: string | null;
  onNav: (id: NavId) => void;
  onOpenFolder: (id: string | null) => void;
  onNewFolder: () => void;
}) {
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const updateFolder = useAppStore((s) => s.updateFolder);
  const deleteFolder = useAppStore((s) => s.deleteFolder);

  const commitRename = () => {
    if (editingId) {
      const folder = folders.find((f) => f.id === editingId);
      const title = draft.trim() || folder?.title || 'Untitled Folder';
      if (folder && title !== folder.title) updateFolder(editingId, { title });
    }
    setEditingId(null);
    setDraft('');
  };

  const visibleFolders = query.trim()
    ? folders.filter((f) => f.title.toLowerCase().includes(query.trim().toLowerCase()))
    : folders;

  const countFor = (id: string) => notes.filter((n) => n.folderId === id).length;
  const unfiledCount = notes.filter((n) => !n.folderId).length;

  return (
    <aside
      style={{
        width: 250,
        flexShrink: 0,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg)',
        borderRight: '1px solid var(--border)',
      }}
    >
      {/* Header: settings only, app name lives on the dashboard */}
      <div style={{ height: 60, display: 'flex', alignItems: 'center', padding: '0 16px' }}>
        <button
          title="Settings"
          style={{ width: 32, height: 32, borderRadius: 8, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="gear" size={18} />
        </button>
        <div style={{ flex: 1 }} />
      </div>

      {/* Search */}
      <div style={{ padding: '8px 16px 12px' }}>
        <input
          className="input"
          type="text"
          placeholder="Search folders"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ width: '100%', fontSize: 12, fontFamily: 'var(--font-ui)', padding: '9px 12px' }}
        />
      </div>

      {/* Navigation */}
      <nav style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '0 16px 8px' }}>
        {NAV.map((item) => {
          const active = activeNav === item.id || (activeNav === 'canvas' && item.id === 'notes');
          return (
            <button
              key={item.id}
              onClick={() => onNav(item.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 12px',
                borderRadius: 10,
                fontSize: 14,
                fontWeight: 700,
                fontFamily: 'var(--font-ui)',
                color: active ? 'var(--text)' : 'var(--text-muted)',
                background: active ? 'var(--surface-lift)' : 'transparent',
                border: `1px solid ${active ? 'var(--border-focus)' : 'transparent'}`,
                textAlign: 'left',
              }}
            >
              <Icon name={item.icon} size={16} />
              <span style={{ flex: 1 }}>{item.label}</span>
              <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>
                {item.id === 'notes' ? notes.length : ''}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Folders */}
      <div style={{ padding: '12px 16px 8px', display: 'flex', alignItems: 'center' }}>
        <span className="section-header" style={{ margin: 0 }}>
          Folders
        </span>
        <div style={{ flex: 1 }} />
        <button
          title="New folder"
          onClick={onNewFolder}
          style={{
            width: 24,
            height: 24,
            borderRadius: 6,
            color: 'var(--pixel-yellow)',
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="plus" size={13} />
        </button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '0 12px 12px' }}>
        {visibleFolders.length === 0 && (
          <div style={{ padding: '10px 8px', fontSize: 12, color: 'var(--text-dim)' }}>
            {query ? 'No matching folders' : 'No folders yet'}
          </div>
        )}

        {visibleFolders.map((folder) => {
          const active = activeFolderId === folder.id && (activeNav === 'notes' || activeNav === 'canvas');
          return (
            <div
              key={folder.id}
              className="no-drag"
              onClick={() => {
                console.log('[Sidebar] folder clicked:', folder.id, folder.title);
                onOpenFolder(folder.id);
              }}
              role="button"
              tabIndex={0}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 10px',
                marginBottom: 2,
                borderRadius: 8,
                cursor: 'pointer',
                fontSize: 13,
                fontFamily: 'var(--font-ui)',
                color: active ? 'var(--text)' : 'var(--text-muted)',
                background: active ? 'var(--surface-lift)' : 'transparent',
                border: `1px solid ${active ? 'var(--border-focus)' : 'transparent'}`,
              }}
            >
              <span
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 4,
                  background: folder.color,
                  color: '#1a1a20',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="folder" size={11} strokeWidth={2} />
              </span>

              {editingId === folder.id ? (
                <input
                  autoFocus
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
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 12,
                    fontFamily: 'var(--font-ui)',
                    border: '1px solid var(--border-focus)',
                    borderRadius: 6,
                    background: 'var(--surface)',
                    color: 'var(--text)',
                    padding: '4px 8px',
                  }}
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

              <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>{countFor(folder.id)}</span>

              <button
                title="Delete folder (notes are kept)"
                onClick={(e) => {
                  e.stopPropagation();
                  if (window.confirm(`Delete "${folder.title}"? Its notes stay in All Notes.`)) {
                    deleteFolder(folder.id);
                  }
                }}
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 4,
                  color: 'var(--text-dim)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: 0.7,
                }}
              >
                <Icon name="close" size={10} />
              </button>
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <div style={{ padding: '12px 16px 16px', borderTop: '1px solid var(--border)' }}>
        <button className="btn primary" onClick={onNewFolder} style={{ width: '100%', padding: '10px 12px', fontSize: 12 }}>
          + New Folder
        </button>
        <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-dim)' }}>
          {notes.length} notes · {unfiledCount} unfiled
        </div>
      </div>
    </aside>
  );
}

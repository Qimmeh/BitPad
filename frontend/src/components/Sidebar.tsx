/* frontend/src/components/Sidebar.tsx — Codédex-styled navigation & folder sidebar. */
import { useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import Icon from '@/components/Icon';
import type { IconName } from '@/components/Icon';
import { useAuthUser } from '@/lib/useAuthUser';
import type { Folder, Note } from '@/types';

type NavId = 'home' | 'notes' | 'gallery' | 'settings' | 'account';

const NAV: { id: NavId; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'notes', label: 'All Notes', icon: 'note' },
  { id: 'gallery', label: 'Drawings', icon: 'grid' },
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
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try { return localStorage.getItem('bitpads-sidebar-collapsed') === 'true'; } catch { return false; }
  });
  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem('bitpads-sidebar-collapsed', String(next)); } catch { /* ignore */ }
      return next;
    });
  };
  const { user: accountUser } = useAuthUser();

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
    <>
      <aside
        style={{
          width: collapsed ? 64 : 248,
          flexShrink: 0,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-elevated)',
          borderRight: '1px solid var(--border)',
          transition: 'width 0.16s ease',
          overflow: 'hidden',
        }}
      >
        {/* Workspace header */}
        <div
          style={{
            padding: collapsed ? '14px 10px 10px' : '14px 16px 10px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'space-between',
            gap: 6,
          }}
        >
          {!collapsed && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="badge-pixel gold">Notebook</span>
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="icon-btn"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              style={{ width: 30, height: 30 }}
              onClick={toggleCollapsed}
            >
              <Icon name={collapsed ? 'chevron-right' : 'arrow-left'} size={14} />
            </button>
            {!collapsed && (
              <button
                title="Settings"
                className="icon-btn"
                aria-label="Settings"
                style={{ width: 30, height: 30, ...(activeNav === 'settings' ? { background: 'var(--surface-lift)', color: 'var(--pixel-yellow)', borderColor: 'var(--border-focus)' } : {}) }}
                onClick={() => onNav('settings')}
              >
                <Icon name="gear" size={16} />
              </button>
            )}
          </div>
        </div>

        {/* Search */}
        {!collapsed && <div style={{ padding: '4px 14px 12px' }}>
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
        </div>}

        {/* Navigation */}
        <nav style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: collapsed ? '0 10px 12px' : '0 12px 12px' }}>
          {NAV.map((item) => {
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                className="sidebar-nav-item"
                title={collapsed ? item.label : undefined}
                onClick={() => onNav(item.id)}
                style={{
                  height: 38,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: collapsed ? 'center' : 'flex-start',
                  gap: 10,
                  padding: collapsed ? '0' : '0 12px',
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
                {!collapsed && <span style={{ flex: 1 }}>{item.label}</span>}
                {!collapsed && item.id === 'notes' && (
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
              onClick={() => onNav('account')}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '9px 10px',
                borderRadius: 10,
                border: `1px solid ${activeNav === 'account' ? 'var(--border-focus)' : 'var(--border)'}`,
                background: activeNav === 'account' ? 'var(--surface-lift)' : 'var(--surface)',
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

    </>
  );
}

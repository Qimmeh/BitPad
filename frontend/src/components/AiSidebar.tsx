import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { Note } from '@/types';
import Icon from '@/components/Icon';
import AiSettingsPanel from '@/components/AiSettingsPanel';
import AiMessage from '@/components/AiMessage';
import { AI_SETTINGS_CHANGED_EVENT, DEFAULT_AI_SETTINGS, readAiSettings, readAiSettingsForUser } from '@/lib/ai-settings';
import { loadAiChatHistory, saveAiChatHistory, type AiChatMessage } from '@/lib/supabase';
import { useAuthUser } from '@/lib/useAuthUser';

type Message = AiChatMessage;

function readChatHistory(key: string): Message[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(saved)) return [];
    return saved.filter((item): item is Message =>
      item && typeof item === 'object' &&
      ((item as Message).role === 'user' || (item as Message).role === 'assistant') &&
      typeof (item as Message).content === 'string',
    );
  } catch {
    return [];
  }
}

export default function AiSidebar({ note, currentPage, getCanvasDataUrl, onClose, onOpenAccount }: {
  note: Note;
  currentPage: number;
  getCanvasDataUrl: () => string | null;
  onClose: () => void;
  onOpenAccount: () => void;
}) {
  const { user, loading, configured } = useAuthUser();
  const chatKey = `bitpads-ai-chat-v1:${user?.id ?? 'signed-out'}:${note.id}`;
  const [messages, setMessages] = useState<Message[]>(() => readChatHistory(chatKey));
  const [historyLoadedFor, setHistoryLoadedFor] = useState('');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState(readAiSettings);
  const chatHistoryLoading = Boolean(user) && historyLoadedFor !== chatKey;

  useEffect(() => {
    let cancelled = false;
    const localHistory = readChatHistory(chatKey);
    setMessages(localHistory);
    setHistoryLoadedFor('');
    if (!user) {
      setHistoryLoadedFor(chatKey);
      return () => { cancelled = true; };
    }

    void (async () => {
      try {
        const cloudHistory = await loadAiChatHistory(user.id, note.id);
        if (cancelled) return;
        const history = cloudHistory ?? localHistory;
        setMessages(history);
        setHistoryLoadedFor(chatKey);
        if (cloudHistory === null && localHistory.length) {
          await saveAiChatHistory(user.id, note.id, localHistory);
        }
      } catch (cause) {
        if (cancelled) return;
        console.warn('[bitpad] Could not sync AI chat history:', cause);
        setHistoryLoadedFor(chatKey);
      }
    })();

    return () => { cancelled = true; };
  }, [chatKey, note.id, user?.id]);

  useEffect(() => {
    try {
      localStorage.setItem(chatKey, JSON.stringify(messages));
    } catch (cause) {
      console.warn('[bitpad] Could not save AI chat history:', cause);
    }
  }, [chatKey, messages]);

  useEffect(() => {
    if (!user || historyLoadedFor !== chatKey) return;
    const timer = window.setTimeout(() => {
      void saveAiChatHistory(user.id, note.id, messages).catch((cause) => {
        console.warn('[bitpad] Could not sync AI chat history:', cause);
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [chatKey, historyLoadedFor, messages, note.id, user?.id]);

  useEffect(() => {
    if (!user) {
      setSettings(DEFAULT_AI_SETTINGS);
      return;
    }
    const ownerId = user.id;
    setSettings(readAiSettingsForUser(ownerId));
    const handleSettingsChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ settings: typeof settings; ownerId?: string }>).detail;
      if (detail?.ownerId === ownerId) setSettings(detail.settings);
    };
    window.addEventListener(AI_SETTINGS_CHANGED_EVENT, handleSettingsChanged);
    return () => window.removeEventListener(AI_SETTINGS_CHANGED_EVENT, handleSettingsChanged);
  }, [user?.id]);
  const actions = [
    { label: 'Summarize note', prompt: 'Summarize the key ideas in this note.' },
    { label: 'Explain current page', prompt: `Explain page ${currentPage + 1} in clear, simple terms.` },
    { label: 'Make a quiz', prompt: 'Create five quiz questions and answers based on this note.' },
    { label: 'Make a chart', prompt: 'If the note or current page contains comparable numeric data, make a useful bar chart. Return it as a ```chart fenced block containing JSON with title, labels (string array), and values (number array). If there is no numeric data, explain what data is missing.' },
    ...(user ? settings.quickActions.map((action) => ({ label: action, prompt: action })) : []),
  ];

  const ask = async (text: string) => {
    const question = text.trim();
    if (!question || busy) return;
    if (!user) {
      setError('Sign in to your account before using AI.');
      return;
    }
    if (!settings.apiKey.trim() || !settings.model.trim()) {
      setError('Add your OpenRouter API key and model in Settings → AI to start a chat.');
      return;
    }
    const nextMessages = [...messages, { role: 'user' as const, content: question }];
    setMessages(nextMessages);
    void saveAiChatHistory(user.id, note.id, nextMessages).catch((cause) => {
      console.warn('[bitpad] Could not sync AI chat history:', cause);
    });
    setPrompt('');
    setError('');
    setBusy(true);
    try {
      const image = getCanvasDataUrl();
      const userContent: Array<Record<string, unknown>> = [{ type: 'text', text: `The note is “${note.title || 'Untitled Note'}”. The user is viewing page ${currentPage + 1}. ${question}` }];
      if (image) userContent.push({ type: 'image_url', image_url: { url: image } });
      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${settings.apiKey.trim()}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://bitpads.app',
          'X-Title': 'BitPads',
        },
        body: JSON.stringify({
          model: settings.model.trim(),
          messages: [
            { role: 'system', content: 'You are BitPads AI, a helpful study assistant. Answer clearly and concisely in readable Markdown: headings, short paragraphs, numbered or bulleted lists. Keep calculations and matrix answers easy to read; write matrices as Markdown tables or plain text rows, and never output raw LaTeX commands such as \\beginmatrix, \\endmatrix, or alignment markers like &. Use simple notation such as [1, 2; 3, 4] for matrices. For charts based on note data, emit a ```chart fenced block containing valid JSON with title, labels (string array), and values (number array); never invent data. The attached image is the current canvas view; describe only what is visible and say when handwriting is unclear.' },
            ...nextMessages.slice(-12, -1),
            { role: 'user', content: userContent },
          ],
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error?.message || `OpenRouter returned ${response.status}`);
      const answer = data?.choices?.[0]?.message?.content;
      if (typeof answer !== 'string' || !answer.trim()) throw new Error('The model returned an empty response.');
      const completedMessages = [...nextMessages, { role: 'assistant' as const, content: answer.trim() }];
      setMessages(completedMessages);
      void saveAiChatHistory(user.id, note.id, completedMessages).catch((cause) => {
        console.warn('[bitpad] Could not sync AI chat history:', cause);
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'AI request failed.');
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void ask(prompt);
  };

  return (
    <aside className="no-drag" onMouseDown={(event) => event.stopPropagation()} style={{ width: 320, maxWidth: '42vw', minWidth: 260, flexShrink: 0, height: '100%', background: 'var(--bg-elevated)', borderLeft: '1px solid var(--border)', display: 'flex', flexDirection: 'column', zIndex: 56 }}>
      <header style={{ padding: '12px 14px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 9 }}>
        <img src="./bitpad-mascot.svg" alt="" aria-hidden="true" style={{ width: 32, height: 32, borderRadius: 9, border: '1px solid var(--border-focus)' }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 13 }}>BitPads AI</div>
          <div style={{ color: 'var(--text-muted)', fontSize: 10, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user ? settings.model : configured ? 'Sign in to use AI' : 'AI unavailable'}</div>
        </div>
        <button className="icon-btn" title="AI settings" aria-label="AI settings" style={{ width: 28, height: 28 }} onClick={() => setShowSettings(true)}><Icon name="gear" size={14} /></button>
        <button className="icon-btn" title="Close AI sidebar" aria-label="Close AI sidebar" style={{ width: 28, height: 28 }} onClick={onClose}><Icon name="close" size={14} /></button>
      </header>

      <div style={{ padding: 12, borderBottom: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 7 }}>
        <div style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.6 }}>Quick actions</div>
        {actions.map((action, index) => <button key={`${action.label}-${index}`} className="btn secondary" disabled={busy || loading || chatHistoryLoading || !user} title={!user ? 'Sign in to use AI' : undefined} onClick={() => void ask(action.prompt)} style={{ minHeight: 40, justifyContent: 'flex-start', padding: '8px 10px', fontSize: 12, textAlign: 'left', borderBottomWidth: 1, background: 'rgba(168, 85, 247, 0.10)', borderColor: 'rgba(168, 85, 247, 0.3)' }}>{action.label}</button>)}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {!configured && <div role="status" style={{ margin: 'auto 0', padding: 14, borderRadius: 10, background: 'var(--surface)', color: 'var(--text-muted)', fontSize: 12, lineHeight: 1.6 }}>AI requires an account, but account sign-in is not configured in this build.</div>}
        {configured && !user && !loading && <div style={{ margin: 'auto 0', padding: 14, borderRadius: 10, background: 'var(--surface)', border: '1px solid var(--border)', textAlign: 'center' }}><div style={{ fontWeight: 800, fontSize: 13 }}>Sign in to use AI</div><div style={{ margin: '7px 0 12px', color: 'var(--text-muted)', fontSize: 11, lineHeight: 1.5 }}>Your AI key and model are only available while you’re signed in.</div><button className="btn primary" onClick={onOpenAccount}>Go to account</button></div>}
        {chatHistoryLoading && <div role="status" style={{ margin: 'auto 0', color: 'var(--text-muted)', fontSize: 12, textAlign: 'center' }}>Loading chat history…</div>}
        {!messages.length && user && configured && <div style={{ margin: 'auto 0', padding: '16px 10px', color: 'var(--text-muted)', fontSize: 12, textAlign: 'center', lineHeight: 1.6 }}>Ask a question about your note or choose a quick action above.</div>}
        {messages.map((message, index) => <div key={index} className="ai-message" style={{ alignSelf: message.role === 'user' ? 'flex-end' : 'stretch', maxWidth: '96%', whiteSpace: 'pre-wrap', lineHeight: 1.65, fontSize: 14, padding: '12px 13px', borderRadius: 10, background: message.role === 'user' ? 'rgba(168,85,247,.14)' : 'var(--surface)', border: '1px solid rgba(148,163,184,.16)', userSelect: 'text', WebkitUserSelect: 'text' }}>{message.role === 'user' ? message.content : <AiMessage content={message.content} role={message.role} />}</div>)}
        {busy && <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>Thinking…</div>}
        {error && <div role="alert" style={{ color: 'var(--coral)', fontSize: 11, lineHeight: 1.5 }}>{error}</div>}
      </div>

      <form onSubmit={submit} style={{ flexShrink: 0, padding: 12, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 7, background: 'var(--bg-elevated)' }}>
        <textarea className="input" rows={3} value={prompt} onChange={(event) => setPrompt(event.target.value)} disabled={!user || loading || chatHistoryLoading || !configured} placeholder={!configured ? 'AI unavailable — check account settings' : !user ? 'Sign in to ask about this note' : chatHistoryLoading ? 'Loading chat history…' : 'Ask about this note…'} style={{ flexShrink: 0, minHeight: 84, resize: 'vertical', padding: '10px 12px', fontSize: 14, borderColor: 'rgba(148,163,184,.28)' }} />
        <button className="btn primary" type="submit" disabled={busy || !prompt.trim() || !user || loading || chatHistoryLoading || !configured} style={{ minHeight: 44, justifyContent: 'center' }}>{busy ? 'Thinking…' : 'Send'}</button>
      </form>

      {showSettings && <div onClick={() => { setShowSettings(false); setSettings(readAiSettings()); }} style={{ position: 'fixed', inset: 0, zIndex: 180, background: 'rgba(8,12,22,.72)', display: 'grid', placeItems: 'center', padding: 20 }}>
        <div className="popover-panel" onClick={(event) => event.stopPropagation()} style={{ width: 500, maxWidth: '92vw', maxHeight: '90vh', overflowY: 'auto', padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}><strong>AI Settings</strong><button className="icon-btn" aria-label="Close AI settings" style={{ width: 28, height: 28 }} onClick={() => { setShowSettings(false); setSettings(readAiSettings()); }}><Icon name="close" size={14} /></button></div>
          <AiSettingsPanel onSignIn={onOpenAccount} />
        </div>
      </div>}
    </aside>
  );
}

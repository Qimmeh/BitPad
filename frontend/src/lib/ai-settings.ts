import { supabase } from '@/lib/supabase';

export type AiSettings = {
  apiKey: string;
  model: string;
  quickActions: string[];
};

export const AI_SETTINGS_KEY = 'bitpads-ai-settings';
export const AI_SETTINGS_OWNER_KEY = 'bitpads-ai-settings-owner-v1';
export const AI_SETTINGS_CHANGED_EVENT = 'bitpads-ai-settings-changed';
export const AI_SETTINGS_SYNC_STATUS_EVENT = 'bitpads-ai-settings-sync-status';
export type AiSettingsSyncStatus = 'loading' | 'saving' | 'saved' | 'error';
let currentSyncStatus: { ownerId: string; status: AiSettingsSyncStatus } | null = null;

export const DEFAULT_AI_SETTINGS: AiSettings = {
  apiKey: '',
  model: 'nvidia/nemotron-3-nano-30b-a3b:free',
  quickActions: [],
};

export function readAiSettings(): AiSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(AI_SETTINGS_KEY) || 'null');
    return {
      ...DEFAULT_AI_SETTINGS,
      ...(saved && typeof saved === 'object' ? saved : {}),
      quickActions: Array.isArray(saved?.quickActions)
        ? saved.quickActions.filter((item: unknown): item is string => typeof item === 'string')
        : [],
    };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

export function readAiSettingsForUser(ownerId: string): AiSettings {
  const savedOwner = localStorage.getItem(AI_SETTINGS_OWNER_KEY);
  return savedOwner && savedOwner !== ownerId ? DEFAULT_AI_SETTINGS : readAiSettings();
}

export function hasCustomAiSettings(settings: AiSettings): boolean {
  return Boolean(settings.apiKey.trim()) || settings.model !== DEFAULT_AI_SETTINGS.model || settings.quickActions.length > 0;
}

export function writeAiSettings(settings: AiSettings, ownerId?: string, source: 'local' | 'cloud' = 'local') {
  localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(settings));
  if (ownerId) localStorage.setItem(AI_SETTINGS_OWNER_KEY, ownerId);
  window.dispatchEvent(new CustomEvent(AI_SETTINGS_CHANGED_EVENT, { detail: { settings, ownerId, source } }));
}

export function setAiSettingsSyncStatus(ownerId: string, status: AiSettingsSyncStatus) {
  currentSyncStatus = { ownerId, status };
  window.dispatchEvent(new CustomEvent(AI_SETTINGS_SYNC_STATUS_EVENT, { detail: { ownerId, status } }));
}

export function getAiSettingsSyncStatus(ownerId: string): AiSettingsSyncStatus | null {
  return currentSyncStatus?.ownerId === ownerId ? currentSyncStatus.status : null;
}

export async function syncAiSettingsFromCloud(ownerId: string) {
  if (!supabase) return;
  setAiSettingsSyncStatus(ownerId, 'loading');

  const { data, error } = await supabase
    .from('user_ai_settings')
    .select('api_key, model, quick_actions')
    .eq('owner_id', ownerId)
    .maybeSingle();
  if (error) {
    setAiSettingsSyncStatus(ownerId, 'error');
    throw error;
  }

  if (data) {
    const settings: AiSettings = {
      apiKey: data.api_key,
      model: data.model,
      quickActions: Array.isArray(data.quick_actions)
        ? data.quick_actions.filter((item: unknown): item is string => typeof item === 'string')
        : [],
    };
    writeAiSettings(settings, ownerId, 'cloud');
  } else {
    const savedOwner = localStorage.getItem(AI_SETTINGS_OWNER_KEY);
    const localSettings = savedOwner && savedOwner !== ownerId ? DEFAULT_AI_SETTINGS : readAiSettings();
    if (hasCustomAiSettings(localSettings)) {
      await saveAiSettingsToCloud(ownerId, localSettings);
      writeAiSettings(localSettings, ownerId, 'cloud');
    } else {
      writeAiSettings(DEFAULT_AI_SETTINGS, ownerId, 'cloud');
    }
  }

  setAiSettingsSyncStatus(ownerId, 'saved');
}

export async function saveAiSettingsToCloud(ownerId: string, settings: AiSettings) {
  if (!supabase) throw new Error('Account sync is not configured.');
  const { error } = await supabase.from('user_ai_settings').upsert({
    owner_id: ownerId,
    api_key: settings.apiKey,
    model: settings.model,
    quick_actions: settings.quickActions,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'owner_id' });
  if (error) throw error;
}

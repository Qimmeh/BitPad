export type AiSettings = {
  apiKey: string;
  model: string;
  quickActions: string[];
};

export const AI_SETTINGS_KEY = 'bitpads-ai-settings';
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

export function writeAiSettings(settings: AiSettings) {
  localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(settings));
}

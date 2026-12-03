import {
  DEFAULT_EXPLAIN_PROMPTS,
  DEFAULT_SYSTEM_PROMPTS,
  LanguageSetting,
  isBuiltInExplainPrompt,
} from './i18n';

export type ProviderType = 'agy' | 'gemini' | 'openai';
export type PopoverPinMode = 'remember' | 'pinned' | 'unpinned';

export interface QaAnchor {
  exact: string;
  prefix: string;
  suffix: string;
  offset?: number;
  line?: number;
}

export interface PopoverBounds {
  left: number;
  top: number;
  width?: number;
  height?: number;
}

export interface QaMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  error?: string;
  isComplete?: boolean;
  isAutoPrompt?: boolean;
}

export interface QaThread {
  id: string;
  filePath: string;
  selectedText: string;
  anchor: QaAnchor;
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
  agyConversationId?: string;
  lastDocHash?: string;
  providerUsed?: ProviderType;
  messages: QaMessage[];
}

export interface PluginSettings {
  language: LanguageSetting;
  provider: ProviderType;
  agyBinaryPath: string;
  agyModel: string;
  agyTimeoutSec: number;
  geminiApiKey: string;
  geminiModel: string;
  geminiBaseUrl: string;
  openaiBaseUrl: string;
  openaiApiKey: string;
  openaiModel: string;
  maxDocChars: number;
  systemPrompt: string;
  defaultExplainPrompt: string;
  autoPinAnswers: boolean;
  popoverPinMode: PopoverPinMode;
  lastPopoverPinned: boolean;
  hideAutoExplainPrompt: boolean;
  enableSelectionQuote: boolean;
  rememberPopoverPosition: boolean;
  savedPopoverBounds: PopoverBounds | null;
}

export interface PluginData {
  settings: PluginSettings;
  threads: Record<string, QaThread>;
}

export const DEFAULT_SETTINGS: PluginSettings = {
  language: 'auto',
  provider: 'agy',
  agyBinaryPath: 'agy',
  agyModel: '',
  agyTimeoutSec: 180,
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  geminiBaseUrl: 'https://generativelanguage.googleapis.com',
  openaiBaseUrl: 'https://api.openai.com/v1',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',
  maxDocChars: 60000,
  systemPrompt: DEFAULT_SYSTEM_PROMPTS.zh,
  defaultExplainPrompt: DEFAULT_EXPLAIN_PROMPTS.zh,
  autoPinAnswers: false,
  popoverPinMode: 'remember',
  lastPopoverPinned: true,
  hideAutoExplainPrompt: true,
  enableSelectionQuote: true,
  rememberPopoverPosition: true,
  savedPopoverBounds: null,
};

export function createDefaultPluginData(): PluginData {
  return {
    settings: { ...DEFAULT_SETTINGS },
    threads: {},
  };
}

export function countCompletedTurns(thread: QaThread | undefined): number {
  if (!thread) return 0;
  return thread.messages.filter(
    (m) =>
      m.role === 'assistant' &&
      !m.error &&
      m.isComplete !== false &&
      m.content.trim().length > 0
  ).length;
}

export function hasCompletedAnswer(thread: QaThread | undefined): boolean {
  return countCompletedTurns(thread) > 0;
}

export function isThreadPinned(thread: QaThread | undefined): boolean {
  return Boolean(thread) && thread?.pinned !== false;
}

export function shouldShowThreadBadge(thread: QaThread | undefined): boolean {
  return isThreadPinned(thread) && hasCompletedAnswer(thread);
}

export function resolveInitialPopoverPinned(
  settings: Pick<PluginSettings, 'popoverPinMode' | 'lastPopoverPinned'>
): boolean {
  if (settings.popoverPinMode === 'pinned') return true;
  if (settings.popoverPinMode === 'unpinned') return false;
  return settings.lastPopoverPinned !== false;
}

export function isHiddenAutoPromptMessage(
  msg: QaMessage,
  settings: PluginSettings
): boolean {
  if (settings.hideAutoExplainPrompt === false) return false;
  if (msg.role !== 'user') return false;
  if (msg.isAutoPrompt) return true;
  const trimmed = msg.content.trim();
  return (
    trimmed === settings.defaultExplainPrompt.trim() ||
    isBuiltInExplainPrompt(trimmed)
  );
}

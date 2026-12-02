export type ProviderType = 'agy' | 'gemini' | 'openai';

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
  agyConversationId?: string;
  lastDocHash?: string;
  providerUsed?: ProviderType;
  messages: QaMessage[];
}

export interface PluginSettings {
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
  rememberPopoverPosition: boolean;
  savedPopoverBounds: PopoverBounds | null;
}

export interface PluginData {
  settings: PluginSettings;
  threads: Record<string, QaThread>;
}

export const DEFAULT_SETTINGS: PluginSettings = {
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
  systemPrompt:
    '你是一个专注于阅读理解与深度学习的笔记答疑助手。请结合当前笔记的全文上下文和用户划中的重点段落，用清晰、准确、简洁的中文回答问题（支持 Markdown 和 LaTeX 公式）。注意：你处于纯只读答疑模式，绝对不要调用任何写入文件、修改笔记或执行终端命令的工具，直接输出回答即可。',
  defaultExplainPrompt:
    '请结合当前文档的全文上下文，清晰准确地解释我划中的这部分内容的含义、背景与关键要点。',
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

export function isHiddenAutoPromptMessage(
  msg: QaMessage,
  settings: PluginSettings
): boolean {
  if (msg.role !== 'user') return false;
  if (msg.isAutoPrompt) return true;
  const trimmed = msg.content.trim();
  return (
    trimmed === settings.defaultExplainPrompt.trim() ||
    trimmed === DEFAULT_SETTINGS.defaultExplainPrompt.trim()
  );
}

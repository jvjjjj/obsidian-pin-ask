import { PluginSettings, ProviderType, QaThread } from '../types';

export interface LlmStreamCallbacks {
  onDelta: (chunk: string) => void;
  onComplete: (fullText: string, meta?: { agyConversationId?: string }) => void;
  onError: (err: Error) => void;
}

export interface LlmRequest {
  thread: QaThread;
  documentTitle: string;
  documentContext: string;
  documentChangedSinceLastTurn: boolean;
  userPrompt: string;
  settings: PluginSettings;
  signal: AbortSignal;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
}

export interface LlmProvider {
  readonly type: ProviderType;
  streamReply(req: LlmRequest, cb: LlmStreamCallbacks): Promise<void>;
  testConnection(settings: PluginSettings): Promise<ConnectionTestResult>;
  disposeThread?(threadId: string): void;
  disposeAll?(): void;
}

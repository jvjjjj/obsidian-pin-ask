import { PluginSettings, ProviderType } from '../types';
import { AgyCliProvider } from './agyCliProvider';
import { GeminiApiProvider } from './geminiApiProvider';
import { OpenAiApiProvider } from './openaiApiProvider';
import { ConnectionTestResult, LlmProvider, LlmRequest, LlmStreamCallbacks } from './types';

export class ProviderManager {
  private readonly providers: Record<ProviderType, LlmProvider>;
  private readonly activeControllers = new Map<string, AbortController>();

  constructor() {
    this.providers = {
      agy: new AgyCliProvider(),
      gemini: new GeminiApiProvider(),
      openai: new OpenAiApiProvider(),
    };
  }

  getProvider(type: ProviderType): LlmProvider {
    return this.providers[type];
  }

  async streamReply(
    req: Omit<LlmRequest, 'signal'>,
    cb: LlmStreamCallbacks
  ): Promise<void> {
    const threadId = req.thread.id;
    this.abortThread(threadId);

    const controller = new AbortController();
    this.activeControllers.set(threadId, controller);

    const provider = this.getProvider(req.settings.provider);
    try {
      await provider.streamReply(
        {
          ...req,
          signal: controller.signal,
        },
        cb
      );
    } finally {
      if (this.activeControllers.get(threadId) === controller) {
        this.activeControllers.delete(threadId);
      }
    }
  }

  abortThread(threadId: string): void {
    const existing = this.activeControllers.get(threadId);
    if (existing) {
      existing.abort();
      this.activeControllers.delete(threadId);
    }
    this.providers.agy.disposeThread?.(threadId);
  }

  isStreaming(threadId: string): boolean {
    return this.activeControllers.has(threadId);
  }

  async testConnection(settings: PluginSettings): Promise<ConnectionTestResult> {
    return this.getProvider(settings.provider).testConnection(settings);
  }

  disposeThread(threadId: string): void {
    this.abortThread(threadId);
    for (const provider of Object.values(this.providers)) {
      provider.disposeThread?.(threadId);
    }
  }

  disposeAll(): void {
    for (const controller of this.activeControllers.values()) {
      controller.abort();
    }
    this.activeControllers.clear();
    for (const provider of Object.values(this.providers)) {
      provider.disposeAll?.();
    }
  }
}

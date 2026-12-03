import { buildDocumentContext } from '../context/contextBuilder';
import { getLocale, t } from '../i18n';
import { ThreadStore } from '../store/threadStore';
import { ProviderManager } from './providerManager';

export type StreamUpdateListener = (threadId: string) => void;

export class QaConversationController {
  private readonly listeners = new Set<StreamUpdateListener>();
  private readonly streamingThreads = new Set<string>();
  private readonly streamingMessageIds = new Map<string, string>();
  private readonly abortedThreads = new Set<string>();

  constructor(
    private readonly store: ThreadStore,
    private readonly providerManager: ProviderManager,
    private readonly getFileContent: (filePath: string) => Promise<string>
  ) {}

  onThreadStreamUpdate(listener: StreamUpdateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  isStreaming(threadId: string): boolean {
    return this.streamingThreads.has(threadId) || this.providerManager.isStreaming(threadId);
  }

  getStreamingMessageId(threadId: string): string | null {
    return this.streamingMessageIds.get(threadId) ?? null;
  }

  abort(threadId: string): void {
    this.abortedThreads.add(threadId);
    this.streamingThreads.delete(threadId);
    this.streamingMessageIds.delete(threadId);
    this.providerManager.abortThread(threadId);
    this.emitUpdate(threadId);
  }

  async submitQuestion(
    threadId: string,
    question: string,
    options?: { skipAppendUser?: boolean; isAutoPrompt?: boolean; replaceMessageId?: string }
  ): Promise<void> {
    const thread = this.store.getThread(threadId);
    if (!thread) return;
    if (this.isStreaming(threadId)) return;

    this.abortedThreads.delete(threadId);
    this.streamingThreads.add(threadId);

    const settings = this.store.getSettings();
    const rawContent = await this.getFileContent(thread.filePath);

    if (this.abortedThreads.has(threadId) || !this.store.getThread(threadId)) {
      this.streamingThreads.delete(threadId);
      this.abortedThreads.delete(threadId);
      this.emitUpdate(threadId);
      return;
    }

    const locale = getLocale(settings);
    const { documentContext, docHash } = buildDocumentContext({
      rawContent,
      selectedText: thread.selectedText,
      anchor: thread.anchor,
      maxDocChars: settings.maxDocChars,
      locale,
    });

    const documentChangedSinceLastTurn =
      Boolean(thread.lastDocHash) && thread.lastDocHash !== docHash;

    if (!options?.skipAppendUser) {
      this.store.appendMessage(
        thread.id,
        'user',
        question,
        undefined,
        true,
        Boolean(options?.isAutoPrompt)
      );
    }
    const lastMsg = thread.messages[thread.messages.length - 1];
    const fallbackRetryId =
      options?.skipAppendUser &&
      lastMsg &&
      lastMsg.role === 'assistant' &&
      (Boolean(lastMsg.error) || lastMsg.isComplete === false)
        ? lastMsg.id
        : undefined;
    const retryTargetId = options?.replaceMessageId ?? fallbackRetryId;

    const assistantMsg =
      (retryTargetId
        ? this.store.prepareRetryAssistantMessage(thread.id, retryTargetId)
        : null) ?? this.store.appendMessage(thread.id, 'assistant', '', undefined, false);
    if (!assistantMsg) {
      this.streamingThreads.delete(threadId);
      return;
    }
    this.streamingMessageIds.set(threadId, assistantMsg.id);

    this.store.updateThreadMeta(thread.id, {
      lastDocHash: docHash,
      providerUsed: settings.provider,
    });

    let accumulated = '';
    const docTitle = thread.filePath.split('/').pop()?.replace(/\.md$/i, '') ?? thread.filePath;

    // Notify listeners so UI switches into streaming state immediately
    this.emitUpdate(thread.id);

    try {
      await this.providerManager.streamReply(
        {
          thread,
          documentTitle: docTitle,
          documentContext,
          documentChangedSinceLastTurn,
          userPrompt: question,
          settings,
        },
        {
          onDelta: (chunk) => {
            if (this.abortedThreads.has(threadId) || !this.store.getThread(threadId)) return;
            accumulated += chunk;
            this.store.updateMessage(thread.id, assistantMsg.id, { content: accumulated }, false);
            this.emitUpdate(thread.id);
          },
          onComplete: (fullText, meta) => {
            this.streamingThreads.delete(threadId);
            this.streamingMessageIds.delete(threadId);
            if (this.abortedThreads.has(threadId) || !this.store.getThread(threadId)) {
              this.abortedThreads.delete(threadId);
              return;
            }
            const finalText = fullText || accumulated;
            this.store.updateMessage(
              thread.id,
              assistantMsg.id,
              { content: finalText, error: undefined, isComplete: true },
              true
            );
            if (meta?.agyConversationId) {
              this.store.updateThreadMeta(thread.id, {
                agyConversationId: meta.agyConversationId,
              });
            }
            this.emitUpdate(thread.id);
          },
          onError: (err) => {
            this.streamingThreads.delete(threadId);
            this.streamingMessageIds.delete(threadId);
            const wasAborted = this.abortedThreads.delete(threadId);
            if (!this.store.getThread(threadId)) return;
            this.store.updateMessage(
              thread.id,
              assistantMsg.id,
              {
                content: accumulated,
                error: wasAborted
                  ? t(locale, 'errStopped')
                  : err.message || t(locale, 'errGenerationFailed'),
                isComplete: false,
              },
              true
            );
            this.emitUpdate(thread.id);
          },
        }
      );
    } finally {
      this.streamingThreads.delete(threadId);
      this.streamingMessageIds.delete(threadId);
    }
  }

  private emitUpdate(threadId: string): void {
    for (const listener of this.listeners) {
      try {
        listener(threadId);
      } catch (err) {
        console.error('[obsidian-pin-ask] Stream listener error:', err);
      }
    }
  }
}

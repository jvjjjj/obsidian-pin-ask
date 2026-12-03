import {
  Component,
  ItemView,
  MarkdownRenderer,
  Notice,
  WorkspaceLeaf,
  setIcon,
} from 'obsidian';
import { jumpToAnchor } from '../editor/anchorMutations';
import { Locale, getLocale, t } from '../i18n';
import { QaConversationController } from '../llm/conversationController';
import { ThreadStore } from '../store/threadStore';
import {
  ProviderType,
  QaMessage,
  QaThread,
  hasCompletedAnswer,
  isHiddenAutoPromptMessage,
  isThreadPinned,
} from '../types';
import { attachSelectionQuoteButton, formatPromptWithQuote } from './selectionQuoteButton';

export const VIEW_TYPE_QA_SIDEBAR = 'agy-qa-sidebar-view';

function getProviderLabel(locale: Locale, provider: ProviderType): string {
  switch (provider) {
    case 'agy':
      return t(locale, 'providerAgy');
    case 'gemini':
      return t(locale, 'providerGemini');
    case 'openai':
      return t(locale, 'providerOpenai');
  }
}

export interface SidebarViewCallbacks {
  onDeleteThread: (threadId: string) => Promise<void>;
}

export class QaSidebarView extends ItemView {
  private activeThreadId: string | null = null;
  private renderComponent: Component | null = null;
  private streamRenderComponent: Component | null = null;
  private activeStreamingMsgId: string | null = null;
  private activeStreamingMdEl: HTMLElement | null = null;
  private renderedMsgCount = 0;
  private messagesContainerEl: HTMLElement | null = null;
  private textareaEl: HTMLTextAreaElement | null = null;
  private sendBtnEl: HTMLButtonElement | null = null;
  private pendingQuote: string | null = null;
  private pendingQuoteEl: HTMLElement | null = null;
  private pendingQuoteTextEl: HTMLElement | null = null;
  private quoteBtnCleanup: (() => void) | null = null;
  private streamThrottleTimer: number | null = null;
  private unsubscribeStore: (() => void) | null = null;
  private unsubscribeStream: (() => void) | null = null;
  private deleteConfirmPending = false;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly store: ThreadStore,
    private readonly conversationController: QaConversationController,
    private readonly callbacks: SidebarViewCallbacks
  ) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_QA_SIDEBAR;
  }

  private locale(): Locale {
    return getLocale(this.store.getSettings());
  }

  getDisplayText(): string {
    return t(this.locale(), 'sidebarTitle');
  }

  getIcon(): string {
    return 'message-square-quote';
  }

  async onOpen(): Promise<void> {
    this.unsubscribeStore = this.store.onChange(() => {
      if (!this.activeThreadId || !this.conversationController.isStreaming(this.activeThreadId)) {
        this.renderView();
      }
    });
    this.unsubscribeStream = this.conversationController.onThreadStreamUpdate((updatedId) => {
      if (updatedId !== this.activeThreadId) return;
      const thread = this.store.getThread(updatedId);
      if (!thread) return;

      const streaming = this.conversationController.isStreaming(updatedId);
      this.updateComposerState(streaming);

      if (streaming) {
        this.scheduleStreamRerender(thread);
      } else {
        if (this.streamThrottleTimer !== null) {
          window.clearTimeout(this.streamThrottleTimer);
          this.streamThrottleTimer = null;
        }
        if (this.messagesContainerEl && this.renderComponent) {
          this.renderMessagesList(this.messagesContainerEl, thread, this.renderComponent, false);
        }
      }
    });
    this.renderView();
  }

  async onClose(): Promise<void> {
    this.discardUnpinnedThread(this.activeThreadId);
    if (this.unsubscribeStore) {
      this.unsubscribeStore();
      this.unsubscribeStore = null;
    }
    if (this.unsubscribeStream) {
      this.unsubscribeStream();
      this.unsubscribeStream = null;
    }
    if (this.streamThrottleTimer !== null) {
      window.clearTimeout(this.streamThrottleTimer);
      this.streamThrottleTimer = null;
    }
    this.disposeRenderComponent();
  }

  private discardUnpinnedThread(threadId: string | null): void {
    if (!threadId) return;
    const thread = this.store.getThread(threadId);
    if (!thread || isThreadPinned(thread)) return;
    if (this.conversationController.isStreaming(threadId)) {
      this.conversationController.abort(threadId);
    }
    void this.callbacks.onDeleteThread(threadId);
  }

  openThread(
    threadId: string,
    options?: { focusInput?: boolean; autoAskPrompt?: string; quotedText?: string }
  ): void {
    const prevThreadId = this.activeThreadId;
    if (prevThreadId && prevThreadId !== threadId) {
      this.discardUnpinnedThread(prevThreadId);
    }
    this.activeThreadId = threadId;
    this.deleteConfirmPending = false;
    if (options?.quotedText !== undefined) {
      this.pendingQuote = options.quotedText.trim() || null;
    } else if (threadId !== prevThreadId) {
      this.pendingQuote = null;
    }
    this.renderView();

    if (options?.autoAskPrompt) {
      void this.conversationController.submitQuestion(threadId, options.autoAskPrompt);
      return;
    }

    if (options?.focusInput) {
      window.requestAnimationFrame(() => {
        this.textareaEl?.focus();
      });
    }
  }

  focusInput(): void {
    this.textareaEl?.focus();
  }

  private disposeRenderComponent(): void {
    if (this.quoteBtnCleanup) {
      this.quoteBtnCleanup();
      this.quoteBtnCleanup = null;
    }
    if (this.streamRenderComponent) {
      this.streamRenderComponent.unload();
      this.streamRenderComponent = null;
    }
    if (this.renderComponent) {
      this.renderComponent.unload();
      this.renderComponent = null;
    }
    this.activeStreamingMsgId = null;
    this.activeStreamingMdEl = null;
    this.pendingQuoteEl = null;
    this.pendingQuoteTextEl = null;
    this.renderedMsgCount = 0;
  }

  private renderView(): void {
    const root = this.contentEl;
    root.empty();
    root.addClass('agy-qa-sidebar');
    this.disposeRenderComponent();

    const comp = new Component();
    comp.load();
    this.renderComponent = comp;

    let thread = this.activeThreadId ? this.store.getThread(this.activeThreadId) : undefined;
    if (!thread) {
      const all = this.store.listAllThreads().filter((t) => isThreadPinned(t));
      thread = all[0];
      this.activeThreadId = thread?.id ?? null;
    }

    const settings = this.store.getSettings();
    const locale = getLocale(settings);

    const header = root.createDiv({ cls: 'agy-qa-sidebar-header' });
    const titleRow = header.createDiv({ cls: 'agy-qa-sidebar-title-row' });

    const docLabel = titleRow.createDiv({ cls: 'agy-qa-sidebar-doc' });
    docLabel.textContent = thread
      ? thread.filePath.split('/').pop() ?? thread.filePath
      : t(locale, 'sidebarTitle');
    docLabel.title = thread?.filePath ?? '';

    titleRow.createSpan({
      cls: 'agy-qa-provider-pill',
      text: getProviderLabel(locale, settings.provider),
    });

    if (thread) {
      const fileThreads = this.store
        .listThreadsByFile(thread.filePath)
        .filter((t) => isThreadPinned(t) || t.id === thread.id);
      const controlsRow = header.createDiv({ cls: 'agy-qa-sidebar-controls' });

      const selectEl = controlsRow.createEl('select', { cls: 'agy-qa-thread-select' });
      for (const item of fileThreads) {
        const option = selectEl.createEl('option', { value: item.id });
        const snippet = item.selectedText.replace(/\s+/g, ' ').trim();
        const shortSnippet = snippet.length > 26 ? snippet.slice(0, 26) + '…' : snippet;
        option.textContent = shortSnippet || item.id;
        if (item.id === thread.id) {
          option.selected = true;
        }
      }
      selectEl.addEventListener('change', () => {
        this.openThread(selectEl.value, { focusInput: true });
      });

      if (!isThreadPinned(thread)) {
        const annotateBtn = controlsRow.createEl('button', {
          cls: 'agy-qa-btn-annotate agy-qa-btn-sm',
          text: t(locale, 'btnAnnotate'),
          attr: { type: 'button' },
        });
        annotateBtn.addEventListener('click', () => {
          if (!thread) return;
          const completed = hasCompletedAnswer(thread);
          this.store.pinThread(thread.id);
          new Notice(t(this.locale(), completed ? 'noticeAnnotated' : 'noticeAnnotatedPending'));
          this.renderView();
        });
      } else {
        const delBtn = controlsRow.createEl('button', {
          cls: 'agy-qa-btn-danger agy-qa-btn-sm',
          text: this.deleteConfirmPending
            ? t(locale, 'btnConfirmDelete')
            : t(locale, 'btnDeletePin'),
          attr: { type: 'button' },
        });
        if (this.deleteConfirmPending) {
          delBtn.addClass('is-confirming');
        }
        delBtn.addEventListener('click', () => {
          if (!this.deleteConfirmPending) {
            this.deleteConfirmPending = true;
            this.renderView();
            return;
          }
          if (thread) {
            void this.callbacks.onDeleteThread(thread.id).then(() => {
              this.activeThreadId = null;
              this.deleteConfirmPending = false;
              this.renderView();
            });
          }
        });
      }
    }

    if (!thread) {
      const emptyState = root.createDiv({ cls: 'agy-qa-sidebar-empty' });
      emptyState.createEl('p', {
        text: t(locale, 'sidebarEmptyGuide'),
      });
      return;
    }

    const quoteCard = root.createDiv({
      cls: 'agy-qa-quote-card',
      attr: { 'aria-label': t(locale, 'sidebarQuoteJumpTitle') },
    });
    const quoteIcon = quoteCard.createSpan({ cls: 'agy-qa-quote-icon' });
    setIcon(quoteIcon, 'quote');
    const quoteText = quoteCard.createDiv({ cls: 'agy-qa-quote-text' });
    quoteText.textContent = thread.selectedText;
    quoteCard.addEventListener('click', () => {
      if (window.getSelection()?.toString().trim()) return;
      if (thread) {
        void jumpToAnchor(this.app, thread);
      }
    });

    const messagesEl = root.createDiv({ cls: 'agy-qa-messages' });
    this.messagesContainerEl = messagesEl;
    this.renderMessagesList(messagesEl, thread, comp, true);
    this.quoteBtnCleanup = attachSelectionQuoteButton(messagesEl, {
      getLabel: () => t(this.locale(), 'btnQuote'),
      isEnabled: () => this.store.getSettings().enableSelectionQuote,
      onQuote: (quotedText) => {
        this.setPendingQuote(quotedText);
        this.textareaEl?.focus();
      },
    });

    const composer = root.createDiv({ cls: 'agy-qa-composer' });
    const pendingQuoteEl = composer.createDiv({ cls: 'agy-qa-pending-quote agy-qa-hidden' });
    const pendingQuoteIcon = pendingQuoteEl.createSpan({ cls: 'agy-qa-pending-quote-icon' });
    setIcon(pendingQuoteIcon, 'quote');
    const pendingQuoteTextEl = pendingQuoteEl.createDiv({ cls: 'agy-qa-pending-quote-text' });
    const clearQuoteBtn = pendingQuoteEl.createEl('button', {
      cls: 'agy-qa-pending-quote-clear',
      text: '×',
      attr: { type: 'button', 'aria-label': t(locale, 'btnClearQuoteAria') },
    });
    clearQuoteBtn.addEventListener('click', () => {
      this.setPendingQuote(null);
      this.textareaEl?.focus();
    });
    this.pendingQuoteEl = pendingQuoteEl;
    this.pendingQuoteTextEl = pendingQuoteTextEl;
    this.syncPendingQuoteDom();

    const textarea = composer.createEl('textarea', {
      cls: 'agy-qa-input',
      attr: {
        rows: '2',
        placeholder: t(locale, 'sidebarInputPlaceholder'),
      },
    });
    this.textareaEl = textarea;

    textarea.addEventListener('input', () => {
      textarea.setCssStyles({ height: 'auto' });
      textarea.setCssStyles({ height: `${Math.min(textarea.scrollHeight, 160)}px` });
    });

    textarea.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        const val = textarea.value.trim();
        if (
          val &&
          this.activeThreadId &&
          !this.conversationController.isStreaming(this.activeThreadId)
        ) {
          textarea.value = '';
          textarea.setCssStyles({ height: 'auto' });
          void this.submitFromComposer(this.activeThreadId, val);
        }
      }
    });

    const composerActions = composer.createDiv({ cls: 'agy-qa-composer-actions' });
    const isStreaming = this.conversationController.isStreaming(thread.id);
    const sendBtn = composerActions.createEl('button', {
      cls: isStreaming ? 'agy-qa-btn-stop' : 'mod-cta',
      text: isStreaming ? t(locale, 'btnStop') : t(locale, 'btnSend'),
      attr: { type: 'button' },
    });
    this.sendBtnEl = sendBtn;

    sendBtn.addEventListener('click', () => {
      if (!this.activeThreadId) return;
      if (this.conversationController.isStreaming(this.activeThreadId)) {
        const current = this.store.getThread(this.activeThreadId);
        this.conversationController.abort(this.activeThreadId);
        if (!hasCompletedAnswer(current)) {
          const idToDelete = this.activeThreadId;
          this.activeThreadId = null;
          void this.callbacks.onDeleteThread(idToDelete).then(() => {
            this.renderView();
          });
          new Notice(t(this.locale(), 'noticeStoppedRemoved'));
          return;
        }
        this.updateComposerState(false);
        return;
      }
      const val = textarea.value.trim();
      if (!val) return;
      textarea.value = '';
      textarea.setCssStyles({ height: 'auto' });
      void this.submitFromComposer(this.activeThreadId, val);
    });
  }

  private setPendingQuote(quote: string | null): void {
    this.pendingQuote = quote?.trim() || null;
    this.syncPendingQuoteDom();
  }

  private syncPendingQuoteDom(): void {
    if (!this.pendingQuoteEl || !this.pendingQuoteTextEl) return;
    if (!this.pendingQuote) {
      this.pendingQuoteEl.addClass('agy-qa-hidden');
      this.pendingQuoteTextEl.textContent = '';
      this.pendingQuoteTextEl.title = '';
      return;
    }
    this.pendingQuoteEl.removeClass('agy-qa-hidden');
    const preview = this.pendingQuote.replace(/\s+/g, ' ').trim();
    this.pendingQuoteTextEl.textContent = preview;
    this.pendingQuoteTextEl.title = this.pendingQuote;
  }

  private async submitFromComposer(threadId: string, prompt: string): Promise<void> {
    const finalPrompt = formatPromptWithQuote(prompt, this.pendingQuote);
    this.setPendingQuote(null);
    const p = this.conversationController.submitQuestion(threadId, finalPrompt);
    window.requestAnimationFrame(() => {
      if (this.messagesContainerEl) {
        this.messagesContainerEl.scrollTop = this.messagesContainerEl.scrollHeight;
      }
    });
    await p;
  }

  private renderMessagesList(
    container: HTMLElement,
    thread: QaThread,
    comp: Component,
    scrollToBottomOnOpen: boolean
  ): void {
    const isStreaming = this.conversationController.isStreaming(thread.id);
    const settings = this.store.getSettings();
    const locale = getLocale(settings);
    const streamingMsgId = this.conversationController.getStreamingMessageId(thread.id);
    const activeStreamMsg = streamingMsgId
      ? thread.messages.find((m) => m.id === streamingMsgId)
      : thread.messages[thread.messages.length - 1];

    // Fast in-place streaming update: preserve user scroll position cleanly
    if (
      isStreaming &&
      activeStreamMsg &&
      activeStreamMsg.role === 'assistant' &&
      !activeStreamMsg.error &&
      this.activeStreamingMsgId === activeStreamMsg.id &&
      this.activeStreamingMdEl &&
      this.activeStreamingMdEl.isConnected &&
      thread.messages.length === this.renderedMsgCount
    ) {
      if (this.streamRenderComponent) {
        this.streamRenderComponent.unload();
      }
      const streamComp = new Component();
      streamComp.load();
      this.streamRenderComponent = streamComp;

      const mdEl = this.activeStreamingMdEl;
      const savedScrollTop = container.scrollTop;
      mdEl.empty();
      if (!activeStreamMsg.content.trim()) {
        mdEl.createDiv({ cls: 'agy-qa-thinking', text: t(locale, 'popoverThinking') });
      } else {
        void MarkdownRenderer.render(
          this.app,
          activeStreamMsg.content,
          mdEl,
          thread.filePath,
          streamComp
        );
      }
      container.scrollTop = savedScrollTop;
      return;
    }

    const prevScrollTop = container.scrollTop;
    if (this.streamRenderComponent) {
      this.streamRenderComponent.unload();
      this.streamRenderComponent = null;
    }
    this.activeStreamingMsgId = null;
    this.activeStreamingMdEl = null;
    this.renderedMsgCount = thread.messages.length;

    container.empty();
    if (thread.messages.length === 0) {
      container.createDiv({
        cls: 'agy-qa-messages-hint',
        text: t(locale, 'sidebarMessagesEmptyHint'),
      });
      return;
    }

    for (let i = 0; i < thread.messages.length; i++) {
      const msg = thread.messages[i];
      if (isHiddenAutoPromptMessage(msg, settings)) {
        continue;
      }
      const mdEl = this.renderSingleMessage(container, thread, msg, i, comp);
      const isTargetStreamMsg = streamingMsgId
        ? msg.id === streamingMsgId
        : i === thread.messages.length - 1;
      if (
        isStreaming &&
        isTargetStreamMsg &&
        msg.role === 'assistant' &&
        !msg.error &&
        mdEl
      ) {
        this.activeStreamingMsgId = msg.id;
        this.activeStreamingMdEl = mdEl;
      }
    }

    if (scrollToBottomOnOpen) {
      window.requestAnimationFrame(() => {
        container.scrollTop = container.scrollHeight;
      });
    } else {
      container.scrollTop = prevScrollTop;
    }
  }

  private renderSingleMessage(
    container: HTMLElement,
    thread: QaThread,
    msg: QaMessage,
    index: number,
    comp: Component
  ): HTMLElement | null {
    const locale = this.locale();
    const bubble = container.createDiv({
      cls: `agy-qa-msg agy-qa-msg-${msg.role}`,
      attr: { 'data-msg-id': msg.id },
    });

    const meta = bubble.createDiv({ cls: 'agy-qa-msg-meta' });
    meta.createSpan({
      cls: 'agy-qa-msg-role',
      text: msg.role === 'user' ? t(locale, 'sidebarRoleUser') : t(locale, 'sidebarRoleAssistant'),
    });

    const actions = meta.createDiv({ cls: 'agy-qa-msg-actions' });
    if (msg.role === 'assistant' && msg.content.trim().length > 0) {
      const copyBtn = actions.createEl('button', {
        cls: 'agy-qa-icon-btn',
        attr: { type: 'button', 'aria-label': t(locale, 'btnCopyAnswer') },
      });
      setIcon(copyBtn, 'copy');
      copyBtn.addEventListener('click', () => {
        void navigator.clipboard.writeText(msg.content);
        new Notice(t(locale, 'noticeCopiedAnswer'));
      });
    }

    const body = bubble.createDiv({ cls: 'agy-qa-msg-body markdown-rendered' });
    if (msg.error) {
      const errBox = body.createDiv({ cls: 'agy-qa-msg-error' });
      errBox.createDiv({ text: `⚠️ ${msg.error}` });
      const prevUserMsg = [...thread.messages.slice(0, index)]
        .reverse()
        .find((m) => m.role === 'user');
      if (prevUserMsg) {
        const retryBtn = errBox.createEl('button', {
          cls: 'agy-qa-btn-retry',
          text: t(locale, 'btnRetry'),
          attr: { type: 'button' },
        });
        retryBtn.addEventListener('click', () => {
          if (this.conversationController.isStreaming(thread.id)) return;
          void this.conversationController.submitQuestion(thread.id, prevUserMsg.content, {
            skipAppendUser: true,
            replaceMessageId: msg.id,
          });
        });
      }
      return null;
    }
    if (!msg.content.trim()) {
      body.createDiv({ cls: 'agy-qa-thinking', text: t(locale, 'popoverThinking') });
    } else {
      void MarkdownRenderer.render(this.app, msg.content, body, thread.filePath, comp);
    }
    return body;
  }

  private updateComposerState(isStreaming: boolean): void {
    if (!this.sendBtnEl) return;
    const locale = this.locale();
    if (isStreaming) {
      this.sendBtnEl.textContent = t(locale, 'btnStop');
      this.sendBtnEl.className = 'agy-qa-btn-stop';
    } else {
      this.sendBtnEl.textContent = t(locale, 'btnSend');
      this.sendBtnEl.className = 'mod-cta';
    }
  }

  private scheduleStreamRerender(thread: QaThread): void {
    if (this.streamThrottleTimer !== null) return;
    this.streamThrottleTimer = window.setTimeout(() => {
      this.streamThrottleTimer = null;
      if (this.messagesContainerEl && this.renderComponent) {
        this.renderMessagesList(this.messagesContainerEl, thread, this.renderComponent, false);
      }
    }, 80);
  }
}

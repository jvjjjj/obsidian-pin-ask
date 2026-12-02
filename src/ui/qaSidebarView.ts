import {
  Component,
  ItemView,
  MarkdownRenderer,
  Notice,
  WorkspaceLeaf,
  setIcon,
} from 'obsidian';
import { jumpToAnchor } from '../editor/anchorMutations';
import { QaConversationController } from '../llm/conversationController';
import { ThreadStore } from '../store/threadStore';
import {
  ProviderType,
  QaMessage,
  QaThread,
  hasCompletedAnswer,
  isHiddenAutoPromptMessage,
} from '../types';

export const VIEW_TYPE_QA_SIDEBAR = 'agy-qa-sidebar-view';

const PROVIDER_LABELS: Record<ProviderType, string> = {
  agy: 'agy CLI',
  gemini: 'Gemini API',
  openai: 'OpenAI 兼容',
};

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

  getDisplayText(): string {
    return 'Pin Ask 划词答疑';
  }

  getIcon(): string {
    return 'message-square-quote';
  }

  async onOpen(): Promise<void> {
    this.unsubscribeStore = this.store.onChange(() => {
      if (this.activeThreadId && !this.conversationController.isStreaming(this.activeThreadId)) {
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

  openThread(threadId: string, options?: { focusInput?: boolean; autoAskPrompt?: string }): void {
    this.activeThreadId = threadId;
    this.deleteConfirmPending = false;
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
      const all = this.store.listAllThreads();
      thread = all[0];
      this.activeThreadId = thread?.id ?? null;
    }

    const header = root.createDiv({ cls: 'agy-qa-sidebar-header' });
    const titleRow = header.createDiv({ cls: 'agy-qa-sidebar-title-row' });

    const docLabel = titleRow.createDiv({ cls: 'agy-qa-sidebar-doc' });
    docLabel.textContent = thread
      ? thread.filePath.split('/').pop() ?? thread.filePath
      : 'Pin Ask 划词答疑';
    docLabel.title = thread?.filePath ?? '';

    const settings = this.store.getSettings();
    titleRow.createSpan({
      cls: 'agy-qa-provider-pill',
      text: PROVIDER_LABELS[settings.provider],
    });

    if (thread) {
      const fileThreads = this.store.listThreadsByFile(thread.filePath);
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

      const delBtn = controlsRow.createEl('button', {
        cls: 'agy-qa-btn-danger agy-qa-btn-sm',
        text: this.deleteConfirmPending ? '确认删除？' : '删除标记',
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

    if (!thread) {
      const emptyState = root.createDiv({ cls: 'agy-qa-sidebar-empty' });
      emptyState.createEl('p', {
        text: '在笔记中选中任意文字，右键选择「AI 立即解释」或「AI 进一步提问」即可开始。',
      });
      return;
    }

    const quoteCard = root.createDiv({
      cls: 'agy-qa-quote-card',
      attr: { title: '点击跳转到原文标记位置' },
    });
    const quoteIcon = quoteCard.createSpan({ cls: 'agy-qa-quote-icon' });
    setIcon(quoteIcon, 'quote');
    const quoteText = quoteCard.createDiv({ cls: 'agy-qa-quote-text' });
    quoteText.textContent = thread.selectedText;
    quoteCard.addEventListener('click', () => {
      if (thread) {
        void jumpToAnchor(this.app, thread);
      }
    });

    const messagesEl = root.createDiv({ cls: 'agy-qa-messages' });
    this.messagesContainerEl = messagesEl;
    this.renderMessagesList(messagesEl, thread, comp, true);

    const composer = root.createDiv({ cls: 'agy-qa-composer' });
    const textarea = composer.createEl('textarea', {
      cls: 'agy-qa-input',
      attr: {
        rows: '2',
        placeholder: '结合全文继续提问…（Enter 发送，Shift+Enter 换行）',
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
      text: isStreaming ? '停止生成' : '发送',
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
          new Notice('已停止生成并取消标记');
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

  private async submitFromComposer(threadId: string, prompt: string): Promise<void> {
    const p = this.conversationController.submitQuestion(threadId, prompt);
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
    const lastMsg = thread.messages[thread.messages.length - 1];

    // Fast in-place streaming update: preserve user scroll position cleanly
    if (
      isStreaming &&
      lastMsg &&
      lastMsg.role === 'assistant' &&
      !lastMsg.error &&
      this.activeStreamingMsgId === lastMsg.id &&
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
      if (!lastMsg.content.trim()) {
        mdEl.createDiv({ cls: 'agy-qa-thinking', text: '正在结合全文思考…' });
      } else {
        void MarkdownRenderer.render(this.app, lastMsg.content, mdEl, thread.filePath, streamComp);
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
        text: '已读取当前文档全文，请输入你想问的问题。',
      });
      return;
    }

    for (let i = 0; i < thread.messages.length; i++) {
      const msg = thread.messages[i];
      if (isHiddenAutoPromptMessage(msg, settings)) {
        continue;
      }
      const mdEl = this.renderSingleMessage(container, thread, msg, i, comp);
      if (
        isStreaming &&
        i === thread.messages.length - 1 &&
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
    const bubble = container.createDiv({
      cls: `agy-qa-msg agy-qa-msg-${msg.role}`,
      attr: { 'data-msg-id': msg.id },
    });

    const meta = bubble.createDiv({ cls: 'agy-qa-msg-meta' });
    meta.createSpan({
      cls: 'agy-qa-msg-role',
      text: msg.role === 'user' ? '你' : 'AI 解答',
    });

    const actions = meta.createDiv({ cls: 'agy-qa-msg-actions' });
    if (msg.role === 'assistant' && msg.content.trim().length > 0) {
      const copyBtn = actions.createEl('button', {
        cls: 'agy-qa-icon-btn',
        attr: { type: 'button', title: '复制回答' },
      });
      setIcon(copyBtn, 'copy');
      copyBtn.addEventListener('click', () => {
        void navigator.clipboard.writeText(msg.content);
        new Notice('已复制回答内容');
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
          text: '重试',
          attr: { type: 'button' },
        });
        retryBtn.addEventListener('click', () => {
          void this.conversationController.submitQuestion(thread.id, prevUserMsg.content, {
            skipAppendUser: true,
          });
        });
      }
      return null;
    }
    if (!msg.content.trim()) {
      body.createDiv({ cls: 'agy-qa-thinking', text: '正在结合全文思考…' });
    } else {
      void MarkdownRenderer.render(this.app, msg.content, body, thread.filePath, comp);
    }
    return body;
  }

  private updateComposerState(isStreaming: boolean): void {
    if (!this.sendBtnEl) return;
    if (isStreaming) {
      this.sendBtnEl.textContent = '停止生成';
      this.sendBtnEl.className = 'agy-qa-btn-stop';
    } else {
      this.sendBtnEl.textContent = '发送';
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

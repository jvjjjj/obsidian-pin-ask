import { App, Component, MarkdownRenderer, Notice, setIcon } from 'obsidian';
import { Locale, getLocale, t } from '../i18n';
import { QaConversationController } from '../llm/conversationController';
import { ThreadStore } from '../store/threadStore';
import {
  PopoverBounds,
  QaThread,
  countCompletedTurns,
  hasCompletedAnswer,
  isHiddenAutoPromptMessage,
  isThreadPinned,
  resolveInitialPopoverPinned,
} from '../types';
import { attachSelectionQuoteButton } from './selectionQuoteButton';

export interface PopoverCallbacks {
  onContinueInSidebar: (threadId: string, options?: { quotedText?: string }) => void;
  onDeleteThread: (threadId: string) => Promise<void>;
}

export class QaPopoverManager {
  private activeEl: HTMLElement | null = null;
  private activeThreadId: string | null = null;
  private bodyEl: HTMLElement | null = null;
  private countBadgeEl: HTMLElement | null = null;
  private pinBtnEl: HTMLButtonElement | null = null;
  private stopBtnEl: HTMLButtonElement | null = null;
  private annotateBtnEl: HTMLButtonElement | null = null;
  private deleteBtnEl: HTMLButtonElement | null = null;
  private renderComponent: Component | null = null;
  private streamRenderComponent: Component | null = null;
  private activeStreamingMsgId: string | null = null;
  private activeStreamingMdEl: HTMLElement | null = null;
  private renderedMsgCount = 0;
  private outsideClickHandler: ((e: MouseEvent) => void) | null = null;
  private keydownHandler: ((e: KeyboardEvent) => void) | null = null;
  private dragCleanup: (() => void) | null = null;
  private resizeCleanup: (() => void) | null = null;
  private quoteBtnCleanup: (() => void) | null = null;
  private unsubscribeStream: (() => void) | null = null;
  private streamThrottleTimer: number | null = null;
  private deleteConfirmPending = false;
  private isPinned = true;

  constructor(
    private readonly app: App,
    private readonly store: ThreadStore,
    private readonly conversationController: QaConversationController,
    private readonly callbacks: PopoverCallbacks
  ) {}

  open(threadId: string, anchor: HTMLElement | DOMRect): void {
    this.closeInternal();

    const thread = this.store.getThread(threadId);
    const popover = document.body.createDiv({
      cls: 'agy-qa-popover',
      attr: { role: 'dialog' },
    });

    this.activeThreadId = threadId;
    this.activeEl = popover;
    this.deleteConfirmPending = false;
    this.isPinned = resolveInitialPopoverPinned(this.store.getSettings());

    const comp = new Component();
    comp.load();
    this.renderComponent = comp;

    this.renderShell(popover, thread);
    this.renderBodyAndSyncFooter();

    const anchorRect = anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : anchor;
    const settings = this.store.getSettings();
    if (settings.rememberPopoverPosition && settings.savedPopoverBounds) {
      this.applySavedBounds(popover, settings.savedPopoverBounds);
    } else {
      this.positionPopover(popover, anchorRect);
    }

    this.unsubscribeStream = this.conversationController.onThreadStreamUpdate((updatedId) => {
      if (updatedId !== this.activeThreadId || this.activeEl !== popover) return;
      if (this.conversationController.isStreaming(updatedId)) {
        this.scheduleStreamBodyRerender();
      } else {
        if (this.streamThrottleTimer !== null) {
          window.clearTimeout(this.streamThrottleTimer);
          this.streamThrottleTimer = null;
        }
        this.renderBodyAndSyncFooter();
      }
    });

    window.setTimeout(() => {
      if (this.activeEl !== popover) return;
      this.outsideClickHandler = (e: MouseEvent) => {
        if (this.isPinned) return;
        if (!(e.target instanceof Node)) return;
        if (e.target.instanceOf(Element) && e.target.closest('.agy-qa-selection-quote-btn')) {
          return;
        }
        const clickedInsideAnchor = anchor instanceof HTMLElement && anchor.contains(e.target);
        if (!popover.contains(e.target) && !clickedInsideAnchor) {
          void this.handleUserClose();
        }
      };
      this.keydownHandler = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          void this.handleUserClose();
        }
      };
      document.addEventListener('mousedown', this.outsideClickHandler, true);
      document.addEventListener('keydown', this.keydownHandler, true);
    }, 0);
  }

  close(): void {
    this.closeInternal();
  }

  private closeInternal(): void {
    if (this.dragCleanup) {
      this.dragCleanup();
      this.dragCleanup = null;
    }
    if (this.resizeCleanup) {
      this.resizeCleanup();
      this.resizeCleanup = null;
    }
    if (this.quoteBtnCleanup) {
      this.quoteBtnCleanup();
      this.quoteBtnCleanup = null;
    }
    if (this.streamThrottleTimer !== null) {
      window.clearTimeout(this.streamThrottleTimer);
      this.streamThrottleTimer = null;
    }
    if (this.unsubscribeStream) {
      this.unsubscribeStream();
      this.unsubscribeStream = null;
    }
    if (this.outsideClickHandler) {
      document.removeEventListener('mousedown', this.outsideClickHandler, true);
      this.outsideClickHandler = null;
    }
    if (this.keydownHandler) {
      document.removeEventListener('keydown', this.keydownHandler, true);
      this.keydownHandler = null;
    }
    if (this.streamRenderComponent) {
      this.streamRenderComponent.unload();
      this.streamRenderComponent = null;
    }
    if (this.renderComponent) {
      this.renderComponent.unload();
      this.renderComponent = null;
    }
    if (this.activeEl) {
      this.activeEl.remove();
      this.activeEl = null;
    }
    this.activeThreadId = null;
    this.bodyEl = null;
    this.countBadgeEl = null;
    this.pinBtnEl = null;
    this.stopBtnEl = null;
    this.annotateBtnEl = null;
    this.deleteBtnEl = null;
    this.activeStreamingMsgId = null;
    this.activeStreamingMdEl = null;
    this.renderedMsgCount = 0;
    this.deleteConfirmPending = false;
    this.isPinned = true;
  }

  private locale(): Locale {
    return getLocale(this.store.getSettings());
  }

  private setPinned(pinned: boolean): void {
    this.isPinned = pinned;
    if (this.pinBtnEl) {
      const locale = this.locale();
      this.pinBtnEl.classList.toggle('is-pinned', pinned);
      this.pinBtnEl.setAttribute('aria-pressed', pinned ? 'true' : 'false');
      this.pinBtnEl.setAttribute(
        'aria-label',
        pinned ? t(locale, 'popoverPinnedTitle') : t(locale, 'popoverUnpinnedTitle')
      );
      this.pinBtnEl.removeAttribute('title');
    }
  }

  private async handleUserClose(): Promise<void> {
    const threadId = this.activeThreadId;
    if (!threadId) {
      this.closeInternal();
      return;
    }

    const thread = this.store.getThread(threadId);
    const completed = hasCompletedAnswer(thread);
    const pinned = isThreadPinned(thread);
    if (!pinned || !completed) {
      const locale = this.locale();
      if (this.conversationController.isStreaming(threadId)) {
        this.conversationController.abort(threadId);
      }
      this.closeInternal();
      await this.callbacks.onDeleteThread(threadId);
      if (!completed) {
        new Notice(t(locale, 'noticeIncompleteRemoved'));
      }
      return;
    }

    this.closeInternal();
  }

  private async handleStopClick(): Promise<void> {
    const threadId = this.activeThreadId;
    if (!threadId) return;

    const locale = this.locale();
    const thread = this.store.getThread(threadId);
    const shouldCancelMarker = !hasCompletedAnswer(thread);
    this.conversationController.abort(threadId);

    if (shouldCancelMarker) {
      this.closeInternal();
      await this.callbacks.onDeleteThread(threadId);
      new Notice(t(locale, 'noticeStoppedRemoved'));
      return;
    }

    this.renderBodyAndSyncFooter();
  }

  private renderShell(popover: HTMLElement, thread: QaThread | undefined): void {
    const locale = this.locale();
    const header = popover.createDiv({ cls: 'agy-qa-popover-header' });
    const quoteEl = header.createDiv({ cls: 'agy-qa-popover-quote' });
    const previewText =
      thread?.selectedText.replace(/\s+/g, ' ').trim() || t(locale, 'popoverNotFound');
    quoteEl.textContent = previewText;
    quoteEl.title = thread?.selectedText ?? '';

    const metaWrap = header.createDiv({ cls: 'agy-qa-popover-header-actions' });
    if (thread) {
      const countBadge = metaWrap.createSpan({ cls: 'agy-qa-popover-count' });
      this.countBadgeEl = countBadge;
    }

    const pinBtn = metaWrap.createEl('button', {
      cls: 'agy-qa-popover-pin',
      attr: {
        type: 'button',
        'aria-label': t(locale, 'popoverPinAria'),
        'aria-pressed': 'true',
      },
    });
    setIcon(pinBtn, 'pin');
    this.pinBtnEl = pinBtn;
    this.setPinned(this.isPinned);
    pinBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const nextPinned = !this.isPinned;
      this.setPinned(nextPinned);
      void this.store.saveLastPopoverPinned(nextPinned);
    });

    const closeBtn = metaWrap.createEl('button', {
      cls: 'agy-qa-popover-close',
      text: '×',
      attr: { type: 'button', 'aria-label': t(locale, 'popoverCloseAria') },
    });
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      void this.handleUserClose();
    });

    this.setupDragging(popover, header, metaWrap);

    this.bodyEl = popover.createDiv({ cls: 'agy-qa-popover-body' });
    this.quoteBtnCleanup = attachSelectionQuoteButton(this.bodyEl, {
      getLabel: () => t(this.locale(), 'btnQuote'),
      isEnabled: () => this.store.getSettings().enableSelectionQuote,
      onQuote: (quotedText) => {
        const threadId = this.activeThreadId;
        this.closeInternal();
        if (threadId) {
          this.callbacks.onContinueInSidebar(threadId, { quotedText });
        }
      },
    });

    const footer = popover.createDiv({ cls: 'agy-qa-popover-footer' });
    const leftActions = footer.createDiv({ cls: 'agy-qa-popover-footer-left' });

    const stopBtn = leftActions.createEl('button', {
      cls: 'agy-qa-btn-stop agy-qa-btn-sm',
      text: t(locale, 'btnStop'),
      attr: { type: 'button' },
    });
    stopBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      void this.handleStopClick();
    });
    this.stopBtnEl = stopBtn;

    const continueBtn = leftActions.createEl('button', {
      cls: 'mod-cta agy-qa-btn-primary',
      text: t(locale, 'btnContinue'),
      attr: { type: 'button' },
    });
    continueBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const threadId = this.activeThreadId;
      this.closeInternal();
      if (threadId) {
        this.callbacks.onContinueInSidebar(threadId);
      }
    });

    const annotateBtn = footer.createEl('button', {
      cls: 'agy-qa-btn-annotate',
      text: t(locale, 'btnAnnotate'),
      attr: { type: 'button' },
    });
    annotateBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const threadId = this.activeThreadId;
      if (!threadId) return;
      const current = this.store.getThread(threadId);
      const completed = hasCompletedAnswer(current);
      this.store.pinThread(threadId);
      this.closeInternal();
      new Notice(t(locale, completed ? 'noticeAnnotated' : 'noticeAnnotatedPending'));
    });
    this.annotateBtnEl = annotateBtn;

    const deleteBtn = footer.createEl('button', {
      cls: 'agy-qa-btn-danger',
      text: t(locale, 'btnDeletePin'),
      attr: { type: 'button' },
    });
    deleteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const threadId = this.activeThreadId;
      if (!threadId) return;
      if (!this.deleteConfirmPending) {
        this.deleteConfirmPending = true;
        this.syncFooterState(this.conversationController.isStreaming(threadId));
        return;
      }
      deleteBtn.disabled = true;
      this.closeInternal();
      void this.callbacks.onDeleteThread(threadId);
    });
    this.deleteBtnEl = deleteBtn;

    const resizeHandle = popover.createDiv({
      cls: 'agy-qa-popover-resize-handle',
      attr: { 'aria-label': t(locale, 'popoverResizeTitle') },
    });
    this.setupResizing(popover, resizeHandle);
  }

  private persistCurrentBounds(popover: HTMLElement): void {
    if (!this.store.getSettings().rememberPopoverPosition) return;
    const r = popover.getBoundingClientRect();
    void this.store.savePopoverBounds({
      left: Math.round(r.left),
      top: Math.round(r.top),
      width: Math.round(r.width),
      height: Math.round(r.height),
    });
  }

  private setupDragging(
    popover: HTMLElement,
    header: HTMLElement,
    actionsWrap: HTMLElement
  ): void {
    header.addEventListener('mousedown', (e: MouseEvent) => {
      if (e.button !== 0) return;
      if (e.target instanceof Node && actionsWrap.contains(e.target)) return;

      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const rect = popover.getBoundingClientRect();
      const startLeft = rect.left;
      const startTop = rect.top;
      let moved = false;

      const onMouseMove = (moveEvt: MouseEvent) => {
        const dx = moveEvt.clientX - startX;
        const dy = moveEvt.clientY - startY;
        if (!moved && Math.hypot(dx, dy) > 4) {
          moved = true;
          popover.classList.add('is-dragging');
        }
        if (!moved) return;

        const margin = 8;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const w = popover.offsetWidth || 400;
        const maxLeft = Math.max(margin, vw - w - margin);
        const maxTop = Math.max(margin, vh - 56);

        const nextLeft = Math.max(margin, Math.min(maxLeft, startLeft + dx));
        const nextTop = Math.max(margin, Math.min(maxTop, startTop + dy));
        popover.setCssStyles({
          left: `${Math.round(nextLeft)}px`,
          top: `${Math.round(nextTop)}px`,
        });
      };

      const cleanup = () => {
        popover.classList.remove('is-dragging');
        document.removeEventListener('mousemove', onMouseMove, true);
        document.removeEventListener('mouseup', cleanup, true);
        this.dragCleanup = null;
        if (moved) {
          this.persistCurrentBounds(popover);
        }
      };

      this.dragCleanup = cleanup;
      document.addEventListener('mousemove', onMouseMove, true);
      document.addEventListener('mouseup', cleanup, true);
    });
  }

  private setupResizing(popover: HTMLElement, handle: HTMLElement): void {
    handle.addEventListener('mousedown', (e: MouseEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      const rect = popover.getBoundingClientRect();
      const startWidth = rect.width;
      const startHeight = rect.height;
      let resized = false;

      const onMouseMove = (moveEvt: MouseEvent) => {
        resized = true;
        const dx = moveEvt.clientX - startX;
        const dy = moveEvt.clientY - startY;
        const maxW = Math.max(300, window.innerWidth - rect.left - 8);
        const maxH = Math.max(220, window.innerHeight - rect.top - 8);
        const nextW = Math.max(300, Math.min(maxW, startWidth + dx));
        const nextH = Math.max(220, Math.min(maxH, startHeight + dy));
        popover.addClass('is-resized');
        popover.setCssStyles({
          width: `${Math.round(nextW)}px`,
          height: `${Math.round(nextH)}px`,
        });
      };

      const cleanup = () => {
        document.removeEventListener('mousemove', onMouseMove, true);
        document.removeEventListener('mouseup', cleanup, true);
        this.resizeCleanup = null;
        if (resized) {
          this.persistCurrentBounds(popover);
        }
      };

      this.resizeCleanup = cleanup;
      document.addEventListener('mousemove', onMouseMove, true);
      document.addEventListener('mouseup', cleanup, true);
    });
  }

  private scheduleStreamBodyRerender(): void {
    if (this.streamThrottleTimer !== null) return;
    this.streamThrottleTimer = window.setTimeout(() => {
      this.streamThrottleTimer = null;
      this.renderBodyAndSyncFooter();
    }, 80);
  }

  private syncFooterState(isStreaming: boolean): void {
    const locale = this.locale();
    const thread = this.activeThreadId ? this.store.getThread(this.activeThreadId) : undefined;
    const pinned = isThreadPinned(thread);
    if (this.stopBtnEl) {
      this.stopBtnEl.hidden = !isStreaming;
      this.stopBtnEl.toggleClass('agy-qa-hidden', !isStreaming);
    }
    if (this.annotateBtnEl) {
      this.annotateBtnEl.hidden = pinned;
      this.annotateBtnEl.toggleClass('agy-qa-hidden', pinned);
    }
    if (this.deleteBtnEl) {
      this.deleteBtnEl.hidden = !pinned;
      this.deleteBtnEl.toggleClass('agy-qa-hidden', !pinned);
      this.deleteBtnEl.textContent = this.deleteConfirmPending
        ? t(locale, 'btnConfirmDelete')
        : t(locale, 'btnDeletePin');
      this.deleteBtnEl.classList.toggle('is-confirming', this.deleteConfirmPending);
    }
  }

  private renderBodyAndSyncFooter(): void {
    if (!this.activeThreadId || !this.bodyEl) return;

    const thread = this.store.getThread(this.activeThreadId);
    const isStreaming = this.conversationController.isStreaming(this.activeThreadId);
    const settings = this.store.getSettings();
    const locale = getLocale(settings);

    this.syncFooterState(isStreaming);

    if (this.countBadgeEl && thread) {
      const turns = countCompletedTurns(thread);
      this.countBadgeEl.textContent = isStreaming
        ? t(locale, 'popoverGenerating')
        : t(locale, 'popoverTurns', { count: turns });
    }

    const body = this.bodyEl;
    const streamingMsgId = thread
      ? this.conversationController.getStreamingMessageId(thread.id)
      : null;
    const activeStreamMsg =
      thread && streamingMsgId
        ? thread.messages.find((m) => m.id === streamingMsgId)
        : thread?.messages[thread.messages.length - 1];

    // Fast in-place streaming update: never reset scrollTop or wipe outer DOM!
    if (
      thread &&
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
      const savedScrollTop = body.scrollTop;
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
      body.scrollTop = savedScrollTop;
      return;
    }

    const prevScrollTop = body.scrollTop;

    if (this.streamRenderComponent) {
      this.streamRenderComponent.unload();
      this.streamRenderComponent = null;
    }
    if (this.renderComponent) {
      this.renderComponent.unload();
    }
    const comp = new Component();
    comp.load();
    this.renderComponent = comp;

    this.activeStreamingMsgId = null;
    this.activeStreamingMdEl = null;
    this.renderedMsgCount = thread ? thread.messages.length : 0;

    body.empty();

    if (!thread) {
      body.createDiv({
        cls: 'agy-qa-popover-empty',
        text: t(locale, 'popoverMissingThread'),
      });
    } else if (thread.messages.length === 0) {
      body.createDiv({
        cls: 'agy-qa-popover-empty',
        text: t(locale, 'popoverEmptyHint'),
      });
    } else {
      for (let i = 0; i < thread.messages.length; i++) {
        const msg = thread.messages[i];
        if (isHiddenAutoPromptMessage(msg, settings)) {
          continue;
        }

        const item = body.createDiv({
          cls: `agy-qa-popover-msg agy-qa-popover-msg-${msg.role}`,
        });

        const msgHeader = item.createDiv({ cls: 'agy-qa-popover-msg-header' });
        msgHeader.createDiv({
          cls: 'agy-qa-popover-role',
          text: msg.role === 'user' ? t(locale, 'popoverRoleUser') : t(locale, 'popoverRoleAssistant'),
        });

        if (msg.role === 'assistant' && msg.content.trim().length > 0) {
          const copyBtn = msgHeader.createEl('button', {
            cls: 'agy-qa-icon-btn',
            attr: { type: 'button', 'aria-label': t(locale, 'btnCopyAnswer') },
          });
          setIcon(copyBtn, 'copy');
          copyBtn.addEventListener('click', () => {
            void navigator.clipboard.writeText(msg.content);
            new Notice(t(locale, 'noticeCopiedAnswer'));
          });
        }

        const mdContainer = item.createDiv({ cls: 'agy-qa-popover-md markdown-rendered' });
        if (msg.error) {
          const errBox = mdContainer.createDiv({ cls: 'agy-qa-msg-error' });
          errBox.createDiv({ text: `⚠️ ${msg.error}` });
          const prevUserMsg = [...thread.messages.slice(0, i)]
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
        } else if (!msg.content.trim()) {
          mdContainer.createDiv({ cls: 'agy-qa-thinking', text: t(locale, 'popoverThinking') });
        } else {
          void MarkdownRenderer.render(this.app, msg.content, mdContainer, thread.filePath, comp);
        }

        const isTargetStreamMsg = streamingMsgId
          ? msg.id === streamingMsgId
          : i === thread.messages.length - 1;
        if (isStreaming && isTargetStreamMsg && msg.role === 'assistant' && !msg.error) {
          this.activeStreamingMsgId = msg.id;
          this.activeStreamingMdEl = mdContainer;
        }
      }
    }

    body.scrollTop = prevScrollTop;
  }

  private applySavedBounds(popover: HTMLElement, bounds: PopoverBounds): void {
    const margin = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (typeof bounds.width === 'number' && bounds.width >= 300) {
      const clampedW = Math.min(Math.max(300, vw - margin * 2), bounds.width);
      popover.setCssStyles({ width: `${Math.round(clampedW)}px` });
    }
    if (typeof bounds.height === 'number' && bounds.height >= 220) {
      const clampedH = Math.min(Math.max(220, vh - margin * 2), bounds.height);
      popover.addClass('is-resized');
      popover.setCssStyles({ height: `${Math.round(clampedH)}px` });
    }

    const rect = popover.getBoundingClientRect();
    const w = rect.width || 400;
    const maxLeft = Math.max(margin, vw - w - margin);
    const maxTop = Math.max(margin, vh - 56);

    const left = Math.max(margin, Math.min(maxLeft, bounds.left));
    const top = Math.max(margin, Math.min(maxTop, bounds.top));
    popover.setCssStyles({
      left: `${Math.round(left)}px`,
      top: `${Math.round(top)}px`,
    });
  }

  private positionPopover(popover: HTMLElement, rect: DOMRect): void {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 10;

    const popRect = popover.getBoundingClientRect();
    const width = popRect.width || 400;
    const height = popRect.height || 320;

    let left = rect.left;
    if (left + width > vw - margin) {
      left = vw - width - margin;
    }
    if (left < margin) {
      left = margin;
    }

    let top = rect.bottom + 8;
    if (top + height > vh - margin && rect.top - height - 8 > margin) {
      top = rect.top - height - 8;
    } else if (top + height > vh - margin) {
      top = Math.max(margin, vh - height - margin);
    }

    popover.setCssStyles({
      left: `${Math.round(left)}px`,
      top: `${Math.round(top)}px`,
    });
  }
}

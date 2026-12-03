import { EditorView } from '@codemirror/view';
import { Editor, MarkdownView, Plugin, TFile, WorkspaceLeaf } from 'obsidian';
import { captureAnchorFromEditor } from './editor/anchorMutations';
import {
  BadgeClickHandler,
  createQaAnchorExtension,
  refreshAllMarkdownEditors,
} from './editor/qaAnchorExtension';
import {
  registerReadingViewSupport,
  removeReadingViewAnchorDom,
  syncReadingViewDecorations,
} from './editor/readingViewProcessor';
import { QaConversationController } from './llm/conversationController';
import { ProviderManager } from './llm/providerManager';
import { getEffectiveExplainPrompt, getLocale, t } from './i18n';
import { ThreadStore } from './store/threadStore';
import { QaAnchor, hasCompletedAnswer } from './types';
import { QaPopoverManager } from './ui/qaPopover';
import { QaSidebarView, VIEW_TYPE_QA_SIDEBAR } from './ui/qaSidebarView';
import { QaSettingTab } from './ui/settingsTab';
import {
  generateThreadId,
  offsetToLineCh,
  resolveAnchorInText,
} from './utils/anchorUtils';

export default class PinAskPlugin extends Plugin {
  private store!: ThreadStore;
  private providerManager!: ProviderManager;
  private conversationController!: QaConversationController;
  private popoverManager!: QaPopoverManager;
  private readonly handleBadgeClick: BadgeClickHandler = (threadId, anchorEl) => {
    this.popoverManager.open(threadId, anchorEl);
  };

  async onload(): Promise<void> {
    this.store = new ThreadStore({
      load: () => this.loadData(),
      save: (data) => this.saveData(data),
    });
    await this.store.load();

    this.providerManager = new ProviderManager();
    this.conversationController = new QaConversationController(
      this.store,
      this.providerManager,
      (filePath) => this.readVaultFile(filePath)
    );

    this.popoverManager = new QaPopoverManager(
      this.app,
      this.store,
      this.conversationController,
      {
        onContinueInSidebar: (threadId, options) => {
          void this.openSidebarForThread(threadId, {
            focusInput: true,
            quotedText: options?.quotedText,
          });
        },
        onDeleteThread: (threadId) => this.deleteThreadAndAnchor(threadId),
      }
    );

    this.registerView(
      VIEW_TYPE_QA_SIDEBAR,
      (leaf) =>
        new QaSidebarView(leaf, this.store, this.conversationController, {
          onDeleteThread: (threadId) => this.deleteThreadAndAnchor(threadId),
        })
    );

    this.registerEditorExtension(
      createQaAnchorExtension(this.store, this.handleBadgeClick)
    );

    registerReadingViewSupport({
      plugin: this,
      app: this.app,
      store: this.store,
      onClickBadge: this.handleBadgeClick,
      onAskExplain: (selectedText, filePath, anchor, anchorRect) => {
        void this.startQaFromReadingView(selectedText, filePath, true, anchor, anchorRect);
      },
      onAskQuestion: (selectedText, filePath, anchor, anchorRect) => {
        void this.startQaFromReadingView(selectedText, filePath, false, anchor, anchorRect);
      },
    });

    this.registerEvent(
      this.app.workspace.on('editor-menu', (menu, editor, info) => {
        const selection = editor.getSelection();
        if (!selection || !selection.trim() || !info.file) return;

        const locale = getLocale(this.store.getSettings());
        const filePath = info.file.path;
        menu.addItem((item) =>
          item
            .setTitle(t(locale, 'menuAiExplain'))
            .setIcon('sparkles')
            .onClick(() => {
              void this.startQaFromEditor(editor, filePath, true);
            })
        );
        menu.addItem((item) =>
          item
            .setTitle(t(locale, 'menuAiAsk'))
            .setIcon('message-square')
            .onClick(() => {
              void this.startQaFromEditor(editor, filePath, false);
            })
        );
      })
    );

    const initialLocale = getLocale(this.store.getSettings());

    this.addCommand({
      id: 'explain-selection',
      name: t(initialLocale, 'cmdExplainSelection'),
      editorCheckCallback: (checking, editor, ctx) => {
        const hasSelection = Boolean(editor.getSelection().trim()) && Boolean(ctx.file);
        if (checking) return hasSelection;
        if (ctx.file) {
          void this.startQaFromEditor(editor, ctx.file.path, true);
        }
        return true;
      },
    });

    this.addCommand({
      id: 'ask-selection',
      name: t(initialLocale, 'cmdAskSelection'),
      editorCheckCallback: (checking, editor, ctx) => {
        const hasSelection = Boolean(editor.getSelection().trim()) && Boolean(ctx.file);
        if (checking) return hasSelection;
        if (ctx.file) {
          void this.startQaFromEditor(editor, ctx.file.path, false);
        }
        return true;
      },
    });

    this.addCommand({
      id: 'open-sidebar',
      name: t(initialLocale, 'cmdOpenSidebar'),
      callback: () => {
        void this.activateSidebarLeaf();
      },
    });

    this.registerEvent(
      this.app.vault.on('rename', (file, oldPath) => {
        if (file instanceof TFile) {
          void this.store.handleFileRename(oldPath, file.path);
        }
      })
    );

    this.store.onChange(() => {
      refreshAllMarkdownEditors(this.app, this.store, this.handleBadgeClick);
    });

    this.addSettingTab(new QaSettingTab(this.app, this, this.store, this.providerManager));
  }

  onunload(): void {
    this.popoverManager?.close();
    this.providerManager?.disposeAll();
    void this.store?.flushSave();
  }

  private captureEditorSelectionRect(editor: Editor): DOMRect | null {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const rects = Array.from(sel.getRangeAt(0).getClientRects()).filter(
        (r) => r.width > 0 || r.height > 0
      );
      if (rects.length > 0) {
        const last = rects[rects.length - 1];
        return DOMRect.fromRect({
          x: last.left,
          y: last.top,
          width: last.width,
          height: last.height,
        });
      }
    }

    const cm = (editor as unknown as { cm?: EditorView }).cm;
    if (cm) {
      const coords = cm.coordsAtPos(cm.state.selection.main.to);
      if (coords) {
        return DOMRect.fromRect({
          x: coords.left,
          y: coords.top,
          width: Math.max(1, coords.right - coords.left),
          height: Math.max(18, coords.bottom - coords.top),
        });
      }
    }
    return null;
  }

  private findBadgeElement(threadId: string): HTMLElement | null {
    return document.querySelector<HTMLElement>(`.agy-qa-badge[data-qa-id="${threadId}"]`);
  }

  private getFallbackCenterRect(): DOMRect {
    return DOMRect.fromRect({
      x: Math.round(window.innerWidth / 2 - 200),
      y: Math.round(window.innerHeight / 3),
      width: 0,
      height: 0,
    });
  }

  private async startQaFromEditor(
    editor: Editor,
    filePath: string,
    autoExplain: boolean
  ): Promise<void> {
    const { selectedText, anchor } = captureAnchorFromEditor(editor);
    if (!selectedText.trim()) return;

    const selectionRect = this.captureEditorSelectionRect(editor);
    const existing = this.store.findMatchingThread(filePath, anchor);
    const thread =
      existing ??
      this.store.createThread({
        id: generateThreadId(8),
        filePath,
        selectedText,
        anchor,
        providerUsed: this.store.getSettings().provider,
        pinned: this.store.getSettings().autoPinAnswers,
      });

    if (autoExplain) {
      if (!hasCompletedAnswer(thread) && !this.conversationController.isStreaming(thread.id)) {
        void this.conversationController.submitQuestion(
          thread.id,
          getEffectiveExplainPrompt(this.store.getSettings()),
          { isAutoPrompt: true }
        );
      }
      window.requestAnimationFrame(() => {
        const target =
          this.findBadgeElement(thread.id) ?? selectionRect ?? this.getFallbackCenterRect();
        this.popoverManager.open(thread.id, target);
      });
      return;
    }

    await this.openSidebarForThread(thread.id, { focusInput: true });
  }

  private async startQaFromReadingView(
    selectedText: string,
    filePath: string,
    autoExplain: boolean,
    anchor: QaAnchor,
    anchorRect: DOMRect
  ): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(filePath);
    if (!(file instanceof TFile)) return;

    const rawContent = await this.readVaultFile(filePath);
    const resolved = resolveAnchorInText(rawContent, anchor);
    const enrichedAnchor: QaAnchor = resolved
      ? {
          ...anchor,
          offset: resolved.start,
          line: offsetToLineCh(rawContent, resolved.start).line,
        }
      : anchor;

    const existing = this.store.findMatchingThread(filePath, enrichedAnchor);
    const thread =
      existing ??
      this.store.createThread({
        id: generateThreadId(8),
        filePath,
        selectedText,
        anchor: enrichedAnchor,
        providerUsed: this.store.getSettings().provider,
        pinned: this.store.getSettings().autoPinAnswers,
      });

    syncReadingViewDecorations(this.app, this.store, this.handleBadgeClick);

    if (autoExplain) {
      if (!hasCompletedAnswer(thread) && !this.conversationController.isStreaming(thread.id)) {
        void this.conversationController.submitQuestion(
          thread.id,
          getEffectiveExplainPrompt(this.store.getSettings()),
          { isAutoPrompt: true }
        );
      }
      window.requestAnimationFrame(() => {
        const target = this.findBadgeElement(thread.id) ?? anchorRect;
        this.popoverManager.open(thread.id, target);
      });
      return;
    }

    await this.openSidebarForThread(thread.id, { focusInput: true });
  }

  private async openSidebarForThread(
    threadId: string,
    options?: { focusInput?: boolean; autoAskPrompt?: string; quotedText?: string }
  ): Promise<void> {
    // Preserve active markdown view's scroll line so opening/expanding the sidebar never loses reading position
    const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
    const savedScroll = activeView?.currentMode?.getScroll();

    const leaf = await this.activateSidebarLeaf();
    if (!leaf) return;
    const view = leaf.view;
    if (view instanceof QaSidebarView) {
      view.openThread(threadId, options);
    }

    if (activeView && typeof savedScroll === 'number') {
      window.requestAnimationFrame(() => {
        activeView.currentMode?.applyScroll(savedScroll);
      });
    }
  }

  private async activateSidebarLeaf(): Promise<WorkspaceLeaf | null> {
    const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_QA_SIDEBAR);
    if (existing.length > 0) {
      await this.app.workspace.revealLeaf(existing[0]);
      return existing[0];
    }

    const rightLeaf = this.app.workspace.getRightLeaf(false);
    if (!rightLeaf) return null;
    await rightLeaf.setViewState({
      type: VIEW_TYPE_QA_SIDEBAR,
      active: true,
    });
    await this.app.workspace.revealLeaf(rightLeaf);
    return rightLeaf;
  }

  private async deleteThreadAndAnchor(threadId: string): Promise<void> {
    this.providerManager.disposeThread(threadId);
    removeReadingViewAnchorDom(threadId);
    await this.store.deleteThread(threadId);
    refreshAllMarkdownEditors(this.app, this.store, this.handleBadgeClick);
  }

  private async readVaultFile(filePath: string): Promise<string> {
    const file = this.app.vault.getAbstractFileByPath(filePath);
    if (!(file instanceof TFile)) return '';
    return this.app.vault.cachedRead(file);
  }
}

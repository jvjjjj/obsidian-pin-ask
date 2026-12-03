import {
  DEFAULT_SETTINGS,
  PluginData,
  PluginSettings,
  PopoverBounds,
  ProviderType,
  QaAnchor,
  QaMessage,
  QaThread,
  createDefaultPluginData,
  hasCompletedAnswer,
  isThreadPinned,
} from '../types';
import {
  extractAnchorSegment,
  generateThreadId,
  isSameAnchorLocation,
} from '../utils/anchorUtils';

export interface StorageAdapter {
  load(): Promise<unknown>;
  save(data: PluginData): Promise<void>;
}

export type StoreListener = () => void;

export class ThreadStore {
  private data: PluginData = createDefaultPluginData();
  private listeners = new Set<StoreListener>();
  private saveTimer: number | null = null;
  private readonly debounceMs: number;

  constructor(private readonly adapter: StorageAdapter, debounceMs = 400) {
    this.debounceMs = debounceMs;
  }

  async load(): Promise<void> {
    const raw = (await this.adapter.load()) as Partial<PluginData> | null | undefined;
    if (!raw || typeof raw !== 'object') {
      this.data = createDefaultPluginData();
      return;
    }

    const rawThreads: QaThread[] = [];
    let changedOnLoad = false;

    if (raw.threads && typeof raw.threads === 'object') {
      for (const thread of Object.values(raw.threads)) {
        if (!thread || typeof thread !== 'object') {
          changedOnLoad = true;
          continue;
        }
        const normalized: QaThread = {
          ...thread,
          anchor: thread.anchor ?? {
            exact: extractAnchorSegment(thread.selectedText || ''),
            prefix: '',
            suffix: '',
          },
        };
        if (!hasCompletedAnswer(normalized) || !isThreadPinned(normalized)) {
          changedOnLoad = true;
          continue;
        }
        rawThreads.push(normalized);
      }
    }

    // Sort richest context first, then newest updatedAt first, and deduplicate same-location threads
    rawThreads.sort((a, b) => {
      const aHasCtx = a.anchor.prefix.trim() || a.anchor.suffix.trim() ? 1 : 0;
      const bHasCtx = b.anchor.prefix.trim() || b.anchor.suffix.trim() ? 1 : 0;
      if (aHasCtx !== bHasCtx) return bHasCtx - aHasCtx;
      return b.updatedAt - a.updatedAt;
    });

    const keptByFile = new Map<string, QaThread[]>();
    const migratedThreads: Record<string, QaThread> = {};

    for (const cand of rawThreads) {
      const existingList = keptByFile.get(cand.filePath) ?? [];
      const dup = existingList.find((k) => isSameAnchorLocation(k.anchor, cand.anchor));
      if (dup) {
        changedOnLoad = true;
        continue;
      }
      existingList.push(cand);
      keptByFile.set(cand.filePath, existingList);
      migratedThreads[cand.id] = cand;
    }

    const rawSettings = (raw.settings ?? {}) as Partial<PluginSettings> & {
      defaultPinPopover?: boolean;
    };
    const mergedSettings: PluginSettings = {
      ...DEFAULT_SETTINGS,
      ...rawSettings,
    };
    if (rawSettings.popoverPinMode === undefined && rawSettings.defaultPinPopover === false) {
      mergedSettings.popoverPinMode = 'unpinned';
      mergedSettings.lastPopoverPinned = false;
      changedOnLoad = true;
    }

    this.data = {
      settings: mergedSettings,
      threads: migratedThreads,
    };

    if (changedOnLoad) {
      await this.adapter.save(this.data);
    }
  }

  getSettings(): PluginSettings {
    return this.data.settings;
  }

  async updateSettings(patch: Partial<PluginSettings>): Promise<void> {
    this.data.settings = {
      ...this.data.settings,
      ...patch,
    };
    this.emitChange();
    await this.flushSave();
  }

  async savePopoverBounds(bounds: PopoverBounds | null): Promise<void> {
    this.data.settings.savedPopoverBounds = bounds;
    if (bounds === null) {
      await this.flushSave();
    } else {
      this.scheduleSave();
    }
  }

  async saveLastPopoverPinned(pinned: boolean): Promise<void> {
    this.data.settings.lastPopoverPinned = pinned;
    this.scheduleSave();
  }

  getThread(id: string): QaThread | undefined {
    return this.data.threads[id];
  }

  listAllThreads(): QaThread[] {
    return Object.values(this.data.threads).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  listThreadsByFile(filePath: string): QaThread[] {
    return Object.values(this.data.threads)
      .filter((t) => t.filePath === filePath)
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  findMatchingThread(filePath: string, anchor: QaAnchor): QaThread | undefined {
    const candidates = this.listThreadsByFile(filePath).filter(
      (t) => isThreadPinned(t) && isSameAnchorLocation(t.anchor, anchor)
    );
    if (candidates.length === 0) return undefined;
    return candidates.find((t) => hasCompletedAnswer(t)) ?? candidates[candidates.length - 1];
  }

  createThread(params: {
    id?: string;
    filePath: string;
    selectedText: string;
    anchor?: QaAnchor;
    providerUsed?: ProviderType;
    pinned?: boolean;
  }): QaThread {
    const id = params.id ?? this.allocateUniqueId();
    const now = Date.now();
    const anchor: QaAnchor = params.anchor ?? {
      exact: extractAnchorSegment(params.selectedText),
      prefix: '',
      suffix: '',
    };
    const thread: QaThread = {
      id,
      filePath: params.filePath,
      selectedText: params.selectedText,
      anchor,
      createdAt: now,
      updatedAt: now,
      pinned: params.pinned ?? true,
      providerUsed: params.providerUsed,
      messages: [],
    };
    this.data.threads[id] = thread;
    this.emitChange();
    this.scheduleSave();
    return thread;
  }

  pinThread(threadId: string): boolean {
    const thread = this.data.threads[threadId];
    if (!thread) return false;
    thread.pinned = true;
    thread.updatedAt = Date.now();
    this.emitChange();
    void this.flushSave();
    return true;
  }

  appendMessage(
    threadId: string,
    role: 'user' | 'assistant',
    content: string,
    error?: string,
    isComplete = true,
    isAutoPrompt = false
  ): QaMessage | null {
    const thread = this.data.threads[threadId];
    if (!thread) return null;

    const msg: QaMessage = {
      id: generateThreadId(10),
      role,
      content,
      timestamp: Date.now(),
      isComplete,
      ...(isAutoPrompt ? { isAutoPrompt: true } : {}),
      ...(error ? { error } : {}),
    };
    thread.messages.push(msg);
    thread.updatedAt = msg.timestamp;
    this.emitChange();
    this.scheduleSave();
    return msg;
  }

  updateMessage(
    threadId: string,
    messageId: string,
    patch: Partial<Pick<QaMessage, 'content' | 'error' | 'isComplete'>>,
    persistNow = false
  ): void {
    const thread = this.data.threads[threadId];
    if (!thread) return;

    const msg = thread.messages.find((m) => m.id === messageId);
    if (!msg) return;

    if (patch.content !== undefined) msg.content = patch.content;
    if ('error' in patch) {
      if (patch.error === undefined) {
        delete msg.error;
      } else {
        msg.error = patch.error;
      }
    }
    if (patch.isComplete !== undefined) msg.isComplete = patch.isComplete;
    thread.updatedAt = Date.now();

    if (persistNow) {
      this.emitChange();
      void this.flushSave();
    } else {
      this.scheduleSave();
    }
  }

  prepareRetryAssistantMessage(
    threadId: string,
    targetMessageId: string
  ): QaMessage | null {
    const thread = this.data.threads[threadId];
    if (!thread) return null;

    const idx = thread.messages.findIndex((m) => m.id === targetMessageId);
    if (idx === -1) return null;
    const targetMsg = thread.messages[idx];
    if (targetMsg.role !== 'assistant') return null;

    let spanStart = idx;
    while (spanStart > 0 && thread.messages[spanStart - 1].role === 'assistant') {
      spanStart--;
    }
    let spanEnd = idx;
    while (
      spanEnd < thread.messages.length - 1 &&
      thread.messages[spanEnd + 1].role === 'assistant'
    ) {
      spanEnd++;
    }

    const before = thread.messages.slice(0, spanStart);
    const span = thread.messages
      .slice(spanStart, spanEnd + 1)
      .filter(
        (m) =>
          m.id === targetMessageId || (!m.error && m.isComplete !== false)
      );
    const after = thread.messages.slice(spanEnd + 1);
    thread.messages = [...before, ...span, ...after];

    targetMsg.content = '';
    delete targetMsg.error;
    targetMsg.isComplete = false;
    targetMsg.timestamp = Date.now();
    thread.updatedAt = targetMsg.timestamp;

    this.emitChange();
    this.scheduleSave();
    return targetMsg;
  }

  updateThreadMeta(
    threadId: string,
    patch: Partial<Pick<QaThread, 'agyConversationId' | 'lastDocHash' | 'providerUsed' | 'filePath'>>
  ): void {
    const thread = this.data.threads[threadId];
    if (!thread) return;
    Object.assign(thread, patch);
    thread.updatedAt = Date.now();
    this.scheduleSave();
  }

  async deleteThread(threadId: string): Promise<boolean> {
    if (!this.data.threads[threadId]) return false;
    delete this.data.threads[threadId];
    this.emitChange();
    await this.flushSave();
    return true;
  }

  async handleFileRename(oldPath: string, newPath: string): Promise<number> {
    let updatedCount = 0;
    for (const thread of Object.values(this.data.threads)) {
      if (thread.filePath === oldPath) {
        thread.filePath = newPath;
        updatedCount++;
      }
    }
    if (updatedCount > 0) {
      this.emitChange();
      await this.flushSave();
    }
    return updatedCount;
  }

  onChange(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (err) {
        console.error('[obsidian-pin-ask] Store listener error:', err);
      }
    }
  }

  private scheduleSave(): void {
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
    }
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      void this.adapter.save(this.data);
    }, this.debounceMs);
  }

  async flushSave(): Promise<void> {
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    await this.adapter.save(this.data);
  }

  private allocateUniqueId(): string {
    let id = generateThreadId(8);
    while (this.data.threads[id]) {
      id = generateThreadId(8);
    }
    return id;
  }
}

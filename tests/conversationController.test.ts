import { describe, expect, it, vi } from 'vitest';
import { QaConversationController } from '../src/llm/conversationController';
import { ProviderManager } from '../src/llm/providerManager';
import { LlmRequest, LlmStreamCallbacks } from '../src/llm/types';
import { ThreadStore } from '../src/store/threadStore';
import { DEFAULT_SETTINGS, PluginData, hasCompletedAnswer, isHiddenAutoPromptMessage } from '../src/types';

function createMemoryStore() {
  let saved: PluginData | null = null;
  return new ThreadStore(
    {
      async load() {
        return saved;
      },
      async save(data: PluginData) {
        saved = JSON.parse(JSON.stringify(data)) as PluginData;
      },
    },
    10
  );
}

describe('QaConversationController', () => {
  it('streams deltas, notifies listeners, persists final answer, and updates metadata', async () => {
    const store = createMemoryStore();
    await store.load();
    const thread = store.createThread({
      id: 'conv1234',
      filePath: 'notes/test.md',
      selectedText: '重要概念',
      providerUsed: 'agy',
    });

    const providerManager = new ProviderManager();
    vi.spyOn(providerManager, 'streamReply').mockImplementation(
      async (req: Omit<LlmRequest, 'signal'>, cb: LlmStreamCallbacks) => {
        expect(req.documentTitle).toBe('test');
        expect(req.documentContext).toContain('全文内容');
        cb.onDelta('第一段');
        cb.onDelta('第二段');
        cb.onComplete('第一段第二段', { agyConversationId: 'agy-conv-99' });
      }
    );

    const controller = new QaConversationController(
      store,
      providerManager,
      async () => '全文内容 ==重要概念==%%qa:conv1234%% 结束'
    );

    const listener = vi.fn();
    const unsub = controller.onThreadStreamUpdate(listener);

    await controller.submitQuestion(thread.id, '请解释');
    unsub();

    const updated = store.getThread(thread.id);
    expect(updated?.messages).toHaveLength(2);
    expect(updated?.messages[0].role).toBe('user');
    expect(updated?.messages[0].content).toBe('请解释');
    expect(updated?.messages[1].role).toBe('assistant');
    expect(updated?.messages[1].content).toBe('第一段第二段');
    expect(updated?.messages[1].isComplete).toBe(true);
    expect(hasCompletedAnswer(updated)).toBe(true);
    expect(updated?.agyConversationId).toBe('agy-conv-99');
    expect(updated?.lastDocHash).toBeTruthy();
    expect(listener).toHaveBeenCalledWith(thread.id);
    expect(listener.mock.calls.length).toBeGreaterThanOrEqual(4);
  });

  it('tracks isComplete=false on abort and cancels early abort before file read completes', async () => {
    const store = createMemoryStore();
    await store.load();
    const thread = store.createThread({
      id: 'abort123',
      filePath: 'notes/test.md',
      selectedText: '片段',
      providerUsed: 'agy',
    });

    const providerManager = new ProviderManager();
    const streamSpy = vi.spyOn(providerManager, 'streamReply');

    let resolveRead!: (val: string) => void;
    const readPromise = new Promise<string>((r) => {
      resolveRead = r;
    });

    const controller = new QaConversationController(
      store,
      providerManager,
      () => readPromise
    );

    const submitPromise = controller.submitQuestion(thread.id, '问题');
    expect(controller.isStreaming(thread.id)).toBe(true);
    expect(hasCompletedAnswer(store.getThread(thread.id))).toBe(false);

    controller.abort(thread.id);
    expect(controller.isStreaming(thread.id)).toBe(false);

    resolveRead('文档内容');
    await submitPromise;
    expect(streamSpy).not.toHaveBeenCalled();
  });

  it('marks auto-explain messages with isAutoPrompt and hides boilerplate prompt cards', async () => {
    const store = createMemoryStore();
    await store.load();
    const thread = store.createThread({
      id: 'auto1234',
      filePath: 'notes/test.md',
      selectedText: 'BusyBox',
      providerUsed: 'agy',
    });

    const providerManager = new ProviderManager();
    vi.spyOn(providerManager, 'streamReply').mockImplementation(async (_req, cb) => {
      cb.onComplete('BusyBox 是极简 Linux 工具集。');
    });

    const controller = new QaConversationController(
      store,
      providerManager,
      async () => '文档全文'
    );

    await controller.submitQuestion(thread.id, DEFAULT_SETTINGS.defaultExplainPrompt, {
      isAutoPrompt: true,
    });
    await controller.submitQuestion(thread.id, '能再举个例子吗？');

    const msgs = store.getThread(thread.id)?.messages ?? [];
    expect(msgs[0].isAutoPrompt).toBe(true);
    expect(isHiddenAutoPromptMessage(msgs[0], DEFAULT_SETTINGS)).toBe(true);
    expect(isHiddenAutoPromptMessage(msgs[2], DEFAULT_SETTINGS)).toBe(false);
  });

  it('supports retry without duplicating user message and handles errors cleanly', async () => {
    const store = createMemoryStore();
    await store.load();
    const thread = store.createThread({
      id: 'retry123',
      filePath: 'notes/test.md',
      selectedText: '片段',
      providerUsed: 'gemini',
    });

    const providerManager = new ProviderManager();
    const streamSpy = vi.spyOn(providerManager, 'streamReply');
    streamSpy.mockImplementationOnce(async (_req, cb) => {
      cb.onError(new Error('网络超时'));
    });
    streamSpy.mockImplementationOnce(async (_req, cb) => {
      cb.onDelta('重试成功');
      cb.onComplete('重试成功');
    });

    const controller = new QaConversationController(
      store,
      providerManager,
      async () => '文档全文'
    );

    await controller.submitQuestion(thread.id, '初始问题');
    expect(store.getThread(thread.id)?.messages).toHaveLength(2);
    expect(store.getThread(thread.id)?.messages[1].error).toBe('网络超时');

    await controller.submitQuestion(thread.id, '初始问题', { skipAppendUser: true });
    const messages = store.getThread(thread.id)?.messages ?? [];
    expect(messages.filter((m) => m.role === 'user')).toHaveLength(1);
    expect(messages[messages.length - 1].content).toBe('重试成功');
  });
});

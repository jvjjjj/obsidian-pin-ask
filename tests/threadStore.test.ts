import { describe, expect, it } from 'vitest';
import { ThreadStore } from '../src/store/threadStore';
import {
  DEFAULT_SETTINGS,
  PluginData,
  isThreadPinned,
  resolveInitialPopoverPinned,
  shouldShowThreadBadge,
} from '../src/types';

function createMemoryAdapter(initial: unknown = null) {
  let saved: PluginData | null = null;
  return {
    adapter: {
      async load() {
        return saved ?? initial;
      },
      async save(data: PluginData) {
        saved = JSON.parse(JSON.stringify(data)) as PluginData;
      },
    },
    getSaved: () => saved,
  };
}

describe('ThreadStore', () => {
  it('creates threads, appends messages, updates on file rename, and deletes cleanly', async () => {
    const { adapter, getSaved } = createMemoryAdapter();
    const store = new ThreadStore(adapter, 10);
    await store.load();

    const thread = store.createThread({
      id: 'abc12345',
      filePath: 'notes/demo.md',
      selectedText: '核心概念',
      providerUsed: 'agy',
    });

    expect(store.listThreadsByFile('notes/demo.md')).toHaveLength(1);

    const u = store.appendMessage(thread.id, 'user', '解释一下');
    const a = store.appendMessage(thread.id, 'assistant', '');
    expect(u).not.toBeNull();
    expect(a).not.toBeNull();

    if (a) {
      store.updateMessage(thread.id, a.id, { content: '这是核心概念的解释。' }, true);
    }

    const updated = store.getThread('abc12345');
    expect(updated?.messages).toHaveLength(2);
    expect(updated?.messages[1].content).toBe('这是核心概念的解释。');

    const renamed = await store.handleFileRename('notes/demo.md', 'archive/demo.md');
    expect(renamed).toBe(1);
    expect(store.getThread('abc12345')?.filePath).toBe('archive/demo.md');

    await store.deleteThread('abc12345');
    expect(store.getThread('abc12345')).toBeUndefined();
    expect(getSaved()?.threads).toEqual({});
  });

  it('auto-prunes unfinished/errored threads and deduplicates same-location threads on load', async () => {
    const initial: PluginData = {
      settings: { ...DEFAULT_SETTINGS },
      threads: {
        failed1: {
          id: 'failed1',
          filePath: 'doc.md',
          selectedText: 'QEMU',
          anchor: { exact: 'QEMU', prefix: '4.2 在 ', suffix: ' 里' },
          createdAt: 100,
          updatedAt: 100,
          messages: [
            { id: 'u1', role: 'user', content: '这是什么', timestamp: 101 },
            { id: 'a1', role: 'assistant', content: '', error: '已停止生成。', isComplete: false, timestamp: 102 },
          ],
        },
        dupOld: {
          id: 'dupOld',
          filePath: 'doc.md',
          selectedText: 'QEMU',
          anchor: { exact: 'QEMU', prefix: '4.2 在 ', suffix: ' 里' },
          createdAt: 200,
          updatedAt: 200,
          messages: [
            { id: 'u2', role: 'user', content: '解释', timestamp: 201 },
            { id: 'a2', role: 'assistant', content: '旧解释', isComplete: true, timestamp: 202 },
          ],
        },
        dupNew: {
          id: 'dupNew',
          filePath: 'doc.md',
          selectedText: 'QEMU',
          anchor: { exact: 'QEMU', prefix: '4.2 在 ', suffix: ' 里' },
          createdAt: 300,
          updatedAt: 300,
          messages: [
            { id: 'u3', role: 'user', content: '解释', timestamp: 301 },
            { id: 'a3', role: 'assistant', content: '最新解释', isComplete: true, timestamp: 302 },
          ],
        },
        otherLoc: {
          id: 'otherLoc',
          filePath: 'doc.md',
          selectedText: 'QEMU',
          anchor: { exact: 'QEMU', prefix: '进 ', suffix: ' 后' },
          createdAt: 400,
          updatedAt: 400,
          messages: [
            { id: 'u4', role: 'user', content: '解释', timestamp: 401 },
            { id: 'a4', role: 'assistant', content: '另一段解释', isComplete: true, timestamp: 402 },
          ],
        },
      },
    };

    const { adapter } = createMemoryAdapter(initial);
    const store = new ThreadStore(adapter, 10);
    await store.load();

    const remaining = store.listThreadsByFile('doc.md');
    expect(remaining.map((t) => t.id).sort()).toEqual(['dupNew', 'otherLoc']);

    const reused = store.findMatchingThread('doc.md', {
      exact: 'QEMU',
      prefix: '4.2 在 ',
      suffix: ' 里',
    });
    expect(reused?.id).toBe('dupNew');
  });

  it('saves and resets popover bounds silently without triggering store onChange', async () => {
    const { adapter, getSaved } = createMemoryAdapter();
    const store = new ThreadStore(adapter, 5);
    await store.load();

    expect(store.getSettings().rememberPopoverPosition).toBe(true);
    expect(store.getSettings().savedPopoverBounds).toBeNull();

    let changeCalls = 0;
    store.onChange(() => {
      changeCalls++;
    });

    await store.savePopoverBounds({ left: 120, top: 240, width: 450, height: 380 });
    await store.flushSave();
    expect(changeCalls).toBe(0);
    expect(store.getSettings().savedPopoverBounds).toEqual({
      left: 120,
      top: 240,
      width: 450,
      height: 380,
    });
    expect(getSaved()?.settings.savedPopoverBounds).toEqual({
      left: 120,
      top: 240,
      width: 450,
      height: 380,
    });

    await store.savePopoverBounds(null);
    expect(store.getSettings().savedPopoverBounds).toBeNull();
  });

  it('keeps unpinned threads off the note, promotes via pinThread, and prunes unpinned threads on load', async () => {
    const { adapter } = createMemoryAdapter();
    const store = new ThreadStore(adapter, 5);
    await store.load();

    const temp = store.createThread({
      id: 'temp1234',
      filePath: 'doc.md',
      selectedText: 'QEMU',
      anchor: { exact: 'QEMU', prefix: '在 ', suffix: ' 里' },
      pinned: false,
    });
    store.appendMessage(temp.id, 'user', '解释');
    const ans = store.appendMessage(temp.id, 'assistant', '解释内容', undefined, true);
    expect(ans).not.toBeNull();

    expect(isThreadPinned(store.getThread(temp.id))).toBe(false);
    expect(shouldShowThreadBadge(store.getThread(temp.id))).toBe(false);
    expect(store.findMatchingThread('doc.md', { exact: 'QEMU', prefix: '在 ', suffix: ' 里' })).toBeUndefined();

    expect(store.pinThread(temp.id)).toBe(true);
    expect(isThreadPinned(store.getThread(temp.id))).toBe(true);
    expect(shouldShowThreadBadge(store.getThread(temp.id))).toBe(true);
    expect(store.findMatchingThread('doc.md', { exact: 'QEMU', prefix: '在 ', suffix: ' 里' })?.id).toBe(
      temp.id
    );

    const ephemeral = store.createThread({
      id: 'ephem999',
      filePath: 'doc.md',
      selectedText: 'BusyBox',
      anchor: { exact: 'BusyBox', prefix: '把 ', suffix: ' 打包' },
      pinned: false,
    });
    store.appendMessage(ephemeral.id, 'user', '解释');
    store.appendMessage(ephemeral.id, 'assistant', '临时解释', undefined, true);
    await store.flushSave();

    const reloaded = new ThreadStore(adapter, 5);
    await reloaded.load();
    expect(reloaded.getThread(temp.id)).toBeDefined();
    expect(reloaded.getThread(ephemeral.id)).toBeUndefined();
  });

  it('remembers last popover pin state, resolves pin modes, and migrates legacy defaultPinPopover', async () => {
    expect(
      resolveInitialPopoverPinned({ popoverPinMode: 'remember', lastPopoverPinned: false })
    ).toBe(false);
    expect(
      resolveInitialPopoverPinned({ popoverPinMode: 'remember', lastPopoverPinned: true })
    ).toBe(true);
    expect(
      resolveInitialPopoverPinned({ popoverPinMode: 'pinned', lastPopoverPinned: false })
    ).toBe(true);
    expect(
      resolveInitialPopoverPinned({ popoverPinMode: 'unpinned', lastPopoverPinned: true })
    ).toBe(false);

    const { adapter } = createMemoryAdapter({
      settings: {
        ...DEFAULT_SETTINGS,
        defaultPinPopover: false,
        popoverPinMode: undefined,
      },
      threads: {},
    });
    const store = new ThreadStore(adapter, 5);
    await store.load();
    expect(store.getSettings().popoverPinMode).toBe('unpinned');
    expect(store.getSettings().lastPopoverPinned).toBe(false);

    let changeCount = 0;
    store.onChange(() => {
      changeCount++;
    });
    await store.saveLastPopoverPinned(true);
    await store.flushSave();
    expect(changeCount).toBe(0);
    expect(store.getSettings().lastPopoverPinned).toBe(true);
  });
});

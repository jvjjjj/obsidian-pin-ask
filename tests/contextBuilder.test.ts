import { describe, expect, it } from 'vitest';
import { buildAgyTurnPrompt, buildDocumentContext } from '../src/context/contextBuilder';
import { DEFAULT_SETTINGS } from '../src/types';

describe('contextBuilder', () => {
  it('returns full document when within maxDocChars', () => {
    const raw = '笔记开头\n\n这里有概念A需要解释。\n\n笔记结尾';
    const res = buildDocumentContext({
      rawContent: raw,
      selectedText: '概念A',
      anchor: { exact: '概念A', prefix: '这里有', suffix: '需要解释。' },
      maxDocChars: 60000,
    });
    expect(res.truncated).toBe(false);
    expect(res.documentContext).toBe(raw);
  });

  it('truncates oversized documents with head, anchor-centered window, and tail', () => {
    const head = 'HEAD_MARKER_' + 'A'.repeat(2500);
    const middleBefore = 'B'.repeat(4000);
    const target = 'UNIQUE_TARGET_PHRASE';
    const middleAfter = 'C'.repeat(4000);
    const tail = 'D'.repeat(2500) + '_TAIL_MARKER';
    const raw = [head, middleBefore, target, middleAfter, tail].join('\n');

    const res = buildDocumentContext({
      rawContent: raw,
      selectedText: 'UNIQUE_TARGET_PHRASE',
      anchor: { exact: 'UNIQUE_TARGET_PHRASE', prefix: '', suffix: '' },
      maxDocChars: 3000,
    });

    expect(res.truncated).toBe(true);
    expect(res.documentContext).toContain('HEAD_MARKER_');
    expect(res.documentContext).toContain('UNIQUE_TARGET_PHRASE');
    expect(res.documentContext).toContain('_TAIL_MARKER');
    expect(res.documentContext).toContain('[...文档较长，已省略部分上下文...]');
  });

  it('includes history when replaying a fresh agy session after fallback', () => {
    const prompt = buildAgyTurnPrompt({
      settings: DEFAULT_SETTINGS,
      documentTitle: '测试笔记',
      documentContext: '全文内容',
      selectedText: '划词片段',
      userPrompt: '能举个例子吗？',
      priorMessages: [
        { id: '1', role: 'user', content: '这是什么意思？', timestamp: 1 },
        { id: '2', role: 'assistant', content: '它表示一种模式。', timestamp: 2 },
      ],
      isFreshSession: true,
      documentChanged: false,
    });

    expect(prompt).toContain('测试笔记');
    expect(prompt).toContain('之前的问答历史');
    expect(prompt).toContain('它表示一种模式。');
    expect(prompt).toContain('能举个例子吗？');
  });
});

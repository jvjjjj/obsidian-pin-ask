import { describe, expect, it } from 'vitest';
import {
  buildAnchorFromText,
  extractAnchorSegment,
  isSameAnchorLocation,
  offsetToLineCh,
  resolveAnchorInText,
  resolveThreadTargetLine,
  scoreAnchorInText,
  stripInlineMarkdown,
} from '../src/utils/anchorUtils';

describe('anchorUtils', () => {
  it('extracts last non-empty line and strips leading markdown prefixes', () => {
    expect(extractAnchorSegment('重要概念')).toBe('重要概念');
    expect(extractAnchorSegment('## 小节标题')).toBe('小节标题');
    expect(extractAnchorSegment('- 列表要点')).toBe('列表要点');
    expect(extractAnchorSegment('第一段内容\n\n> 第二段关键句\n')).toBe('第二段关键句');
  });

  it('builds anchor with context and disambiguates duplicate phrases', () => {
    const doc = '开头重复的词汇在前面。中间很多内容。结尾重复的词汇在后面。';
    const secondIdx = doc.lastIndexOf('重复的词汇');
    const anchor = buildAnchorFromText(doc, secondIdx, secondIdx + 5, '重复的词汇');

    const resolved = resolveAnchorInText(doc, anchor);
    expect(resolved).not.toBeNull();
    expect(resolved?.start).toBe(secondIdx);
    expect(resolved?.end).toBe(secondIdx + 5);
  });

  it('strips inline markdown cleanly', () => {
    expect(stripInlineMarkdown('**重要**的[概念](https://example.com)与[[双链|别名]]')).toBe(
      '重要的概念与别名'
    );
  });

  it('matches Live Preview markdown anchor inside Reading View plain DOM text', () => {
    const rawDoc = '这里介绍**重要**的[概念](https://example.com)以及背景。';
    const renderedDomText = '这里介绍重要的概念以及背景。';

    const start = rawDoc.indexOf('**重要**的[概念](https://example.com)');
    const end = start + '**重要**的[概念](https://example.com)'.length;
    const anchor = buildAnchorFromText(
      rawDoc,
      start,
      end,
      '**重要**的[概念](https://example.com)'
    );

    const resolved = resolveAnchorInText(renderedDomText, anchor);
    expect(resolved).not.toBeNull();
    expect(renderedDomText.slice(resolved!.start, resolved!.end)).toBe('重要的概念');
  });

  it('matches Reading View plain text anchor inside Live Preview raw markdown', () => {
    const rawDoc = '这里介绍**重要**的[概念](https://example.com)以及背景。';
    const renderedDomText = '这里介绍重要的概念以及背景。';

    const start = renderedDomText.indexOf('重要的概念');
    const anchor = buildAnchorFromText(
      renderedDomText,
      start,
      start + '重要的概念'.length,
      '重要的概念'
    );

    const resolved = resolveAnchorInText(rawDoc, anchor);
    expect(resolved).not.toBeNull();
    expect(rawDoc.slice(resolved!.start, resolved!.end)).toBe(
      '**重要**的[概念](https://example.com)'
    );
  });

  it('converts character offset to line and column accurately', () => {
    const doc = 'line 0\nhello target world';
    const idx = doc.indexOf('target');
    expect(offsetToLineCh(doc, idx)).toEqual({ line: 1, ch: 6 });
  });

  it('resolves long >160 char paragraphs with nbsp and multiple spaces', () => {
    const longExact = 'A'.repeat(100) + ' middle phrase ' + 'B'.repeat(80);
    const haystack = '前缀 ' + 'A'.repeat(100) + '\u00a0 middle   phrase ' + 'B'.repeat(80) + ' 后缀';
    const resolved = resolveAnchorInText(haystack, {
      exact: longExact,
      prefix: '前缀 ',
      suffix: ' 后缀',
    });
    expect(resolved).not.toBeNull();
    expect(haystack.slice(resolved!.start, resolved!.end)).toContain('middle   phrase');
  });

  it('rejects wrong paragraph when requireContextMatch is true and distinguishes anchor locations', () => {
    const anchorInHeading = {
      exact: 'QEMU',
      prefix: '4.2 在 ',
      suffix: ' 里亲眼验证驱动工作',
    };
    const anchorInBody = {
      exact: 'QEMU',
      prefix: '进 ',
      suffix: ' 后，按顺序敲下面',
    };

    expect(resolveAnchorInText('进 QEMU 后，按顺序敲下面', anchorInHeading, { requireContextMatch: true })).toBeNull();
    expect(resolveAnchorInText('4.2 在 QEMU 里亲眼验证驱动工作', anchorInHeading, { requireContextMatch: true })).not.toBeNull();

    expect(isSameAnchorLocation(anchorInHeading, anchorInBody)).toBe(false);
    expect(
      isSameAnchorLocation(anchorInHeading, {
        exact: 'QEMU',
        prefix: '4.2 在 ',
        suffix: ' 里亲眼验证',
      })
    ).toBe(true);
    expect(
      isSameAnchorLocation(anchorInHeading, { exact: 'QEMU', prefix: '', suffix: '' })
    ).toBe(true);
  });

  it('resolves repeated words to a single unique target line and scores matching blocks higher', () => {
    const doc = [
      '第 0 行提到 BusyBox 工具',
      '普通行',
      '第 2 行讲 BusyBox 命令和开机脚本',
      '普通行',
      '第 4 行也提到 BusyBox 镜像',
    ].join('\n');

    const anchorLine2 = {
      exact: 'BusyBox',
      prefix: '第 2 行讲 ',
      suffix: ' 命令和开机脚本',
    };
    expect(resolveThreadTargetLine(doc, anchorLine2)).toBe(2);

    const legacyAnchor = { exact: 'BusyBox', prefix: '', suffix: '' };
    expect(resolveThreadTargetLine(doc, legacyAnchor)).toBe(0);

    const scoreLine0 = scoreAnchorInText('第 0 行提到 BusyBox 工具', anchorLine2);
    const scoreLine2 = scoreAnchorInText('第 2 行讲 BusyBox 命令和开机脚本', anchorLine2);
    expect(scoreLine2!.score).toBeGreaterThan(scoreLine0!.score);
  });
});

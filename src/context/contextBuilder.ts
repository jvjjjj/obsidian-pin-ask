import { PluginSettings, QaAnchor, QaMessage } from '../types';
import { computeQuickHash, resolveAnchorInText } from '../utils/anchorUtils';

export interface DocumentContextResult {
  documentContext: string;
  docHash: string;
  truncated: boolean;
}

const OMIT_SEPARATOR = '\n\n[...文档较长，已省略部分上下文...]\n\n';

export function buildDocumentContext(params: {
  rawContent: string;
  selectedText: string;
  anchor?: QaAnchor;
  maxDocChars: number;
}): DocumentContextResult {
  const { rawContent, selectedText, anchor, maxDocChars } = params;

  const docHash = computeQuickHash(rawContent);
  const budget = Math.max(2000, maxDocChars);

  if (rawContent.length <= budget) {
    return {
      documentContext: rawContent,
      docHash,
      truncated: false,
    };
  }

  let focusCenter = -1;
  if (anchor) {
    const resolved = resolveAnchorInText(rawContent, anchor);
    if (resolved) {
      focusCenter = Math.floor((resolved.start + resolved.end) / 2);
    }
  }
  if (focusCenter < 0 && selectedText.trim().length > 0) {
    const idx = rawContent.indexOf(selectedText.trim());
    if (idx !== -1) {
      focusCenter = idx + Math.floor(selectedText.trim().length / 2);
    }
  }
  if (focusCenter < 0) {
    focusCenter = Math.floor(rawContent.length / 2);
  }

  const headBudget = Math.floor(budget * 0.15);
  const centerBudget = Math.floor(budget * 0.75);
  const tailBudget = Math.max(200, budget - headBudget - centerBudget);

  const ranges: Array<[number, number]> = [];
  ranges.push([0, Math.min(rawContent.length, headBudget)]);

  const halfCenter = Math.floor(centerBudget / 2);
  const centerStart = Math.max(0, focusCenter - halfCenter);
  const centerEnd = Math.min(rawContent.length, centerStart + centerBudget);
  ranges.push([centerStart, centerEnd]);

  const tailStart = Math.max(0, rawContent.length - tailBudget);
  ranges.push([tailStart, rawContent.length]);

  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const r of ranges) {
    const prev = merged[merged.length - 1];
    if (prev && r[0] <= prev[1] + 40) {
      prev[1] = Math.max(prev[1], r[1]);
    } else {
      merged.push([r[0], r[1]]);
    }
  }

  const parts = merged.map(([start, end]) => rawContent.slice(start, end));
  return {
    documentContext: parts.join(OMIT_SEPARATOR),
    docHash,
    truncated: merged.length > 1 || merged[0][1] - merged[0][0] < rawContent.length,
  };
}

export function buildSystemContextPrompt(
  settings: PluginSettings,
  documentTitle: string,
  documentContext: string,
  selectedText: string
): string {
  return [
    settings.systemPrompt.trim(),
    '',
    `当前笔记标题：《${documentTitle}》`,
    '',
    '=== 当前笔记完整上下文 ===',
    documentContext,
    '=== 上下文结束 ===',
    '',
    '=== 用户划中的重点段落 ===',
    selectedText,
    '=== 重点段落结束 ===',
  ].join('\n');
}

export function buildAgyTurnPrompt(params: {
  settings: PluginSettings;
  documentTitle: string;
  documentContext: string;
  selectedText: string;
  userPrompt: string;
  priorMessages: QaMessage[];
  isFreshSession: boolean;
  documentChanged: boolean;
}): string {
  const {
    settings,
    documentTitle,
    documentContext,
    selectedText,
    userPrompt,
    priorMessages,
    isFreshSession,
    documentChanged,
  } = params;

  if (!isFreshSession) {
    if (documentChanged) {
      return [
        `注意：用户更新了笔记《${documentTitle}》的内容，以下是最新全文：`,
        '<updated_document>',
        documentContext,
        '</updated_document>',
        '',
        `用户继续提问：${userPrompt}`,
      ].join('\n');
    }
    return userPrompt;
  }

  const sections: string[] = [
    buildSystemContextPrompt(settings, documentTitle, documentContext, selectedText),
  ];

  const validHistory = priorMessages.filter((m) => !m.error && m.content.trim().length > 0);
  if (validHistory.length > 0) {
    sections.push('', '=== 之前的问答历史（请在此基础上继续回答） ===');
    for (const msg of validHistory) {
      const label = msg.role === 'user' ? '用户' : '助手';
      sections.push(`[${label}]: ${msg.content}`);
    }
    sections.push('=== 历史结束 ===');
  }

  sections.push('', `用户当前问题：${userPrompt}`);
  return sections.join('\n');
}

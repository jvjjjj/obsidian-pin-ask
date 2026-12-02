import {
  Locale,
  detectObsidianLocale,
  getEffectiveSystemPrompt,
  getLocale,
  t,
} from '../i18n';
import { PluginSettings, QaAnchor, QaMessage } from '../types';
import { computeQuickHash, resolveAnchorInText } from '../utils/anchorUtils';

export interface DocumentContextResult {
  documentContext: string;
  docHash: string;
  truncated: boolean;
}

export function buildDocumentContext(params: {
  rawContent: string;
  selectedText: string;
  anchor?: QaAnchor;
  maxDocChars: number;
  locale?: Locale;
}): DocumentContextResult {
  const { rawContent, selectedText, anchor, maxDocChars, locale } = params;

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
  const omitSeparator = t(locale ?? detectObsidianLocale(), 'contextOmitSeparator');
  return {
    documentContext: parts.join(omitSeparator),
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
  const locale = getLocale(settings);
  return [
    getEffectiveSystemPrompt(settings),
    '',
    t(locale, 'contextDocTitle', { title: documentTitle }),
    '',
    t(locale, 'contextDocStart'),
    documentContext,
    t(locale, 'contextDocEnd'),
    '',
    t(locale, 'contextSelectionStart'),
    selectedText,
    t(locale, 'contextSelectionEnd'),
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
  const locale = getLocale(settings);

  if (!isFreshSession) {
    if (documentChanged) {
      return [
        t(locale, 'contextUpdatedNote', { title: documentTitle }),
        '<updated_document>',
        documentContext,
        '</updated_document>',
        '',
        t(locale, 'contextFollowUp', { prompt: userPrompt }),
      ].join('\n');
    }
    return userPrompt;
  }

  const sections: string[] = [
    buildSystemContextPrompt(settings, documentTitle, documentContext, selectedText),
  ];

  const validHistory = priorMessages.filter((m) => !m.error && m.content.trim().length > 0);
  if (validHistory.length > 0) {
    sections.push('', t(locale, 'contextHistoryStart'));
    for (const msg of validHistory) {
      const label =
        msg.role === 'user'
          ? t(locale, 'contextHistoryUser')
          : t(locale, 'contextHistoryAssistant');
      sections.push(`[${label}]: ${msg.content}`);
    }
    sections.push(t(locale, 'contextHistoryEnd'));
  }

  sections.push('', t(locale, 'contextCurrentQuestion', { prompt: userPrompt }));
  return sections.join('\n');
}

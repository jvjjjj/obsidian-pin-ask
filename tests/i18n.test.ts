import { afterEach, describe, expect, it } from 'vitest';
import { __setMockLocale } from './obsidianStub';
import { buildAgyTurnPrompt, buildDocumentContext } from '../src/context/contextBuilder';
import {
  DEFAULT_EXPLAIN_PROMPTS,
  DEFAULT_SYSTEM_PROMPTS,
  TRANSLATIONS,
  getEffectiveExplainPrompt,
  getEffectiveSystemPrompt,
  resolveLocale,
} from '../src/i18n';
import { DEFAULT_SETTINGS, isHiddenAutoPromptMessage } from '../src/types';

describe('i18n', () => {
  afterEach(() => {
    __setMockLocale('zh-cn');
  });

  it('has identical translation keys for zh and en', () => {
    const zhKeys = Object.keys(TRANSLATIONS.zh).sort();
    const enKeys = Object.keys(TRANSLATIONS.en).sort();
    expect(zhKeys).toEqual(enKeys);
  });

  it('resolves auto locale from Obsidian moment.locale() and respects explicit overrides', () => {
    __setMockLocale('zh-cn');
    expect(resolveLocale('auto')).toBe('zh');

    __setMockLocale('zh-tw');
    expect(resolveLocale('auto')).toBe('zh');

    __setMockLocale('en');
    expect(resolveLocale('auto')).toBe('en');

    __setMockLocale('ja');
    expect(resolveLocale('auto')).toBe('en');

    expect(resolveLocale('zh')).toBe('zh');
    expect(resolveLocale('en')).toBe('en');
  });

  it('switches built-in prompts automatically with locale while preserving custom prompts', () => {
    __setMockLocale('en');
    expect(getEffectiveExplainPrompt(DEFAULT_SETTINGS)).toBe(DEFAULT_EXPLAIN_PROMPTS.en);
    expect(getEffectiveSystemPrompt(DEFAULT_SETTINGS)).toBe(DEFAULT_SYSTEM_PROMPTS.en);

    __setMockLocale('zh-cn');
    expect(getEffectiveExplainPrompt({ ...DEFAULT_SETTINGS, defaultExplainPrompt: '' })).toBe(
      DEFAULT_EXPLAIN_PROMPTS.zh
    );

    expect(
      getEffectiveExplainPrompt({
        ...DEFAULT_SETTINGS,
        language: 'en',
        defaultExplainPrompt: 'My custom explain prompt',
      })
    ).toBe('My custom explain prompt');
  });

  it('hides both Chinese and English built-in explain prompts in message list', () => {
    const enSettings = { ...DEFAULT_SETTINGS, language: 'en' as const };
    const zhSettings = { ...DEFAULT_SETTINGS, language: 'zh' as const };

    expect(
      isHiddenAutoPromptMessage(
        { id: '1', role: 'user', content: DEFAULT_EXPLAIN_PROMPTS.zh, timestamp: 1 },
        enSettings
      )
    ).toBe(true);

    expect(
      isHiddenAutoPromptMessage(
        { id: '2', role: 'user', content: DEFAULT_EXPLAIN_PROMPTS.en, timestamp: 2 },
        zhSettings
      )
    ).toBe(true);

    expect(
      isHiddenAutoPromptMessage(
        { id: '3', role: 'user', content: 'What does this mean?', timestamp: 3 },
        enSettings
      )
    ).toBe(false);
  });

  it('formats English document context and turn prompt when language is en', () => {
    const raw = 'A'.repeat(2500) + 'TARGET' + 'B'.repeat(2500);
    const ctx = buildDocumentContext({
      rawContent: raw,
      selectedText: 'TARGET',
      maxDocChars: 3000,
      locale: 'en',
    });
    expect(ctx.documentContext).toContain('middle context omitted');

    const prompt = buildAgyTurnPrompt({
      settings: { ...DEFAULT_SETTINGS, language: 'en' },
      documentTitle: 'Test Note',
      documentContext: 'Full content',
      selectedText: 'Snippet',
      userPrompt: 'Explain this?',
      priorMessages: [
        { id: 'u1', role: 'user', content: 'Hi', timestamp: 1 },
        { id: 'a1', role: 'assistant', content: 'Hello', timestamp: 2 },
      ],
      isFreshSession: true,
      documentChanged: false,
    });
    expect(prompt).toContain('=== Full Note Context ===');
    expect(prompt).toContain('[User]: Hi');
    expect(prompt).toContain('[Assistant]: Hello');
    expect(prompt).toContain('Current user question: Explain this?');
  });
});

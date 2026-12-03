import {
  App,
  Notice,
  Plugin,
  PluginSettingTab,
  Setting,
  SettingDefinitionItem,
} from 'obsidian';
import {
  DEFAULT_EXPLAIN_PROMPTS,
  DEFAULT_SYSTEM_PROMPTS,
  LanguageSetting,
  Locale,
  getEffectiveExplainPrompt,
  getEffectiveSystemPrompt,
  getLocale,
  isBuiltInExplainPrompt,
  isBuiltInSystemPrompt,
  t,
} from '../i18n';
import { ProviderManager } from '../llm/providerManager';
import { ThreadStore } from '../store/threadStore';
import { PopoverPinMode, ProviderType } from '../types';

export class QaSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    plugin: Plugin,
    private readonly store: ThreadStore,
    private readonly providerManager: ProviderManager
  ) {
    super(app, plugin);
  }

  getControlValue(key: string): unknown {
    const settings = this.store.getSettings();
    switch (key) {
      case 'language':
        return settings.language ?? 'auto';
      case 'popoverPinMode':
        return settings.popoverPinMode ?? 'remember';
      case 'defaultExplainPrompt':
        return getEffectiveExplainPrompt(settings);
      case 'systemPrompt':
        return getEffectiveSystemPrompt(settings);
      default:
        return (settings as unknown as Record<string, unknown>)[key];
    }
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    switch (key) {
      case 'language':
        await this.store.updateSettings({ language: value as LanguageSetting });
        this.update();
        return;
      case 'provider':
        await this.store.updateSettings({ provider: value as ProviderType });
        this.refreshDomState();
        return;
      case 'agyBinaryPath':
        await this.store.updateSettings({
          agyBinaryPath: String(value ?? '').trim() || 'agy',
        });
        return;
      case 'agyModel':
        await this.store.updateSettings({
          agyModel: String(value ?? '').trim(),
        });
        return;
      case 'agyTimeoutSec': {
        const parsed =
          typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
        if (!Number.isNaN(parsed) && parsed >= 15) {
          await this.store.updateSettings({ agyTimeoutSec: parsed });
        }
        return;
      }
      case 'geminiApiKey':
        await this.store.updateSettings({
          geminiApiKey: String(value ?? '').trim(),
        });
        return;
      case 'geminiModel':
        await this.store.updateSettings({
          geminiModel: String(value ?? '').trim() || 'gemini-2.5-flash',
        });
        return;
      case 'geminiBaseUrl':
        await this.store.updateSettings({
          geminiBaseUrl:
            String(value ?? '').trim() || 'https://generativelanguage.googleapis.com',
        });
        return;
      case 'openaiBaseUrl':
        await this.store.updateSettings({
          openaiBaseUrl: String(value ?? '').trim() || 'https://api.openai.com/v1',
        });
        return;
      case 'openaiApiKey':
        await this.store.updateSettings({
          openaiApiKey: String(value ?? '').trim(),
        });
        return;
      case 'openaiModel':
        await this.store.updateSettings({
          openaiModel: String(value ?? '').trim() || 'gpt-4o-mini',
        });
        return;
      case 'maxDocChars': {
        const parsed =
          typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
        if (!Number.isNaN(parsed) && parsed >= 2000) {
          await this.store.updateSettings({ maxDocChars: parsed });
        }
        return;
      }
      case 'defaultExplainPrompt': {
        const raw = String(value ?? '');
        await this.store.updateSettings({
          defaultExplainPrompt: isBuiltInExplainPrompt(raw) ? '' : raw.trim(),
        });
        return;
      }
      case 'systemPrompt': {
        const raw = String(value ?? '');
        await this.store.updateSettings({
          systemPrompt: isBuiltInSystemPrompt(raw) ? '' : raw.trim(),
        });
        return;
      }
      case 'autoPinAnswers':
        await this.store.updateSettings({
          autoPinAnswers: Boolean(value),
        });
        return;
      case 'popoverPinMode':
        await this.store.updateSettings({
          popoverPinMode: value as PopoverPinMode,
        });
        return;
      case 'hideAutoExplainPrompt':
        await this.store.updateSettings({
          hideAutoExplainPrompt: Boolean(value),
        });
        return;
      case 'enableSelectionQuote':
        await this.store.updateSettings({
          enableSelectionQuote: Boolean(value),
        });
        return;
      case 'rememberPopoverPosition':
        await this.store.updateSettings({
          rememberPopoverPosition: Boolean(value),
        });
        return;
    }
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    const locale: Locale = getLocale(this.store.getSettings());

    return [
      {
        name: t(locale, 'settingLanguageName'),
        desc: t(locale, 'settingLanguageDesc'),
        control: {
          type: 'dropdown',
          key: 'language',
          defaultValue: 'auto',
          options: {
            auto: t(locale, 'langAuto'),
            zh: t(locale, 'langZh'),
            en: t(locale, 'langEn'),
          },
        },
      },
      {
        name: t(locale, 'settingProviderName'),
        desc: t(locale, 'settingProviderDesc'),
        control: {
          type: 'dropdown',
          key: 'provider',
          defaultValue: 'agy',
          options: {
            agy: t(locale, 'providerOptionAgy'),
            gemini: t(locale, 'providerOptionGemini'),
            openai: t(locale, 'providerOptionOpenai'),
          },
        },
      },
      {
        type: 'group',
        heading: t(locale, 'headingAgyConfig'),
        visible: () => this.store.getSettings().provider === 'agy',
        items: [
          {
            name: t(locale, 'settingAgyPathName'),
            desc: t(locale, 'settingAgyPathDesc'),
            control: {
              type: 'text',
              key: 'agyBinaryPath',
              defaultValue: 'agy',
              placeholder: 'agy',
            },
          },
          {
            name: t(locale, 'settingAgyModelName'),
            desc: t(locale, 'settingAgyModelDesc'),
            control: {
              type: 'text',
              key: 'agyModel',
              defaultValue: '',
              placeholder: t(locale, 'settingAgyModelPlaceholder'),
            },
          },
          {
            name: t(locale, 'settingAgyTimeoutName'),
            desc: t(locale, 'settingAgyTimeoutDesc'),
            control: {
              type: 'number',
              key: 'agyTimeoutSec',
              defaultValue: 180,
              min: 15,
              placeholder: '180',
            },
          },
        ],
      },
      {
        type: 'group',
        heading: t(locale, 'headingGeminiConfig'),
        visible: () => this.store.getSettings().provider === 'gemini',
        items: [
          {
            name: t(locale, 'settingGeminiKeyName'),
            desc: t(locale, 'settingGeminiKeyDesc'),
            render: (setting: Setting) => {
              setting.addText((text) => {
                text.inputEl.type = 'password';
                text
                  .setPlaceholder('AIza...')
                  .setValue(this.store.getSettings().geminiApiKey)
                  .onChange((val) => {
                    void this.store.updateSettings({ geminiApiKey: val.trim() });
                  });
              });
            },
          },
          {
            name: t(locale, 'settingGeminiModelName'),
            desc: t(locale, 'settingGeminiModelDesc'),
            control: {
              type: 'text',
              key: 'geminiModel',
              defaultValue: 'gemini-2.5-flash',
              placeholder: 'gemini-2.5-flash',
            },
          },
          {
            name: t(locale, 'settingGeminiBaseUrlName'),
            desc: t(locale, 'settingGeminiBaseUrlDesc'),
            control: {
              type: 'text',
              key: 'geminiBaseUrl',
              defaultValue: 'https://generativelanguage.googleapis.com',
              placeholder: 'https://generativelanguage.googleapis.com',
            },
          },
        ],
      },
      {
        type: 'group',
        heading: t(locale, 'headingOpenaiConfig'),
        visible: () => this.store.getSettings().provider === 'openai',
        items: [
          {
            name: t(locale, 'settingOpenaiBaseUrlName'),
            desc: t(locale, 'settingOpenaiBaseUrlDesc'),
            control: {
              type: 'text',
              key: 'openaiBaseUrl',
              defaultValue: 'https://api.openai.com/v1',
              placeholder: 'https://api.openai.com/v1',
            },
          },
          {
            name: t(locale, 'settingOpenaiKeyName'),
            desc: t(locale, 'settingOpenaiKeyDesc'),
            render: (setting: Setting) => {
              setting.addText((text) => {
                text.inputEl.type = 'password';
                text
                  .setPlaceholder('sk-...')
                  .setValue(this.store.getSettings().openaiApiKey)
                  .onChange((val) => {
                    void this.store.updateSettings({ openaiApiKey: val.trim() });
                  });
              });
            },
          },
          {
            name: t(locale, 'settingOpenaiModelName'),
            desc: t(locale, 'settingOpenaiModelDesc'),
            control: {
              type: 'text',
              key: 'openaiModel',
              defaultValue: 'gpt-4o-mini',
              placeholder: 'gpt-4o-mini',
            },
          },
        ],
      },
      {
        name: t(locale, 'settingConnTestName'),
        desc: t(locale, 'settingConnTestDesc'),
        render: (setting: Setting) => {
          setting.addButton((btn) =>
            btn
              .setButtonText(t(locale, 'btnTestNow'))
              .setCta()
              .onClick(async () => {
                const activeLocale = getLocale(this.store.getSettings());
                btn.setDisabled(true);
                btn.setButtonText(t(activeLocale, 'btnTesting'));
                const res = await this.providerManager.testConnection(this.store.getSettings());
                btn.setDisabled(false);
                btn.setButtonText(t(activeLocale, 'btnTestNow'));
                new Notice(res.ok ? `✅ ${res.message}` : `❌ ${res.message}`, 6000);
              })
          );
        },
      },
      {
        type: 'group',
        heading: t(locale, 'headingContextPrompts'),
        items: [
          {
            name: t(locale, 'settingMaxDocCharsName'),
            desc: t(locale, 'settingMaxDocCharsDesc'),
            control: {
              type: 'number',
              key: 'maxDocChars',
              defaultValue: 60000,
              min: 2000,
              placeholder: '60000',
            },
          },
          {
            name: t(locale, 'settingDefaultExplainName'),
            desc: t(locale, 'settingDefaultExplainDesc'),
            control: {
              type: 'textarea',
              key: 'defaultExplainPrompt',
              rows: 2,
              placeholder: DEFAULT_EXPLAIN_PROMPTS[locale],
            },
          },
          {
            name: t(locale, 'settingSystemPromptName'),
            desc: t(locale, 'settingSystemPromptDesc'),
            control: {
              type: 'textarea',
              key: 'systemPrompt',
              rows: 4,
              placeholder: DEFAULT_SYSTEM_PROMPTS[locale],
            },
          },
        ],
      },
      {
        type: 'group',
        heading: t(locale, 'headingInteraction'),
        items: [
          {
            name: t(locale, 'settingAutoPinName'),
            desc: t(locale, 'settingAutoPinDesc'),
            control: {
              type: 'toggle',
              key: 'autoPinAnswers',
              defaultValue: false,
            },
          },
          {
            name: t(locale, 'settingPopoverPinModeName'),
            desc: t(locale, 'settingPopoverPinModeDesc'),
            control: {
              type: 'dropdown',
              key: 'popoverPinMode',
              defaultValue: 'remember',
              options: {
                remember: t(locale, 'popoverPinModeRemember'),
                pinned: t(locale, 'popoverPinModePinned'),
                unpinned: t(locale, 'popoverPinModeUnpinned'),
              },
            },
          },
          {
            name: t(locale, 'settingRememberPopoverName'),
            desc: t(locale, 'settingRememberPopoverDesc'),
            control: {
              type: 'toggle',
              key: 'rememberPopoverPosition',
              defaultValue: true,
            },
          },
          {
            name: t(locale, 'settingResetPopoverName'),
            desc: t(locale, 'settingResetPopoverDesc'),
            render: (setting: Setting) => {
              setting.addButton((btn) =>
                btn.setButtonText(t(locale, 'btnResetNow')).onClick(async () => {
                  await this.store.savePopoverBounds(null);
                  new Notice(t(getLocale(this.store.getSettings()), 'noticeResetPopover'));
                })
              );
            },
          },
          {
            name: t(locale, 'settingHideAutoPromptName'),
            desc: t(locale, 'settingHideAutoPromptDesc'),
            control: {
              type: 'toggle',
              key: 'hideAutoExplainPrompt',
              defaultValue: true,
            },
          },
          {
            name: t(locale, 'settingSelectionQuoteName'),
            desc: t(locale, 'settingSelectionQuoteDesc'),
            control: {
              type: 'toggle',
              key: 'enableSelectionQuote',
              defaultValue: true,
            },
          },
        ],
      },
    ];
  }
}

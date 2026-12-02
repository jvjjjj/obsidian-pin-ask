import { App, Notice, Plugin, PluginSettingTab, Setting } from 'obsidian';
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
import { ProviderType } from '../types';

export class QaSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    plugin: Plugin,
    private readonly store: ThreadStore,
    private readonly providerManager: ProviderManager
  ) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    const settings = this.store.getSettings();
    const locale = getLocale(settings);

    new Setting(containerEl)
      .setName(t(locale, 'settingLanguageName'))
      .setDesc(t(locale, 'settingLanguageDesc'))
      .addDropdown((drop) =>
        drop
          .addOption('auto', t(locale, 'langAuto'))
          .addOption('zh', t(locale, 'langZh'))
          .addOption('en', t(locale, 'langEn'))
          .setValue(settings.language ?? 'auto')
          .onChange(async (val) => {
            await this.store.updateSettings({ language: val as LanguageSetting });
            this.display();
          })
      );

    new Setting(containerEl)
      .setName(t(locale, 'settingProviderName'))
      .setDesc(t(locale, 'settingProviderDesc'))
      .addDropdown((drop) =>
        drop
          .addOption('agy', t(locale, 'providerOptionAgy'))
          .addOption('gemini', t(locale, 'providerOptionGemini'))
          .addOption('openai', t(locale, 'providerOptionOpenai'))
          .setValue(settings.provider)
          .onChange(async (val) => {
            await this.store.updateSettings({ provider: val as ProviderType });
            this.display();
          })
      );

    if (settings.provider === 'agy') {
      this.renderAgySection(containerEl, locale);
    } else if (settings.provider === 'gemini') {
      this.renderGeminiSection(containerEl, locale);
    } else {
      this.renderOpenAiSection(containerEl, locale);
    }

    // Connection test button
    new Setting(containerEl)
      .setName(t(locale, 'settingConnTestName'))
      .setDesc(t(locale, 'settingConnTestDesc'))
      .addButton((btn) =>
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

    new Setting(containerEl).setName(t(locale, 'headingContextPrompts')).setHeading();

    new Setting(containerEl)
      .setName(t(locale, 'settingMaxDocCharsName'))
      .setDesc(t(locale, 'settingMaxDocCharsDesc'))
      .addText((text) =>
        text
          .setPlaceholder('60000')
          .setValue(String(settings.maxDocChars))
          .onChange(async (val) => {
            const parsed = Number.parseInt(val, 10);
            if (!Number.isNaN(parsed) && parsed >= 2000) {
              await this.store.updateSettings({ maxDocChars: parsed });
            }
          })
      );

    new Setting(containerEl)
      .setName(t(locale, 'settingDefaultExplainName'))
      .setDesc(t(locale, 'settingDefaultExplainDesc'))
      .addTextArea((area) => {
        area.inputEl.rows = 2;
        area.inputEl.addClass('agy-qa-settings-textarea');
        area
          .setPlaceholder(DEFAULT_EXPLAIN_PROMPTS[locale])
          .setValue(getEffectiveExplainPrompt(settings))
          .onChange(async (val) => {
            await this.store.updateSettings({
              defaultExplainPrompt: isBuiltInExplainPrompt(val) ? '' : val.trim(),
            });
          });
      });

    new Setting(containerEl)
      .setName(t(locale, 'settingSystemPromptName'))
      .setDesc(t(locale, 'settingSystemPromptDesc'))
      .addTextArea((area) => {
        area.inputEl.rows = 4;
        area.inputEl.addClass('agy-qa-settings-textarea');
        area
          .setPlaceholder(DEFAULT_SYSTEM_PROMPTS[locale])
          .setValue(getEffectiveSystemPrompt(settings))
          .onChange(async (val) => {
            await this.store.updateSettings({
              systemPrompt: isBuiltInSystemPrompt(val) ? '' : val.trim(),
            });
          });
      });

    new Setting(containerEl).setName(t(locale, 'headingPopoverBehavior')).setHeading();

    new Setting(containerEl)
      .setName(t(locale, 'settingRememberPopoverName'))
      .setDesc(t(locale, 'settingRememberPopoverDesc'))
      .addToggle((toggle) =>
        toggle
          .setValue(settings.rememberPopoverPosition)
          .onChange(async (val) => {
            await this.store.updateSettings({ rememberPopoverPosition: val });
          })
      );

    new Setting(containerEl)
      .setName(t(locale, 'settingResetPopoverName'))
      .setDesc(t(locale, 'settingResetPopoverDesc'))
      .addButton((btn) =>
        btn.setButtonText(t(locale, 'btnResetNow')).onClick(async () => {
          await this.store.savePopoverBounds(null);
          new Notice(t(getLocale(this.store.getSettings()), 'noticeResetPopover'));
        })
      );
  }

  private renderAgySection(containerEl: HTMLElement, locale: Locale): void {
    const settings = this.store.getSettings();
    new Setting(containerEl).setName(t(locale, 'headingAgyConfig')).setHeading();

    new Setting(containerEl)
      .setName(t(locale, 'settingAgyPathName'))
      .setDesc(t(locale, 'settingAgyPathDesc'))
      .addText((text) =>
        text
          .setPlaceholder('agy')
          .setValue(settings.agyBinaryPath)
          .onChange(async (val) => {
            await this.store.updateSettings({ agyBinaryPath: val.trim() || 'agy' });
          })
      );

    new Setting(containerEl)
      .setName(t(locale, 'settingAgyModelName'))
      .setDesc(t(locale, 'settingAgyModelDesc'))
      .addText((text) =>
        text
          .setPlaceholder(t(locale, 'settingAgyModelPlaceholder'))
          .setValue(settings.agyModel)
          .onChange(async (val) => {
            await this.store.updateSettings({ agyModel: val.trim() });
          })
      );

    new Setting(containerEl)
      .setName(t(locale, 'settingAgyTimeoutName'))
      .setDesc(t(locale, 'settingAgyTimeoutDesc'))
      .addText((text) =>
        text
          .setPlaceholder('180')
          .setValue(String(settings.agyTimeoutSec))
          .onChange(async (val) => {
            const parsed = Number.parseInt(val, 10);
            if (!Number.isNaN(parsed) && parsed >= 15) {
              await this.store.updateSettings({ agyTimeoutSec: parsed });
            }
          })
      );
  }

  private renderGeminiSection(containerEl: HTMLElement, locale: Locale): void {
    const settings = this.store.getSettings();
    new Setting(containerEl).setName(t(locale, 'headingGeminiConfig')).setHeading();

    new Setting(containerEl)
      .setName(t(locale, 'settingGeminiKeyName'))
      .setDesc(t(locale, 'settingGeminiKeyDesc'))
      .addText((text) => {
        text.inputEl.type = 'password';
        text
          .setPlaceholder('AIza...')
          .setValue(settings.geminiApiKey)
          .onChange(async (val) => {
            await this.store.updateSettings({ geminiApiKey: val.trim() });
          });
      });

    new Setting(containerEl)
      .setName(t(locale, 'settingGeminiModelName'))
      .setDesc(t(locale, 'settingGeminiModelDesc'))
      .addText((text) =>
        text
          .setPlaceholder('gemini-2.5-flash')
          .setValue(settings.geminiModel)
          .onChange(async (val) => {
            await this.store.updateSettings({
              geminiModel: val.trim() || 'gemini-2.5-flash',
            });
          })
      );

    new Setting(containerEl)
      .setName(t(locale, 'settingGeminiBaseUrlName'))
      .setDesc(t(locale, 'settingGeminiBaseUrlDesc'))
      .addText((text) =>
        text
          .setPlaceholder('https://generativelanguage.googleapis.com')
          .setValue(settings.geminiBaseUrl)
          .onChange(async (val) => {
            await this.store.updateSettings({
              geminiBaseUrl: val.trim() || 'https://generativelanguage.googleapis.com',
            });
          })
      );
  }

  private renderOpenAiSection(containerEl: HTMLElement, locale: Locale): void {
    const settings = this.store.getSettings();
    new Setting(containerEl).setName(t(locale, 'headingOpenaiConfig')).setHeading();

    new Setting(containerEl)
      .setName(t(locale, 'settingOpenaiBaseUrlName'))
      .setDesc(t(locale, 'settingOpenaiBaseUrlDesc'))
      .addText((text) =>
        text
          .setPlaceholder('https://api.openai.com/v1')
          .setValue(settings.openaiBaseUrl)
          .onChange(async (val) => {
            await this.store.updateSettings({
              openaiBaseUrl: val.trim() || 'https://api.openai.com/v1',
            });
          })
      );

    new Setting(containerEl)
      .setName(t(locale, 'settingOpenaiKeyName'))
      .setDesc(t(locale, 'settingOpenaiKeyDesc'))
      .addText((text) => {
        text.inputEl.type = 'password';
        text
          .setPlaceholder('sk-...')
          .setValue(settings.openaiApiKey)
          .onChange(async (val) => {
            await this.store.updateSettings({ openaiApiKey: val.trim() });
          });
      });

    new Setting(containerEl)
      .setName(t(locale, 'settingOpenaiModelName'))
      .setDesc(t(locale, 'settingOpenaiModelDesc'))
      .addText((text) =>
        text
          .setPlaceholder('gpt-4o-mini')
          .setValue(settings.openaiModel)
          .onChange(async (val) => {
            await this.store.updateSettings({
              openaiModel: val.trim() || 'gpt-4o-mini',
            });
          })
      );
  }
}

import { App, Notice, Plugin, PluginSettingTab, Setting } from 'obsidian';
import { ProviderManager } from '../llm/providerManager';
import { ThreadStore } from '../store/threadStore';
import { DEFAULT_SETTINGS, ProviderType } from '../types';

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

    new Setting(containerEl)
      .setName('模型后端')
      .setDesc('选择用于划词答疑的模型接入方式（支持随时切换）。')
      .addDropdown((drop) =>
        drop
          .addOption('agy', 'Google Antigravity CLI (agy)')
          .addOption('gemini', 'Google Gemini API（直连）')
          .addOption('openai', 'OpenAI 兼容 API（OpenAI / DeepSeek / Ollama 等）')
          .setValue(settings.provider)
          .onChange(async (val) => {
            await this.store.updateSettings({ provider: val as ProviderType });
            this.display();
          })
      );

    if (settings.provider === 'agy') {
      this.renderAgySection(containerEl);
    } else if (settings.provider === 'gemini') {
      this.renderGeminiSection(containerEl);
    } else {
      this.renderOpenAiSection(containerEl);
    }

    // Connection test button
    new Setting(containerEl)
      .setName('连接与可用性检测')
      .setDesc('测试当前所选后端是否已正确配置并可通信。')
      .addButton((btn) =>
        btn
          .setButtonText('立即检测')
          .setCta()
          .onClick(async () => {
            btn.setDisabled(true);
            btn.setButtonText('检测中…');
            const res = await this.providerManager.testConnection(this.store.getSettings());
            btn.setDisabled(false);
            btn.setButtonText('立即检测');
            new Notice(res.ok ? `✅ ${res.message}` : `❌ ${res.message}`, 6000);
          })
      );

    new Setting(containerEl).setName('上下文与提示词').setHeading();

    new Setting(containerEl)
      .setName('文档上下文最大字符数')
      .setDesc('超过此长度的笔记会自动保留开头、划词前后大窗口与结尾。默认 60000。')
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
      .setName('「AI 答疑」默认快捷提问词')
      .setDesc('右键选择「AI 答疑（立即解释）」时自动发送的问题模板。')
      .addTextArea((area) => {
        area.inputEl.rows = 2;
        area.inputEl.addClass('agy-qa-settings-textarea');
        area
          .setPlaceholder(DEFAULT_SETTINGS.defaultExplainPrompt)
          .setValue(settings.defaultExplainPrompt)
          .onChange(async (val) => {
            await this.store.updateSettings({
              defaultExplainPrompt: val.trim() || DEFAULT_SETTINGS.defaultExplainPrompt,
            });
          });
      });

    new Setting(containerEl)
      .setName('系统提示词 (System Prompt)')
      .setDesc('指导模型答疑风格与只读约束。')
      .addTextArea((area) => {
        area.inputEl.rows = 4;
        area.inputEl.addClass('agy-qa-settings-textarea');
        area
          .setPlaceholder(DEFAULT_SETTINGS.systemPrompt)
          .setValue(settings.systemPrompt)
          .onChange(async (val) => {
            await this.store.updateSettings({
              systemPrompt: val.trim() || DEFAULT_SETTINGS.systemPrompt,
            });
          });
      });

    new Setting(containerEl).setName('小窗交互').setHeading();

    new Setting(containerEl)
      .setName('记忆小窗位置与大小')
      .setDesc('开启后，拖动或缩放小窗会自动记住位置与尺寸，下次打开直接出现在上次的位置。')
      .addToggle((toggle) =>
        toggle
          .setValue(settings.rememberPopoverPosition)
          .onChange(async (val) => {
            await this.store.updateSettings({ rememberPopoverPosition: val });
          })
      );

    new Setting(containerEl)
      .setName('重置小窗位置')
      .setDesc('清除已记忆的小窗位置和尺寸，恢复为跟随划词附近弹出。')
      .addButton((btn) =>
        btn.setButtonText('立即重置').onClick(async () => {
          await this.store.savePopoverBounds(null);
          new Notice('已重置小窗位置与大小');
        })
      );
  }

  private renderAgySection(containerEl: HTMLElement): void {
    const settings = this.store.getSettings();
    new Setting(containerEl).setName('Antigravity CLI (agy) 配置').setHeading();

    new Setting(containerEl)
      .setName('agy 命令路径')
      .setDesc('默认使用系统 PATH 中的 agy；若未加入 PATH，可填写完整可执行文件路径。')
      .addText((text) =>
        text
          .setPlaceholder('agy')
          .setValue(settings.agyBinaryPath)
          .onChange(async (val) => {
            await this.store.updateSettings({ agyBinaryPath: val.trim() || 'agy' });
          })
      );

    new Setting(containerEl)
      .setName('指定模型（可选）')
      .setDesc('留空则使用 agy 默认模型；也可填写 agy models 中的模型名称。')
      .addText((text) =>
        text
          .setPlaceholder('留空使用默认模型')
          .setValue(settings.agyModel)
          .onChange(async (val) => {
            await this.store.updateSettings({ agyModel: val.trim() });
          })
      );

    new Setting(containerEl)
      .setName('单轮响应超时（秒）')
      .setDesc('默认 180 秒。')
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

  private renderGeminiSection(containerEl: HTMLElement): void {
    const settings = this.store.getSettings();
    new Setting(containerEl).setName('Google Gemini API 配置').setHeading();

    new Setting(containerEl)
      .setName('Gemini API Key')
      .setDesc('从 Google AI Studio 获取的 API Key。')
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
      .setName('Gemini 模型')
      .setDesc('例如 gemini-2.5-flash、gemini-2.5-pro。')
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
      .setName('API Base URL')
      .setDesc('默认 https://generativelanguage.googleapis.com（如有代理可自行修改）。')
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

  private renderOpenAiSection(containerEl: HTMLElement): void {
    const settings = this.store.getSettings();
    new Setting(containerEl).setName('OpenAI 兼容 API 配置').setHeading();

    new Setting(containerEl)
      .setName('Base URL')
      .setDesc('兼容 /chat/completions 的接口地址（如 OpenAI、DeepSeek、Ollama）。')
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
      .setName('API Key')
      .setDesc('本地 Ollama 等无需鉴权的服务可留空。')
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
      .setName('模型名称')
      .setDesc('例如 gpt-4o-mini、deepseek-chat、qwen2.5 等。')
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

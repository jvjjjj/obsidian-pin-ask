import { getLanguage, moment } from 'obsidian';

export type Locale = 'zh' | 'en';
export type LanguageSetting = 'auto' | 'zh' | 'en';

export const DEFAULT_SYSTEM_PROMPTS: Record<Locale, string> = {
  zh: '你是一个专注于阅读理解与深度学习的笔记答疑助手。请结合当前笔记的全文上下文和用户划中的重点段落，用清晰、准确、简洁的中文回答问题（支持 Markdown 和 LaTeX 公式）。注意：你处于纯只读答疑模式，绝对不要调用任何写入文件、修改笔记或执行终端命令的工具，直接输出回答即可。',
  en: "You are a focused reading-comprehension and study assistant for Obsidian notes. Using the full note context and the user's highlighted passage, answer clearly, accurately, and concisely in English (Markdown and LaTeX math supported). Important: you are in strict read-only Q&A mode — never call tools to edit files, modify notes, or run shell commands; simply output your answer.",
};

export const DEFAULT_EXPLAIN_PROMPTS: Record<Locale, string> = {
  zh: '请结合当前文档的全文上下文，清晰准确地解释我划中的这部分内容的含义、背景与关键要点。',
  en: 'Using the full note context, clearly and accurately explain the meaning, background, and key takeaways of the highlighted passage.',
};

export function detectObsidianLocale(): Locale {
  let raw = '';
  try {
    if (typeof getLanguage === 'function') {
      raw = getLanguage() || '';
    }
  } catch {
    // Ignore when getLanguage is unavailable
  }

  if (!raw) {
    try {
      if (typeof moment?.locale === 'function') {
        raw = moment.locale() || '';
      }
    } catch {
      // Ignore when moment is unavailable
    }
  }

  if (!raw && typeof document !== 'undefined') {
    raw = document.documentElement?.lang || '';
  }

  if (!raw && typeof navigator !== 'undefined') {
    raw = navigator.language || '';
  }

  return /^zh/i.test(raw) ? 'zh' : 'en';
}

export function resolveLocale(setting?: LanguageSetting): Locale {
  if (setting === 'zh' || setting === 'en') {
    return setting;
  }
  return detectObsidianLocale();
}

export function getLocale(settings?: { language?: LanguageSetting }): Locale {
  return resolveLocale(settings?.language);
}

export function isBuiltInSystemPrompt(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return (
    trimmed === DEFAULT_SYSTEM_PROMPTS.zh.trim() ||
    trimmed === DEFAULT_SYSTEM_PROMPTS.en.trim()
  );
}

export function isBuiltInExplainPrompt(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return (
    trimmed === DEFAULT_EXPLAIN_PROMPTS.zh.trim() ||
    trimmed === DEFAULT_EXPLAIN_PROMPTS.en.trim()
  );
}

export function getEffectiveSystemPrompt(settings: {
  language?: LanguageSetting;
  systemPrompt: string;
}): string {
  const locale = getLocale(settings);
  if (isBuiltInSystemPrompt(settings.systemPrompt)) {
    return DEFAULT_SYSTEM_PROMPTS[locale];
  }
  return settings.systemPrompt.trim();
}

export function getEffectiveExplainPrompt(settings: {
  language?: LanguageSetting;
  defaultExplainPrompt: string;
}): string {
  const locale = getLocale(settings);
  if (isBuiltInExplainPrompt(settings.defaultExplainPrompt)) {
    return DEFAULT_EXPLAIN_PROMPTS[locale];
  }
  return settings.defaultExplainPrompt.trim();
}

const ZH_TRANSLATIONS = {
  // Menus & commands
  menuCopy: '复制',
  noticeCopiedSelection: '已复制选中内容',
  menuAiExplain: 'AI 立即解释',
  menuAiAsk: 'AI 进一步提问',
  cmdExplainSelection: 'AI 立即解释：解释选中内容（小窗）',
  cmdAskSelection: 'AI 进一步提问（右侧栏）',
  cmdOpenSidebar: '打开划词答疑侧栏',

  // Badges
  badgeAriaWithCount: '查看 AI 答疑（{count} 轮）',
  badgeAriaEmpty: '查看 AI 答疑',
  badgeTitleWithCount: '点击查看 AI 解答（{count} 轮对话）',
  badgeTitleEmpty: '点击打开 AI 答疑',

  // Popover
  popoverNotFound: '未找到对应划词记录',
  popoverMissingThread: '该标记在本地记录中不存在，可能已被删除。',
  popoverEmptyHint: '尚无问答记录，点击下方「继续提问」在侧栏开始对话。',
  popoverPinAria: '固定小窗',
  popoverPinnedTitle: '已固定（点击取消固定，取消后点小窗外空白处自动关闭）',
  popoverUnpinnedTitle: '未固定（点击固定，避免点空白处自动关闭）',
  popoverCloseAria: '关闭',
  popoverResizeTitle: '拖动调整大小',
  popoverGenerating: '生成中…',
  popoverTurns: '{count} 轮',
  popoverThinking: '正在结合全文思考…',
  popoverRoleUser: '提问',
  popoverRoleAssistant: 'AI 解答',
  btnCopyAnswer: '复制回答',
  noticeCopiedAnswer: '已复制回答内容',
  btnQuote: '引用',
  btnClearQuoteAria: '取消引用',
  btnRetry: '重试',
  btnStop: '停止生成',
  btnContinue: '继续提问',
  btnDeletePin: '删除标记',
  btnConfirmDelete: '确认删除？',
  btnAnnotate: '注释',
  noticeAnnotated: '已在原文添加注释标记',
  noticeAnnotatedPending: '已添加注释，回答完成后将显示标记',
  noticeStoppedRemoved: '已停止生成并取消标记',
  noticeIncompleteRemoved: '未生成完整回答，已取消标记',

  // Sidebar
  sidebarTitle: 'Pin Ask 划词答疑',
  providerAgy: 'agy CLI',
  providerGemini: 'Gemini API',
  providerOpenai: 'OpenAI 兼容',
  sidebarEmptyGuide: '在笔记中选中任意文字，右键选择「AI 立即解释」或「AI 进一步提问」即可开始。',
  sidebarQuoteJumpTitle: '点击跳转到原文标记位置',
  sidebarInputPlaceholder: '结合全文继续提问…（Enter 发送，Shift+Enter 换行）',
  sidebarMessagesEmptyHint: '已读取当前文档全文，请输入你想问的问题。',
  sidebarRoleUser: '你',
  sidebarRoleAssistant: 'AI 解答',
  btnSend: '发送',

  // Settings
  settingLanguageName: '界面语言',
  settingLanguageDesc: '自动跟随 Obsidian 语言设置，或手动固定为简体中文 / English。',
  langAuto: '自动（跟随 Obsidian）',
  langZh: '简体中文',
  langEn: 'English',
  settingProviderName: '模型后端',
  settingProviderDesc: '选择用于划词答疑的模型接入方式（支持随时切换）。',
  providerOptionAgy: 'Google Antigravity CLI (agy)',
  providerOptionGemini: 'Google Gemini API（直连）',
  providerOptionOpenai: 'OpenAI 兼容 API（OpenAI / DeepSeek / Ollama 等）',
  settingConnTestName: '连接与可用性检测',
  settingConnTestDesc: '测试当前所选后端是否已正确配置并可通信。',
  btnTestNow: '立即检测',
  btnTesting: '检测中…',
  headingContextPrompts: '上下文与提示词',
  settingMaxDocCharsName: '文档上下文最大字符数',
  settingMaxDocCharsDesc: '超过此长度的笔记会自动保留开头、划词前后大窗口与结尾。默认 60000。',
  settingDefaultExplainName: '「AI 答疑」默认快捷提问词',
  settingDefaultExplainDesc: '右键选择「AI 立即解释」时自动发送的问题模板。',
  settingSystemPromptName: '系统提示词 (System Prompt)',
  settingSystemPromptDesc: '指导模型答疑风格与只读约束。',
  headingPopoverBehavior: '小窗交互',
  headingInteraction: '交互与自定义',
  settingAutoPinName: '自动在原文留下注释标记',
  settingAutoPinDesc:
    '关闭时（默认），划词提问关闭后不在原文留标，需点击「注释」手动留标；开启后回答完成自动留标。',
  settingPopoverPinModeName: '小窗打开时的固定状态',
  settingPopoverPinModeDesc:
    '控制每次打开小窗时的固定行为：记住上次状态、总是固定或总是不固定。',
  popoverPinModeRemember: '记住上次状态',
  popoverPinModePinned: '总是固定',
  popoverPinModeUnpinned: '总是不固定',
  settingHideAutoPromptName: '隐藏「立即解释」模板提问',
  settingHideAutoPromptDesc:
    '开启后在小窗和侧栏中隐藏自动发送的默认解释模板提问，只显示 AI 解答。',
  settingSelectionQuoteName: '问答区左键框选浮出「引用」按钮',
  settingSelectionQuoteDesc:
    '开启后在问答内容中左键框选文字会浮出「引用」按钮；关闭后仍支持自由框选与 Ctrl+C 复制。',
  settingRememberPopoverName: '记忆小窗位置与大小',
  settingRememberPopoverDesc: '开启后，拖动或缩放小窗会自动记住位置与尺寸，下次打开直接出现在上次的位置。',
  settingResetPopoverName: '重置小窗位置',
  settingResetPopoverDesc: '清除已记忆的小窗位置和尺寸，恢复为跟随划词附近弹出。',
  btnResetNow: '立即重置',
  noticeResetPopover: '已重置小窗位置与大小',
  headingAgyConfig: 'Antigravity CLI (agy) 配置',
  settingAgyPathName: 'agy 命令路径',
  settingAgyPathDesc: '默认使用系统 PATH 中的 agy；若未加入 PATH，可填写完整可执行文件路径。',
  settingAgyModelName: '指定模型（可选）',
  settingAgyModelDesc: '留空则使用 agy 默认模型；也可填写 agy models 中的模型名称。',
  settingAgyModelPlaceholder: '留空使用默认模型',
  settingAgyTimeoutName: '单轮响应超时（秒）',
  settingAgyTimeoutDesc: '默认 180 秒。',
  headingGeminiConfig: 'Google Gemini API 配置',
  settingGeminiKeyName: 'Gemini API Key',
  settingGeminiKeyDesc: '从 Google AI Studio 获取的 API Key。',
  settingGeminiModelName: 'Gemini 模型',
  settingGeminiModelDesc: '例如 gemini-2.5-flash、gemini-2.5-pro。',
  settingGeminiBaseUrlName: 'API Base URL',
  settingGeminiBaseUrlDesc: '默认 https://generativelanguage.googleapis.com（如有代理可自行修改）。',
  headingOpenaiConfig: 'OpenAI 兼容 API 配置',
  settingOpenaiBaseUrlName: 'Base URL',
  settingOpenaiBaseUrlDesc: '兼容 /chat/completions 的接口地址（如 OpenAI、DeepSeek、Ollama）。',
  settingOpenaiKeyName: 'API Key',
  settingOpenaiKeyDesc: '本地 Ollama 等无需鉴权的服务可留空。',
  settingOpenaiModelName: '模型名称',
  settingOpenaiModelDesc: '例如 gpt-4o-mini、deepseek-chat、qwen2.5 等。',

  // Context builder
  contextOmitSeparator: '\n\n[...文档较长，已省略部分上下文...]\n\n',
  contextDocTitle: '当前笔记标题：《{title}》',
  contextDocStart: '=== 当前笔记完整上下文 ===',
  contextDocEnd: '=== 上下文结束 ===',
  contextSelectionStart: '=== 用户划中的重点段落 ===',
  contextSelectionEnd: '=== 重点段落结束 ===',
  contextUpdatedNote: '注意：用户更新了笔记《{title}》的内容，以下是最新全文：',
  contextFollowUp: '用户继续提问：{prompt}',
  contextHistoryStart: '=== 之前的问答历史（请在此基础上继续回答） ===',
  contextHistoryEnd: '=== 历史结束 ===',
  contextHistoryUser: '用户',
  contextHistoryAssistant: '助手',
  contextCurrentQuestion: '用户当前问题：{prompt}',

  // Errors & connection tests
  errStopped: '已停止生成。',
  errGenerationFailed: '生成失败',
  errRequestFailed: '请求失败',
  errRequestRejected: '请求被拒绝',
  errNetworkError: '网络请求异常：{detail}',
  errConnectionFailed: '连接失败 ({status}): {detail}',
  errAgyNotFound:
    '未找到 agy 命令（当前配置路径："{path}"）。请确认已安装 Antigravity CLI，或在插件设置中指定 agy 绝对路径，或切换为 Gemini / OpenAI API 模式。',
  errAgyAbnormalStatus: 'agy 返回异常状态：{status}',
  errAgyUnexpectedExit: 'agy 进程意外退出 (code={code})',
  errAgyUnexpectedExitDetail: 'agy 进程意外退出 (code={code}): {detail}',
  errAgyTimeout: 'agy 响应超时（超过 {seconds} 秒）。',
  errAgyTestTimeout: '检测超时（{bin} --help 未在 10 秒内返回）。',
  errAgyTestNotFound:
    '未找到 agy 命令（"{bin}"）。请先安装 Antigravity CLI 或填写完整可执行文件路径，也可以切换为 Gemini / OpenAI API 模式。',
  errAgyTestFailed: '检测失败：{detail}',
  okAgyAvailable: '检测到 agy CLI 可用（路径：{bin}）。',
  errAgyExitCode: 'agy 返回退出码 {code}{detail}',
  errGeminiNoKey: '请先在插件设置中填写 Gemini API Key。',
  errGeminiNoKeyShort: '请先填写 Gemini API Key。',
  okGeminiConnected: 'Gemini API 连接成功（模型：{model}）。',
  okOpenaiConnected: 'OpenAI 兼容接口连接成功（当前模型：{model}）。',
} as const;

export type TranslationKey = keyof typeof ZH_TRANSLATIONS;

const EN_TRANSLATIONS: Record<TranslationKey, string> = {
  // Menus & commands
  menuCopy: 'Copy',
  noticeCopiedSelection: 'Copied selection',
  menuAiExplain: 'AI explain',
  menuAiAsk: 'AI ask follow-up',
  cmdExplainSelection: 'Explain selected text (popover)',
  cmdAskSelection: 'Ask follow-up question (sidebar)',
  cmdOpenSidebar: 'Open Q&A sidebar',

  // Badges
  badgeAriaWithCount: 'View AI Q&A ({count} turns)',
  badgeAriaEmpty: 'View AI Q&A',
  badgeTitleWithCount: 'Click to view AI answer ({count} turns)',
  badgeTitleEmpty: 'Click to open AI Q&A',

  // Popover
  popoverNotFound: 'Highlighted passage not found',
  popoverMissingThread: 'This pin no longer exists in local storage and may have been deleted.',
  popoverEmptyHint: 'No Q&A yet. Click "Ask follow-up" below to start in the sidebar.',
  popoverPinAria: 'Pin popover',
  popoverPinnedTitle: 'Pinned (click to unpin; when unpinned, clicking outside closes the popover)',
  popoverUnpinnedTitle: 'Unpinned (click to pin and keep open when clicking outside)',
  popoverCloseAria: 'Close',
  popoverResizeTitle: 'Drag to resize',
  popoverGenerating: 'Generating…',
  popoverTurns: '{count} turns',
  popoverThinking: 'Thinking with full note context…',
  popoverRoleUser: 'Question',
  popoverRoleAssistant: 'AI answer',
  btnCopyAnswer: 'Copy answer',
  noticeCopiedAnswer: 'Answer copied',
  btnQuote: 'Quote',
  btnClearQuoteAria: 'Remove quote',
  btnRetry: 'Retry',
  btnStop: 'Stop',
  btnContinue: 'Ask follow-up',
  btnDeletePin: 'Delete pin',
  btnConfirmDelete: 'Confirm delete?',
  btnAnnotate: 'Annotate',
  noticeAnnotated: 'Annotation pinned to note',
  noticeAnnotatedPending: 'Annotation saved; badge will appear once complete',
  noticeStoppedRemoved: 'Stopped and removed pin',
  noticeIncompleteRemoved: 'Incomplete answer; pin removed',

  // Sidebar
  sidebarTitle: 'Pin Ask Q&A',
  providerAgy: 'agy CLI',
  providerGemini: 'Gemini API',
  providerOpenai: 'OpenAI compatible',
  sidebarEmptyGuide:
    'Select any text in a note and right-click "AI explain" or "AI ask follow-up" to begin.',
  sidebarQuoteJumpTitle: 'Click to jump to the pinned passage',
  sidebarInputPlaceholder: 'Ask a follow-up with full note context… (Enter to send, Shift+Enter for newline)',
  sidebarMessagesEmptyHint: 'Full note context loaded. Enter your question below.',
  sidebarRoleUser: 'You',
  sidebarRoleAssistant: 'AI answer',
  btnSend: 'Send',

  // Settings
  settingLanguageName: 'Interface language',
  settingLanguageDesc: 'Follow Obsidian language automatically, or force Simplified Chinese / English.',
  langAuto: 'Auto (follow Obsidian)',
  langZh: '简体中文',
  langEn: 'English',
  settingProviderName: 'Model provider',
  settingProviderDesc: 'Choose the AI backend for selection Q&A (switchable anytime).',
  providerOptionAgy: 'Google Antigravity CLI (agy)',
  providerOptionGemini: 'Google Gemini API (direct)',
  providerOptionOpenai: 'OpenAI-compatible API (OpenAI / DeepSeek / Ollama, etc.)',
  settingConnTestName: 'Connection test',
  settingConnTestDesc: 'Verify that the selected backend is configured and reachable.',
  btnTestNow: 'Test now',
  btnTesting: 'Testing…',
  headingContextPrompts: 'Context & prompts',
  settingMaxDocCharsName: 'Max document context characters',
  settingMaxDocCharsDesc:
    'Longer notes keep the beginning, a large window around your selection, and the ending. Default: 60000.',
  settingDefaultExplainName: 'Default quick-explain prompt',
  settingDefaultExplainDesc: 'Prompt sent automatically when choosing "AI explain" from the context menu.',
  settingSystemPromptName: 'System prompt',
  settingSystemPromptDesc: 'Guides answering style and read-only behavior.',
  headingPopoverBehavior: 'Popover behavior',
  headingInteraction: 'Interaction & behavior',
  settingAutoPinName: 'Automatically pin answers to note',
  settingAutoPinDesc:
    'When off (default), closing a Q&A leaves no pin unless you click "Annotate". When on, completed answers pin automatically.',
  settingPopoverPinModeName: 'Popover initial pin state',
  settingPopoverPinModeDesc:
    'Control whether newly opened popovers remember the last pin state, always open pinned, or always open unpinned.',
  popoverPinModeRemember: 'Remember last state',
  popoverPinModePinned: 'Always pinned',
  popoverPinModeUnpinned: 'Always unpinned',
  settingHideAutoPromptName: 'Hide quick-explain prompt card',
  settingHideAutoPromptDesc:
    'Hide the auto-sent quick-explain prompt card in the popover and sidebar, showing only the AI answer.',
  settingSelectionQuoteName: 'Show floating Quote button on selection',
  settingSelectionQuoteDesc:
    'Show a floating Quote button when drag-selecting text in Q&A windows. Turning this off still allows selecting and copying with Ctrl+C.',
  settingRememberPopoverName: 'Remember popover position and size',
  settingRememberPopoverDesc:
    'Save position and dimensions after dragging or resizing so the popover reopens in the same place.',
  settingResetPopoverName: 'Reset popover position',
  settingResetPopoverDesc: 'Clear saved popover bounds and reopen near the highlighted text.',
  btnResetNow: 'Reset now',
  noticeResetPopover: 'Popover position and size reset',
  headingAgyConfig: 'Antigravity CLI (agy) configuration',
  settingAgyPathName: 'agy command path',
  settingAgyPathDesc: 'Uses agy on PATH by default, or enter the full executable path.',
  settingAgyModelName: 'Model override (optional)',
  settingAgyModelDesc: 'Leave blank for the default agy model, or specify a model from agy models.',
  settingAgyModelPlaceholder: 'Leave blank for default model',
  settingAgyTimeoutName: 'Turn timeout (seconds)',
  settingAgyTimeoutDesc: 'Default: 180 seconds.',
  headingGeminiConfig: 'Google Gemini API configuration',
  settingGeminiKeyName: 'Gemini API key',
  settingGeminiKeyDesc: 'API key from Google AI Studio.',
  settingGeminiModelName: 'Gemini model',
  settingGeminiModelDesc: 'For example: gemini-2.5-flash, gemini-2.5-pro.',
  settingGeminiBaseUrlName: 'API base URL',
  settingGeminiBaseUrlDesc: 'Default: https://generativelanguage.googleapis.com (customize if using a proxy).',
  headingOpenaiConfig: 'OpenAI-compatible API configuration',
  settingOpenaiBaseUrlName: 'Base URL',
  settingOpenaiBaseUrlDesc: 'Endpoint compatible with /chat/completions (OpenAI, DeepSeek, Ollama, etc.).',
  settingOpenaiKeyName: 'API key',
  settingOpenaiKeyDesc: 'Optional for local servers such as Ollama.',
  settingOpenaiModelName: 'Model name',
  settingOpenaiModelDesc: 'For example: gpt-4o-mini, deepseek-chat, qwen2.5.',

  // Context builder
  contextOmitSeparator: '\n\n[...Note is long; middle context omitted...]\n\n',
  contextDocTitle: 'Current note title: "{title}"',
  contextDocStart: '=== Full Note Context ===',
  contextDocEnd: '=== End of Context ===',
  contextSelectionStart: '=== Highlighted Passage ===',
  contextSelectionEnd: '=== End of Highlighted Passage ===',
  contextUpdatedNote: 'Note: the user updated "{title}". Latest full content:',
  contextFollowUp: 'User follow-up question: {prompt}',
  contextHistoryStart: '=== Prior Q&A History (continue from here) ===',
  contextHistoryEnd: '=== End of History ===',
  contextHistoryUser: 'User',
  contextHistoryAssistant: 'Assistant',
  contextCurrentQuestion: 'Current user question: {prompt}',

  // Errors & connection tests
  errStopped: 'Generation stopped.',
  errGenerationFailed: 'Generation failed',
  errRequestFailed: 'Request failed',
  errRequestRejected: 'Request rejected',
  errNetworkError: 'Network error: {detail}',
  errConnectionFailed: 'Connection failed ({status}): {detail}',
  errAgyNotFound:
    'agy command not found (configured path: "{path}"). Install Antigravity CLI, set the full path to agy in settings, or switch to Gemini / OpenAI API.',
  errAgyAbnormalStatus: 'agy returned abnormal status: {status}',
  errAgyUnexpectedExit: 'agy process exited unexpectedly (code={code})',
  errAgyUnexpectedExitDetail: 'agy process exited unexpectedly (code={code}): {detail}',
  errAgyTimeout: 'agy response timed out after {seconds} seconds.',
  errAgyTestTimeout: 'Test timed out ({bin} --help did not exit within 10s).',
  errAgyTestNotFound:
    'agy command not found ("{bin}"). Install Antigravity CLI, enter the full executable path, or switch to Gemini / OpenAI API.',
  errAgyTestFailed: 'Test failed: {detail}',
  okAgyAvailable: 'agy CLI is available ({bin}).',
  errAgyExitCode: 'agy exited with code {code}{detail}',
  errGeminiNoKey: 'Please enter your Gemini API key in plugin settings first.',
  errGeminiNoKeyShort: 'Please enter your Gemini API key first.',
  okGeminiConnected: 'Gemini API connected (model: {model}).',
  okOpenaiConnected: 'OpenAI-compatible API connected (model: {model}).',
};

export const TRANSLATIONS: Record<Locale, Record<TranslationKey, string>> = {
  zh: ZH_TRANSLATIONS,
  en: EN_TRANSLATIONS,
};

export function t(
  locale: Locale,
  key: TranslationKey,
  params?: Record<string, string | number>
): string {
  const dict = TRANSLATIONS[locale] ?? TRANSLATIONS.en;
  let text = dict[key] ?? TRANSLATIONS.en[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }
  return text;
}

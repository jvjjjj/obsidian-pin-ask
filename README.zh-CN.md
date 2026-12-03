# Pin Ask

[English](./README.md) | 简体中文

> 划词即问、全文上下文理解、原文零污染留标：在任意笔记中划词即可弹出可拖动小窗即时解释或进入右侧栏多轮追问，并在原文留下可回看的轻量化气泡标记。

---

## 运行环境要求

- **Obsidian `1.13.0` 及以上版本**（仅桌面端；使用 Obsidian 原生 `getLanguage()` 语言检测与声明式设置搜索接口）。

---

## 核心特性

- **原文零修改的外置锚点**
  - 绝不向 `.md` 原文写入 `==...==` 或 HTML 注释。所有锚点均以 W3C 风格上下文指纹（`exact` + `prefix` + `suffix` + `offset` + `line`）外置保存在插件目录的 `data.json` 中。
  - 完整支持**实时预览（Live Preview）**与**阅读视图（Reading View）**，支持**跨段落**、标题、列表、加粗与链接等选区。
  - 在同一位置重复划词会自动复用已有标记，不会产生重复气泡。
  - 初次解释尚未生成完成时点击「停止生成」或关闭小窗，会自动清理临时标记。

- **可拖动、可缩放、可固定的解释小窗（`AI 立即解释`）**
  - 右键选中文字 → **AI 立即解释**，在选区附近弹出小窗并结合当前笔记全文实时流式输出（自动隐藏内置的模板提问卡片）。
  - **流式输出时自由滚动**：生成过程中可随时上下翻阅，不会抢占滚动位置。
  - 支持按住标题栏拖动、右下角缩放，并可记忆小窗位置与尺寸。
  - 默认固定打开，方便对照原文阅读；点击图钉图标取消固定后，点击小窗外空白区域自动关闭。

- **右侧栏多轮追问（`AI 进一步提问`）**
  - 右键选中文字 → **AI 进一步提问**（或在任意小窗中点击 **继续提问**）即可在右侧栏基于全文进行多轮对话。
  - 针对超长笔记自动采用三窗口智能截断（`maxDocChars`，默认 `60,000` 字符）。
  - 支持切换当前笔记下的所有问答标记，点击顶部引用卡片可跳回原文对应行。
  - **原地重试**：在失败或已停止的回答卡片上点击 **重试**，会原地覆盖重新生成，并自动合并清理同一条提问下堆积的重复失败卡片。

- **问答区自由框选、复制与引用**
  - 小窗与右侧栏的问答内容均支持自由框选，使用 `Ctrl+C`（或 `Cmd+C`）即可直接复制。
  - 使用**鼠标左键框选**问答内容后，选区附近会浮出 **引用** 按钮；点击后会在右侧栏输入框上方挂载可点 `×` 取消的引用预览条（在小窗点击会自动切换至右侧栏），发送时自动以 Markdown 引用块（`> ...`）附带在提问前。

- **三种 AI 后端支持**
  - **Google Antigravity CLI (`agy`)**：以无头 `agy --input-format stream-json --output-format stream-json` 模式运行，支持按对话持久化进程与 `--conversation` 会话恢复（桌面端）。
  - **Google Gemini API**：通过 `streamGenerateContent` 直连流式 SSE。
  - **OpenAI 兼容 API**：支持 OpenAI、DeepSeek、OpenRouter、Ollama 及任意 `/v1/chat/completions` 接口。

- **中英文界面自动切换**
  - 自动跟随 Obsidian 当前语言（`getLanguage()`）切换右键菜单、命令面板、小窗、侧栏、设置页、提示消息及内置默认提示词；也可在 **设置 → Pin Ask → 界面语言** 中手动固定为简体中文或 English。

各版本详细更新说明请见 [CHANGELOG.md](./CHANGELOG.md)。

---

## 安装方式

### 方式一：Obsidian 社区插件市场（审核中）
通过审核后，可在 **设置 → 第三方插件 → 浏览** 中搜索 **Pin Ask** 安装。

### 方式二：通过 BRAT 安装
1. 在 Obsidian 中安装 **BRAT** 插件。
2. 打开 BRAT 设置 → **Add Beta plugin** → 填入 `https://github.com/jvjjjj/obsidian-pin-ask`。
3. 在 **设置 → 第三方插件** 中启用 **Pin Ask**。

### 方式三：手动安装
1. 前往 [GitHub Releases 最新版本](https://github.com/jvjjjj/obsidian-pin-ask/releases/latest) 下载 `main.js`、`manifest.json` 和 `styles.css`。
2. 在 `<你的仓库>/.obsidian/plugins/pin-ask/` 目录下放入上述三个文件。
3. 重载 Obsidian，并在 **设置 → 第三方插件** 中启用 **Pin Ask**。

---

## 使用方法

1. **配置模型后端**（**设置 → Pin Ask**）：
   - **Antigravity CLI (`agy`)**：
     1. 确保已安装 `agy`（已加入 `PATH` 或在设置中填写可执行文件完整路径）。
     2. 首次使用需先在本地终端完成登录：直接运行无参数的 `agy`，按提示完成浏览器登录，之后可运行 `agy usage` 验证登录状态。
     3. 在插件设置中点击 **立即检测**。
   - **Gemini API / OpenAI 兼容 API**：选择对应后端，填写 API Key / Base URL / 模型名称后点击 **立即检测**。
2. **划词立即解释**：在实时预览或阅读视图中选中任意词句或跨段落内容 → 右键 → **AI 立即解释**（阅读视图已将 **复制** 合并进同一菜单，避免遮挡）。
3. **继续追问与引用**：在小窗点击 **继续提问**（或右键 → **AI 进一步提问**）进入右侧栏追问；在问答内容中左键框选任意片段并点击浮出的 **引用**，即可针对该片段进一步提问。
4. **随时回看**：点击原文标记旁的气泡徽标（`💬 1`）即可随时重新打开对应的问答小窗。

---

## 网络请求与隐私说明

- **零遥测**：本插件不收集任何统计、追踪或崩溃报告，也不会加载任何远程可执行代码。
- **本地存储**：所有问答记录、锚点指纹与插件配置均仅保存在你本地仓库的 `.obsidian/plugins/pin-ask/data.json` 中。
- **外部请求**：仅在你主动触发解释或提问时，才会将当前笔记上下文与你的划词/提问内容发送至你配置的后端：
  - 本地 `agy` CLI 子进程（`agy`）、
  - Google Gemini API（`generativelanguage.googleapis.com` 或你自定义的 Base URL），或
  - 你自定义的 OpenAI 兼容 API 地址。

---

## 本地开发

```bash
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
```

若希望打包后自动同步 `main.js`、`manifest.json` 和 `styles.css` 到本地测试 Vault，可在环境变量或本地 `.env` 文件中设置 `OBSIDIAN_PLUGIN_OUT`：

```env
OBSIDIAN_PLUGIN_OUT=/path/to/YourVault/.obsidian/plugins/pin-ask
```

---

## 开源协议

[MIT](./LICENSE) © 2026 jvjjjj

# Pin Ask

> Highlight any text in your notes to get full-note AI explanations in a draggable popover or multi-turn sidebar chat — with zero-pollution inline pins.
>
> 划词即问、全文上下文理解、原文零污染留标：支持在任意笔记中划词弹出可拖动小窗即时解释或进入右侧栏多轮追问，并在原文留下可回看的轻量化气泡标记。

---

## Features

- **Zero-Pollution External Anchors (原文零修改)**
  - Never modifies your `.md` files with `==...==` or HTML comments. Anchors are stored externally using W3C-style context fingerprints (`exact` + `prefix` + `suffix` + `offset` + `line`) in the plugin's `data.json`.
  - Works seamlessly across both **Live Preview** and **Reading View**, including **cross-paragraph**, heading, list, bold, and link selections.
  - Re-selecting the same text at the same location automatically reuses the existing pin instead of creating duplicate badges.
  - Canceling or stopping an unfinished initial explanation automatically cleans up the temporary pin.

- **Draggable, Resizable & Pinnable Popover (`AI 立即解释`)**
  - Right-click selected text → **AI 立即解释** opens a floating popover next to your selection and streams the answer live using the full note as context.
  - **Free scrolling while streaming**: read from the top or scroll up/down at any time without scroll hijacking.
  - Drag by the header, resize from the bottom-right corner, and optionally remember the popover's position and size across restarts.
  - Pinned by default so you can read and scroll your note alongside the popover; click the pin icon to unpin (auto-closes on outside click).

- **Multi-Turn Sidebar Chat (`AI 进一步提问`)**
  - Right-click selected text → **AI 进一步提问** (or click **继续提问** inside any popover) opens the right sidebar for multi-turn follow-up conversations with full current-note context.
  - Smart 3-window context truncation for long notes (`maxDocChars`, default `60,000` chars).
  - Switch between all pins in the current note or click the quote card to jump back to the exact line.

- **Three AI Backends**
  - **Google Antigravity CLI (`agy`)**: Runs headless `agy --input-format stream-json --output-format stream-json` with persistent per-thread processes and `--conversation` session resume (desktop).
  - **Google Gemini API**: Direct streaming SSE via `streamGenerateContent`.
  - **OpenAI-Compatible API**: Works with OpenAI, DeepSeek, OpenRouter, Ollama, and any `/v1/chat/completions` endpoint.

- **Automatic Bilingual UI (中 / EN)**
  - Automatically follows Obsidian's display language (Simplified Chinese or English) for menus, popovers, sidebar, settings, notices, and built-in default prompts, or can be manually overridden in **Settings → Pin Ask → Interface language**.

---

## Installation

### Option 1: Obsidian Community Plugins (Pending Directory Review)
Once approved in the Obsidian Community Directory, search for **Pin Ask** in **Settings → Community plugins → Browse**.

### Option 2: BRAT (Beta Reviewers Auto-update Tool)
1. Install the **BRAT** plugin in Obsidian.
2. Open BRAT settings → **Add Beta plugin** → enter `https://github.com/jvjjjj/obsidian-pin-ask`.
3. Enable **Pin Ask** in **Settings → Community plugins**.

### Option 3: Manual Installation
1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest GitHub Release](https://github.com/jvjjjj/obsidian-pin-ask/releases/latest).
2. Create `<YourVault>/.obsidian/plugins/pin-ask/` and place those three files inside it.
3. Reload Obsidian and enable **Pin Ask** under **Settings → Community plugins**.

---

## Usage

1. **Configure a backend** in **Settings → Pin Ask**:
   - **Antigravity CLI (`agy`)**: Ensure `agy` is installed and authenticated (`agy` command in `PATH`, or specify its full executable path), then click **立即检测**.
   - **Gemini API / OpenAI-compatible API**: Select your provider, enter your API key / base URL / model name, and click **立即检测**.
2. **Explain in place**: Select any word, sentence, or multi-paragraph passage in Live Preview or Reading View → Right-click → **AI 立即解释** (in Reading View, **复制** is integrated into the same menu to prevent overlap).
3. **Follow up**: Click **继续提问** in the popover (or right-click → **AI 进一步提问**) to continue in the right sidebar.
4. **Revisit anytime**: Click the subtle inline badge (`💬 1`) next to any marked passage to reopen the saved Q&A popover.

---

## Network Usage & Privacy Disclosure

- **Zero telemetry**: Pin Ask does not collect analytics, tracking data, or crash reports, and never loads remote executable code.
- **Local storage**: All Q&A threads, anchor fingerprints, and plugin settings are stored locally inside your vault at `.obsidian/plugins/pin-ask/data.json`.
- **Outbound requests**: Note content and your selected excerpt/questions are sent **only** when you explicitly trigger an explanation or question, and **only** to the backend you configured:
  - Local `agy` CLI subprocess (`agy`),
  - Google Gemini API (`generativelanguage.googleapis.com` or your configured base URL), or
  - Your configured OpenAI-compatible API endpoint.

---

## Development

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

To automatically copy `main.js`, `manifest.json`, and `styles.css` into a local test vault after building, set `OBSIDIAN_PLUGIN_OUT` in your environment or a local `.env` file:

```env
OBSIDIAN_PLUGIN_OUT=/path/to/YourVault/.obsidian/plugins/pin-ask
```

---

## License

[MIT](./LICENSE) © 2026 jvjjjj

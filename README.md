# Pin Ask

English | [简体中文](./README.zh-CN.md)

> Highlight any text in your notes to get full-note AI explanations in a draggable popover or multi-turn sidebar chat — with zero-pollution inline pins.

---

## Requirements

- **Obsidian `1.13.0` or later** (Desktop only; uses Obsidian's native `getLanguage()` and declarative settings search API).

---

## Features

- **Zero-Pollution External Anchors & Opt-In Pinning**
  - Never modifies your `.md` files with `==...==` or HTML comments. Anchors are stored externally using W3C-style context fingerprints (`exact` + `prefix` + `suffix` + `offset` + `line`) in the plugin's `data.json`.
  - Works seamlessly across both **Live Preview** and **Reading View**, including **cross-paragraph**, heading, list, bold, and link selections.
  - **Clean by default**: Closing a quick explanation or sidebar Q&A leaves **no** inline badge on your note unless you click **Annotate** (clicking **Annotate** in the popover saves the pin and closes the popover; in the sidebar it saves the pin and keeps the chat open). Prefer auto-pinning? Enable **Automatically pin answers to note** in settings.
  - Re-selecting the same text at a pinned location automatically reuses the existing pin instead of creating duplicate badges.

- **Draggable, Resizable & Pinnable Popover (`AI explain`)**
  - Right-click selected text → **AI explain** opens a floating popover next to your selection and streams the answer live using the full note as context (the boilerplate quick-explain prompt card is hidden automatically).
  - **Free scrolling while streaming**: read from the top or scroll up/down at any time without scroll hijacking.
  - Drag by the header, resize from the bottom-right corner, and optionally remember the popover's position and size across restarts.
  - Remembers your last popover pin state by default (or choose **Remember last state** / **Always pinned** / **Always unpinned** in settings); when unpinned, clicking outside closes the popover automatically.

- **Multi-Turn Sidebar Chat (`AI ask follow-up`)**
  - Right-click selected text → **AI ask follow-up** (or click **Ask follow-up** inside any popover) opens the right sidebar for multi-turn follow-up conversations with full current-note context.
  - Smart 3-window context truncation for long notes (`maxDocChars`, default `60,000` chars).
  - Switch between all pins in the current note or click the quote card to jump back to the exact line.
  - **In-place Retry**: clicking **Retry** on any failed or stopped answer overwrites that card in place and automatically collapses any stacked duplicate error cards under the same question.

- **Q&A Text Selection, Copy & Quoting**
  - Freely select any text inside the popover or sidebar Q&A messages and press `Ctrl+C` (or `Cmd+C`) to copy.
  - Drag-selecting with the **left mouse button** reveals a floating **Quote** button near your selection; clicking it attaches a removable quote preview chip above the sidebar input (switching from the popover automatically) and prepends a Markdown blockquote when you send your follow-up question.

- **Three AI Backends**
  - **Google Antigravity CLI (`agy`)**: Runs headless `agy --input-format stream-json --output-format stream-json` with persistent per-thread processes and `--conversation` session resume (desktop).
  - **Google Gemini API**: Direct streaming SSE via `streamGenerateContent`.
  - **OpenAI-Compatible API**: Works with OpenAI, DeepSeek, OpenRouter, Ollama, and any `/v1/chat/completions` endpoint.

- **Automatic Bilingual UI (English / 简体中文)**
  - Automatically follows Obsidian's display language (`getLanguage()`) for menus, popovers, sidebar, settings, notices, and built-in default prompts, or can be manually overridden in **Settings → Pin Ask → Interface language**.

- **Customizable Interaction & Behavior Settings**
  - Under **Settings → Pin Ask → Interaction & behavior**, customize **Automatically pin answers to note**, **Popover initial pin state** (`Remember last state` / `Always pinned` / `Always unpinned`), **Remember popover position and size** (with **Reset now**), **Hide quick-explain prompt card**, and **Show floating Quote button on selection**.

See [CHANGELOG.md](./CHANGELOG.md) for full release notes across versions.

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
   - **Antigravity CLI (`agy`)**:
     1. Ensure `agy` is installed (`agy` in `PATH`, or enter its full executable path in settings).
     2. Sign in from your terminal first: run `agy` with no arguments, complete the browser sign-in prompt, then verify with `agy usage`.
     3. Click **Test now** in plugin settings.
   - **Gemini API / OpenAI-compatible API**: Select your provider, enter your API key / base URL / model name, and click **Test now**.
2. **Explain in place**: Select any word, sentence, or multi-paragraph passage in Live Preview or Reading View → Right-click → **AI explain** (in Reading View, **Copy** is integrated into the same menu to prevent overlap).
3. **Follow up & Quote**: Click **Ask follow-up** in the popover (or right-click → **AI ask follow-up**) to continue in the right sidebar, or left-drag any text inside a Q&A answer and click **Quote** to ask about a specific excerpt.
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
pnpm install --frozen-lockfile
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

# Changelog

All notable changes to **Pin Ask** are documented in this file.

## [0.1.8] - 2026-12-03

### Added
- **Remember popover pin state**: Toggling the pin button inside the floating popover is now remembered across opens and restarts.
- **Popover initial pin state setting**: Unified setting under **Interaction & behavior** (`交互与自定义`) with three options: **Remember last state** (`记住上次状态`, default), **Always pinned** (`总是固定`), or **Always unpinned** (`总是不固定`).

## [0.1.7] - 2026-12-03

### Fixed
- Removed duplicate native browser `title` tooltips on the inline annotation badge and UI controls, keeping only Obsidian's native dark `aria-label` tooltip.

## [0.1.6] - 2026-12-03

### Added
- **Manual annotation pinning by default & `Annotate` (`注释`) button**: Quick explanations and sidebar Q&A sessions no longer leave inline badges on your note by default. Click **Annotate** (`注释`) in the popover (which saves the pin and closes the popover) or in the sidebar (which saves the pin and switches the button to **Delete pin** / `删除标记`). Closing, switching away, or restarting discards unpinned temporary threads automatically.
- **Customizable interaction settings**: Added toggles under **Interaction & behavior** (`交互与自定义`) in **Settings → Pin Ask** for:
  - **Automatically pin answers to note** (`自动在原文留下注释标记`, default `false`)
  - **Pin popover by default** (`打开小窗时默认固定`, default `true`)
  - **Hide quick-explain prompt card** (`隐藏「立即解释」模板提问`, default `true`)
  - **Show floating Quote button on selection** (`问答区左键框选浮出「引用」按钮`, default `true`)

## [0.1.5] - 2026-12-03

### Added
- **Q&A text selection, copy & quoting**: Enabled free text selection and `Ctrl+C` / `Cmd+C` copying inside both the floating popover and sidebar Q&A messages.
- **Left-drag Quote button & preview chip**: Selecting text with the left mouse button in the popover or sidebar shows a floating **Quote** (`引用`) button; clicking it attaches a removable quote preview chip above the sidebar composer (opening the sidebar automatically when clicked from the popover) and prepends a Markdown blockquote (`> ...`) on send.

### Fixed
- **In-place Retry**: Clicking **Retry** (`重试`) on a failed or stopped answer now regenerates in place instead of appending a new card at the bottom, and automatically collapses any stacked duplicate failed/incomplete assistant cards under the same question.

## [0.1.4] - 2026-12-02

### Changed
- Replaced `localStorage.getItem('language')` with Obsidian's native `getLanguage()` API in `src/i18n.ts`.
- Migrated `QaSettingTab` to Obsidian `1.13.0+` declarative settings (`getSettingDefinitions()`, `getControlValue()`, `setControlValue()`) so plugin settings appear in Obsidian's global settings search.
- Updated `minAppVersion` in `manifest.json` and `versions.json` to `1.13.0`.

## [0.1.3] - 2026-12-02

### Fixed
- Regenerated `pnpm-lock.yaml` to remove stale `builtin-modules` entries and fixed `pnpm-workspace.yaml` (`allowBuilds.esbuild: true`).
- Enforced `pnpm install --frozen-lockfile` in `.github/workflows/release.yml` so CI and Obsidian Community Review stay aligned.

## [0.1.2] - 2026-12-02

### Added
- **Automatic bilingual UI (English / 简体中文)**: Automatically follows Obsidian's display language or can be manually overridden via **Interface language** in settings.
- Bilingual built-in default prompts (`systemPrompt`, `defaultExplainPrompt`) and context framing, with automatic hiding of both Chinese and English built-in quick-explain prompts in history.

## [0.1.1] - 2026-12-02

### Fixed
- Resolved Obsidian Community Review checks: bumped `minAppVersion` to `1.7.2`, replaced `fetch()` with Node `http`/`https` streaming and Obsidian `requestUrl`, replaced inline style assignments with `setCssStyles` / CSS classes, standardized `window.*` timers, `createEl` / `createDiv` / `createSpan`, `.instanceOf(Element)`, and removed `builtin-modules` and `!important` CSS rules.
- Added GitHub Actions release workflow with `actions/attest-build-provenance@v2` build provenance attestations.

## [0.1.0] - 2026-12-02

### Added
- Initial release of **Pin Ask**: zero-pollution external W3C-style anchors, Live Preview & Reading View support (including cross-paragraph selections), draggable/resizable/pinnable Q&A popover, multi-turn sidebar chat with 3-window context truncation, and support for `agy` CLI, Google Gemini API, and OpenAI-compatible APIs.

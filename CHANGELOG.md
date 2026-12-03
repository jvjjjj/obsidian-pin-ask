# Changelog

All notable changes to **Pin Ask** are documented in this file.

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

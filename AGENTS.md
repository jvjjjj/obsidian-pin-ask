# Repository Guidelines for Agents

When making any changes to this repository, follow these standing rules before finishing:

1. **Update `CHANGELOG.md` & Release Notes**:
   - Document every user-facing change, fix, or release under a version heading in [CHANGELOG.md](./CHANGELOG.md).
   - When publishing a GitHub Release (or updating an existing one), ensure the release notes match `CHANGELOG.md`.

2. **Keep Bilingual READMEs Conflict-Free & In Sync**:
   - Maintain **both** [README.md](./README.md) (English, default) and [README.zh-CN.md](./README.zh-CN.md) (Simplified Chinese).
   - Check both files against every code/UI/requirement change (e.g. `minAppVersion`, menu/button labels, settings options, backend setup) so there are zero contradictions or stale descriptions.

3. **Pre-Commit Verification & Obsidian Compliance**:
   - Run `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, and `pnpm build`.
   - Ensure no `ObsidianReviewBot` violations are introduced (no `localStorage`, `fetch()`, `innerHTML`, `document.createElement`, `instanceof Element`, bare `setTimeout`/`clearTimeout`/`requestAnimationFrame`, `.style.*` assignments, or `!important`).

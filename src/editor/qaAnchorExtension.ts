import { RangeSetBuilder, StateEffect } from '@codemirror/state';
import {
  Decoration,
  DecorationSet,
  EditorView,
  ViewPlugin,
  ViewUpdate,
  WidgetType,
} from '@codemirror/view';
import { App, MarkdownView, editorInfoField, editorLivePreviewField, setIcon } from 'obsidian';
import { Locale, detectObsidianLocale, getLocale, t } from '../i18n';
import { ThreadStore } from '../store/threadStore';
import { countCompletedTurns, shouldShowThreadBadge } from '../types';
import { resolveAnchorInText } from '../utils/anchorUtils';
import { syncReadingViewDecorations } from './readingViewProcessor';

export const refreshQaDecorationsEffect = StateEffect.define<null>();

export type BadgeClickHandler = (threadId: string, anchorEl: HTMLElement) => void;

class QaBadgeWidget extends WidgetType {
  constructor(
    private readonly threadId: string,
    private readonly messageCount: number,
    private readonly locale: Locale,
    private readonly onClick: BadgeClickHandler
  ) {
    super();
  }

  eq(other: QaBadgeWidget): boolean {
    return (
      this.threadId === other.threadId &&
      this.messageCount === other.messageCount &&
      this.locale === other.locale
    );
  }

  toDOM(): HTMLElement {
    return createBadgeButton(this.threadId, this.messageCount, this.onClick, this.locale);
  }

  ignoreEvent(): boolean {
    return true;
  }
}

export function createBadgeButton(
  threadId: string,
  completedTurns: number,
  onClick: BadgeClickHandler,
  locale: Locale = detectObsidianLocale()
): HTMLButtonElement {
  const btn = createEl('button', {
    cls: 'agy-qa-badge',
    attr: { type: 'button', 'data-qa-id': threadId },
  });
  updateBadgeButtonCount(btn, completedTurns, locale);

  btn.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });

  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    onClick(threadId, btn);
  });

  return btn;
}

export function updateBadgeButtonCount(
  btn: HTMLButtonElement,
  completedTurns: number,
  locale: Locale = detectObsidianLocale()
): void {
  const turns = Math.max(0, completedTurns);
  btn.setAttribute(
    'aria-label',
    turns > 0
      ? t(locale, 'badgeAriaWithCount', { count: turns })
      : t(locale, 'badgeAriaEmpty')
  );
  btn.title =
    turns > 0
      ? t(locale, 'badgeTitleWithCount', { count: turns })
      : t(locale, 'badgeTitleEmpty');

  let iconSpan = btn.querySelector<HTMLElement>('.agy-qa-badge-icon');
  if (!iconSpan) {
    iconSpan = btn.createSpan({ cls: 'agy-qa-badge-icon' });
    setIcon(iconSpan, 'message-square');
  }

  let countSpan = btn.querySelector<HTMLElement>('.agy-qa-badge-count');
  if (turns > 0) {
    if (!countSpan) {
      countSpan = btn.createSpan({ cls: 'agy-qa-badge-count' });
    }
    countSpan.textContent = String(turns);
  } else if (countSpan) {
    countSpan.remove();
  }
}

interface PendingDecoration {
  from: number;
  to: number;
  side: number;
  deco: Decoration;
}

export function createQaAnchorExtension(
  store: ThreadStore,
  onClickBadge: BadgeClickHandler
) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = this.buildDecorations(view);
      }

      update(update: ViewUpdate) {
        const hasRefresh = update.transactions.some((tr) =>
          tr.effects.some((e) => e.is(refreshQaDecorationsEffect))
        );
        if (update.docChanged || update.viewportChanged || hasRefresh) {
          this.decorations = this.buildDecorations(update.view);
        }
      }

      buildDecorations(view: EditorView): DecorationSet {
        if (!view.state.field(editorLivePreviewField, false)) {
          return Decoration.none;
        }

        const fileInfo = view.state.field(editorInfoField, false);
        const filePath = fileInfo?.file?.path;
        if (!filePath) {
          return Decoration.none;
        }

        const threads = store
          .listThreadsByFile(filePath)
          .filter((t) => shouldShowThreadBadge(t));
        if (threads.length === 0) {
          return Decoration.none;
        }

        const docText = view.state.doc.toString();
        const docLen = view.state.doc.length;
        const locale = getLocale(store.getSettings());
        const items: PendingDecoration[] = [];

        for (const thread of threads) {
          const resolved = resolveAnchorInText(docText, thread.anchor);
          if (!resolved) continue;

          const start = Math.max(0, Math.min(resolved.start, docLen));
          const end = Math.max(start, Math.min(resolved.end, docLen));
          if (start >= end) continue;

          items.push({
            from: start,
            to: end,
            side: 0,
            deco: Decoration.mark({
              class: 'agy-qa-anchor-text',
              attributes: { 'data-qa-id': thread.id },
            }),
          });

          items.push({
            from: end,
            to: end,
            side: 1,
            deco: Decoration.widget({
              widget: new QaBadgeWidget(
                thread.id,
                countCompletedTurns(thread),
                locale,
                onClickBadge
              ),
              side: 1,
            }),
          });
        }

        if (items.length === 0) {
          return Decoration.none;
        }

        items.sort((a, b) => a.from - b.from || a.side - b.side || a.to - b.to);

        const builder = new RangeSetBuilder<Decoration>();
        for (const item of items) {
          builder.add(item.from, item.to, item.deco);
        }
        return builder.finish();
      }
    },
    {
      decorations: (v) => v.decorations,
    }
  );
}

export function refreshAllMarkdownEditors(
  app: App,
  store: ThreadStore,
  onClickBadge: BadgeClickHandler
): void {
  const leaves = app.workspace.getLeavesOfType('markdown');
  for (const leaf of leaves) {
    const view = leaf.view;
    if (view instanceof MarkdownView) {
      const cm = (view.editor as unknown as { cm?: EditorView }).cm;
      if (cm) {
        cm.dispatch({
          effects: refreshQaDecorationsEffect.of(null),
        });
      }
    }
  }
  // Update Reading View DOM in-place without triggering previewMode.rerender(true)
  syncReadingViewDecorations(app, store, onClickBadge);
}

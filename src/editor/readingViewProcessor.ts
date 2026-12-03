import {
  App,
  MarkdownPostProcessorContext,
  MarkdownView,
  Menu,
  Notice,
  Plugin,
} from 'obsidian';
import { Locale, detectObsidianLocale, getLocale, t } from '../i18n';
import { ThreadStore } from '../store/threadStore';
import {
  QaAnchor,
  QaThread,
  countCompletedTurns,
  shouldShowThreadBadge,
} from '../types';
import {
  computeQuickHash,
  extractAnchorSegment,
  resolveAnchorInText,
  resolveThreadTargetLine,
  scoreAnchorInText,
} from '../utils/anchorUtils';
import {
  BadgeClickHandler,
  createBadgeButton,
  updateBadgeButtonCount,
} from './qaAnchorExtension';

interface TextNodeSlice {
  node: Text;
  start: number;
  end: number;
}

const sectionLineCache = new Map<string, Map<string, number | null>>();

function unwrapAnchorSpan(span: HTMLElement): void {
  const parent = span.parentNode;
  if (!parent) return;
  while (span.firstChild) {
    parent.insertBefore(span.firstChild, span);
  }
  parent.removeChild(span);
  parent.normalize();
}

export function removeReadingViewAnchorDom(threadId: string): void {
  const badges = Array.from(
    document.querySelectorAll<HTMLElement>(`.agy-qa-badge[data-qa-id="${threadId}"]`)
  );
  for (const badge of badges) {
    badge.remove();
  }
  const spans = Array.from(
    document.querySelectorAll<HTMLElement>(`span.agy-qa-anchor-text[data-qa-id="${threadId}"]`)
  );
  for (const span of spans) {
    unwrapAnchorSpan(span);
  }
}

function collectTextNodes(containerEl: HTMLElement): {
  fullText: string;
  slices: TextNodeSlice[];
} {
  const slices: TextNodeSlice[] = [];
  let fullText = '';
  const walker = document.createTreeWalker(containerEl, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest('.agy-qa-badge, .agy-qa-anchor-text, script, style')) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let current: Node | null;
  while ((current = walker.nextNode()) !== null) {
    const textNode = current as Text;
    const value = textNode.nodeValue ?? '';
    if (!value) continue;
    const start = fullText.length;
    const end = start + value.length;
    slices.push({ node: textNode, start, end });
    fullText += value;
  }

  return { fullText, slices };
}

function applyThreadDecorationToElement(
  containerEl: HTMLElement,
  thread: QaThread,
  onClickBadge: BadgeClickHandler,
  requireContextMatch: boolean,
  locale: Locale
): boolean {
  const { fullText, slices } = collectTextNodes(containerEl);
  if (!fullText || slices.length === 0) return false;

  const resolved = resolveAnchorInText(fullText, thread.anchor, {
    requireContextMatch,
  });
  if (!resolved) return false;

  const overlapping = slices.filter(
    (s) => s.end > resolved.start && s.start < resolved.end
  );
  if (overlapping.length === 0) return false;

  // Wrap in reverse document order so splitText offsets stay valid
  let lastCreatedSpan: HTMLSpanElement | null = null;
  for (let i = overlapping.length - 1; i >= 0; i--) {
    const slice = overlapping[i];
    const localStart = Math.max(0, resolved.start - slice.start);
    const localEnd = Math.min(slice.node.length, resolved.end - slice.start);
    if (localStart >= localEnd) continue;

    let targetNode = slice.node;
    if (localEnd < targetNode.length) {
      targetNode.splitText(localEnd);
    }
    if (localStart > 0) {
      targetNode = targetNode.splitText(localStart);
    }

    const span = createSpan({
      cls: 'agy-qa-anchor-text',
      attr: { 'data-qa-id': thread.id },
    });
    targetNode.parentNode?.insertBefore(span, targetNode);
    span.appendChild(targetNode);

    if (!lastCreatedSpan) {
      lastCreatedSpan = span;
    }
  }

  if (lastCreatedSpan) {
    const badge = createBadgeButton(thread.id, countCompletedTurns(thread), onClickBadge, locale);
    lastCreatedSpan.insertAdjacentElement('afterend', badge);
    return true;
  }
  return false;
}

export function decorateElementWithThreads(
  containerEl: HTMLElement,
  threads: QaThread[],
  onClickBadge: BadgeClickHandler,
  skipThreadIds?: Set<string>,
  requireContextMatch = false,
  locale: Locale = detectObsidianLocale()
): void {
  if (containerEl.closest('.agy-qa-popover, .agy-qa-sidebar')) {
    return;
  }
  const validThreads = threads.filter((t) => shouldShowThreadBadge(t));
  const threadMap = new Map(validThreads.map((t) => [t.id, t]));

  const existingBadges = Array.from(
    containerEl.querySelectorAll<HTMLButtonElement>('.agy-qa-badge[data-qa-id]')
  );
  const alreadyRendered = new Set<string>();
  for (const badge of existingBadges) {
    const qaId = badge.dataset.qaId;
    if (!qaId) continue;
    const thread = threadMap.get(qaId);
    if (!thread) {
      badge.remove();
      const spans = Array.from(
        containerEl.querySelectorAll<HTMLElement>(`span.agy-qa-anchor-text[data-qa-id="${qaId}"]`)
      );
      for (const s of spans) unwrapAnchorSpan(s);
    } else {
      alreadyRendered.add(qaId);
      updateBadgeButtonCount(badge, countCompletedTurns(thread), locale);
    }
  }

  const previewRoot = containerEl.closest('.markdown-preview-view');
  for (const thread of validThreads) {
    if (alreadyRendered.has(thread.id) || skipThreadIds?.has(thread.id)) continue;
    if (previewRoot?.querySelector(`.agy-qa-badge[data-qa-id="${thread.id}"]`)) {
      skipThreadIds?.add(thread.id);
      continue;
    }
    const applied = applyThreadDecorationToElement(
      containerEl,
      thread,
      onClickBadge,
      requireContextMatch,
      locale
    );
    if (applied) {
      skipThreadIds?.add(thread.id);
    }
  }
}

export function syncReadingViewDecorations(
  app: App,
  store: ThreadStore,
  onClickBadge: BadgeClickHandler
): void {
  const locale = getLocale(store.getSettings());
  const leaves = app.workspace.getLeavesOfType('markdown');
  for (const leaf of leaves) {
    const view = leaf.view;
    if (!(view instanceof MarkdownView) || !view.file || view.getMode() !== 'preview') {
      continue;
    }

    const previewContainer = view.previewMode.containerEl;
    const validThreads = store
      .listThreadsByFile(view.file.path)
      .filter((t) => shouldShowThreadBadge(t));
    const threadMap = new Map(validThreads.map((t) => [t.id, t]));

    // 1. Clean up orphaned or duplicate badges across the entire preview container
    const renderedIds = new Set<string>();
    for (const badge of Array.from(
      previewContainer.querySelectorAll<HTMLButtonElement>('.agy-qa-badge[data-qa-id]')
    )) {
      const qaId = badge.dataset.qaId;
      if (!qaId) continue;
      const thread = threadMap.get(qaId);
      if (!thread || renderedIds.has(qaId)) {
        badge.remove();
        if (!thread) {
          const spans = Array.from(
            previewContainer.querySelectorAll<HTMLElement>(
              `span.agy-qa-anchor-text[data-qa-id="${qaId}"]`
            )
          );
          for (const s of spans) unwrapAnchorSpan(s);
        }
        continue;
      }
      renderedIds.add(qaId);
      updateBadgeButtonCount(badge, countCompletedTurns(thread), locale);
    }

    const sectionBlocks = Array.from(
      previewContainer.querySelectorAll<HTMLElement>('.markdown-preview-sizer > div')
    ).filter(
      (b) =>
        !b.classList.contains('markdown-preview-pusher') &&
        !b.classList.contains('mod-header')
    );
    const targets = sectionBlocks.length > 0 ? sectionBlocks : [previewContainer];

    // 2. For each missing valid thread, pick AT MOST ONE highest-scoring block
    for (const thread of validThreads) {
      if (renderedIds.has(thread.id)) continue;

      let bestBlock: HTMLElement | null = null;
      let bestScore = -Infinity;
      let bestPassedContext = false;

      for (const block of targets) {
        const { fullText } = collectTextNodes(block);
        if (!fullText) continue;

        const ctxMatch = resolveAnchorInText(fullText, thread.anchor, {
          requireContextMatch: true,
        });
        const scored = scoreAnchorInText(fullText, thread.anchor);
        if (!scored) continue;

        const passed = Boolean(ctxMatch);
        if (
          (passed && !bestPassedContext) ||
          (passed === bestPassedContext && scored.score > bestScore)
        ) {
          bestPassedContext = passed;
          bestScore = scored.score;
          bestBlock = block;
        }
      }

      if (bestBlock) {
        const applied = applyThreadDecorationToElement(
          bestBlock,
          thread,
          onClickBadge,
          false,
          locale
        );
        if (applied) {
          renderedIds.add(thread.id);
        }
      }
    }
  }
}

function captureAnchorFromReadingSelection(
  range: Range,
  selectedText: string
): QaAnchor {
  const exact = extractAnchorSegment(selectedText);
  if (!exact) {
    return { exact: '', prefix: '', suffix: '' };
  }

  const endEl = range.endContainer.instanceOf(Element)
    ? range.endContainer
    : range.endContainer.parentElement;
  const blockEl = endEl?.closest(
    'p, li, h1, h2, h3, h4, h5, h6, blockquote, td, th, pre, div'
  );

  if (blockEl) {
    const blockText = blockEl.textContent ?? '';
    try {
      const prefixRange = document.createRange();
      prefixRange.selectNodeContents(blockEl);
      prefixRange.setEnd(range.endContainer, range.endOffset);
      const upToEnd = prefixRange.toString();
      const idx = upToEnd.lastIndexOf(exact);
      if (idx !== -1) {
        return {
          exact,
          prefix: blockText.slice(Math.max(0, idx - 48), idx),
          suffix: blockText.slice(idx + exact.length, idx + exact.length + 48),
        };
      }
    } catch {
      // Fallback to blockText search below
    }

    if (blockText) {
      const idx = blockText.lastIndexOf(exact);
      if (idx !== -1) {
        return {
          exact,
          prefix: blockText.slice(Math.max(0, idx - 48), idx),
          suffix: blockText.slice(idx + exact.length, idx + exact.length + 48),
        };
      }
    }
  }

  return { exact, prefix: '', suffix: '' };
}

function captureLastSelectionRect(range: Range, evt: MouseEvent): DOMRect {
  const rects = Array.from(range.getClientRects()).filter(
    (r) => r.width > 0 || r.height > 0
  );
  if (rects.length > 0) {
    const last = rects[rects.length - 1];
    return DOMRect.fromRect({
      x: last.left,
      y: last.top,
      width: last.width,
      height: last.height,
    });
  }
  const bounding = range.getBoundingClientRect();
  if (bounding.width > 0 || bounding.height > 0) {
    return DOMRect.fromRect({
      x: bounding.left,
      y: bounding.top,
      width: bounding.width,
      height: bounding.height,
    });
  }
  return DOMRect.fromRect({
    x: evt.clientX,
    y: evt.clientY,
    width: 0,
    height: 0,
  });
}

function getTargetLinesForSection(
  sourcePath: string,
  fullDocText: string,
  validThreads: QaThread[]
): Map<string, number | null> {
  const threadsKey = validThreads.map((t) => `${t.id}:${t.updatedAt}`).join('|');
  const cacheKey = `${sourcePath}:${computeQuickHash(fullDocText)}:${threadsKey}`;

  let map = sectionLineCache.get(cacheKey);
  if (!map) {
    if (sectionLineCache.size > 24) {
      sectionLineCache.clear();
    }
    map = new Map<string, number | null>();
    for (const t of validThreads) {
      map.set(t.id, resolveThreadTargetLine(fullDocText, t.anchor));
    }
    sectionLineCache.set(cacheKey, map);
  }
  return map;
}

export function registerReadingViewSupport(params: {
  plugin: Plugin;
  app: App;
  store: ThreadStore;
  onClickBadge: BadgeClickHandler;
  onAskExplain: (
    selectedText: string,
    filePath: string,
    anchor: QaAnchor,
    anchorRect: DOMRect
  ) => void;
  onAskQuestion: (
    selectedText: string,
    filePath: string,
    anchor: QaAnchor,
    anchorRect: DOMRect
  ) => void;
}): void {
  const { plugin, app, store, onClickBadge, onAskExplain, onAskQuestion } = params;

  plugin.registerMarkdownPostProcessor(
    (el: HTMLElement, ctx: MarkdownPostProcessorContext) => {
      if (!ctx.sourcePath || el.closest('.agy-qa-popover, .agy-qa-sidebar')) return;

      // Require sectionInfo so detached MarkdownRenderer.render() inside popovers/sidebars NEVER triggers
      const sectionInfo = ctx.getSectionInfo(el);
      if (!sectionInfo) return;

      const validThreads = store
        .listThreadsByFile(ctx.sourcePath)
        .filter((t) => shouldShowThreadBadge(t));
      if (validThreads.length === 0) return;

      const lineMap = getTargetLinesForSection(ctx.sourcePath, sectionInfo.text, validThreads);
      const sectionThreads = validThreads.filter((t) => {
        const targetLine = lineMap.get(t.id);
        return (
          targetLine !== null &&
          targetLine !== undefined &&
          targetLine >= sectionInfo.lineStart &&
          targetLine <= sectionInfo.lineEnd
        );
      });

      if (sectionThreads.length === 0) return;
      const locale = getLocale(store.getSettings());
      decorateElementWithThreads(el, sectionThreads, onClickBadge, undefined, false, locale);
    }
  );

  // Capture phase intercepts Reading View's native Copy menu so only one unified menu appears
  const onContextMenu = (evt: MouseEvent) => {
    const target = evt.target;
    if (!(target instanceof Node)) return;

    const previewRoot = (
      target.instanceOf(Element) ? target : target.parentElement
    )?.closest('.markdown-preview-view');
    if (!previewRoot) return;

    const selection = window.getSelection();
    const selectedText = selection?.toString().trim() ?? '';
    if (!selectedText || !selection || selection.rangeCount === 0) return;

    const activeView = app.workspace.getActiveViewOfType(MarkdownView);
    if (!activeView || !activeView.file || activeView.getMode() !== 'preview') return;

    evt.preventDefault();
    evt.stopPropagation();
    evt.stopImmediatePropagation();

    const range = selection.getRangeAt(0);
    const anchor = captureAnchorFromReadingSelection(range, selectedText);
    const anchorRect = captureLastSelectionRect(range, evt);
    const filePath = activeView.file.path;

    const locale = getLocale(store.getSettings());
    const menu = new Menu();
    menu.addItem((item) =>
      item
        .setTitle(t(locale, 'menuCopy'))
        .setIcon('copy')
        .onClick(() => {
          void navigator.clipboard.writeText(selectedText);
          new Notice(t(locale, 'noticeCopiedSelection'));
        })
    );
    menu.addSeparator();
    menu.addItem((item) =>
      item
        .setTitle(t(locale, 'menuAiExplain'))
        .setIcon('sparkles')
        .onClick(() => onAskExplain(selectedText, filePath, anchor, anchorRect))
    );
    menu.addItem((item) =>
      item
        .setTitle(t(locale, 'menuAiAsk'))
        .setIcon('message-square')
        .onClick(() => onAskQuestion(selectedText, filePath, anchor, anchorRect))
    );
    menu.showAtMouseEvent(evt);
  };

  document.addEventListener('contextmenu', onContextMenu, true);
  plugin.register(() => {
    document.removeEventListener('contextmenu', onContextMenu, true);
  });
}

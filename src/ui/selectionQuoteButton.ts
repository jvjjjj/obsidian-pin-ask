import { setIcon } from 'obsidian';

export function formatPromptWithQuote(question: string, quote?: string | null): string {
  const cleanQuestion = question.trim();
  const cleanQuote = quote?.trim() ?? '';
  if (!cleanQuote) {
    return cleanQuestion;
  }

  const quotedLines = cleanQuote
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .join('\n');
  return `${quotedLines}\n\n${cleanQuestion}`;
}

export interface SelectionQuoteOptions {
  getLabel: () => string;
  onQuote: (selectedText: string) => void;
  isEnabled?: () => boolean;
}

function isNodeInsideInteractiveControl(node: Node | null): boolean {
  if (!node) return false;
  const el = node.instanceOf(Element) ? node : node.parentElement;
  return Boolean(el?.closest('button, input, textarea, select'));
}

export function attachSelectionQuoteButton(
  container: HTMLElement,
  options: SelectionQuoteOptions
): () => void {
  let leftMouseDownInside = false;
  let btnEl: HTMLButtonElement | null = null;
  let labelSpanEl: HTMLSpanElement | null = null;
  let pendingShowTimer: number | null = null;

  const hideButton = () => {
    if (pendingShowTimer !== null) {
      window.clearTimeout(pendingShowTimer);
      pendingShowTimer = null;
    }
    if (btnEl) {
      btnEl.remove();
      btnEl = null;
      labelSpanEl = null;
    }
  };

  const ensureButton = (): HTMLButtonElement => {
    if (btnEl && btnEl.isConnected) {
      if (labelSpanEl) {
        labelSpanEl.textContent = options.getLabel();
      }
      return btnEl;
    }

    const btn = document.body.createEl('button', {
      cls: 'agy-qa-selection-quote-btn',
      attr: { type: 'button' },
    });
    const iconSpan = btn.createSpan({ cls: 'agy-qa-selection-quote-icon' });
    setIcon(iconSpan, 'quote');
    const labelSpan = btn.createSpan({
      cls: 'agy-qa-selection-quote-label',
      text: options.getLabel(),
    });

    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const sel = window.getSelection();
      const text = sel?.toString().trim() ?? '';
      hideButton();
      if (sel) {
        sel.removeAllRanges();
      }
      if (text) {
        options.onQuote(text);
      }
    });

    btnEl = btn;
    labelSpanEl = labelSpan;
    return btn;
  };

  const showButtonForCurrentSelection = () => {
    if (options.isEnabled && !options.isEnabled()) {
      hideButton();
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      hideButton();
      return;
    }
    const text = sel.toString().trim();
    if (!text) {
      hideButton();
      return;
    }

    const anchorNode = sel.anchorNode;
    const focusNode = sel.focusNode;
    if (
      !anchorNode ||
      !focusNode ||
      !container.contains(anchorNode) ||
      !container.contains(focusNode) ||
      isNodeInsideInteractiveControl(anchorNode) ||
      isNodeInsideInteractiveControl(focusNode)
    ) {
      hideButton();
      return;
    }

    const range = sel.getRangeAt(0);
    const rects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 0 || r.height > 0
    );
    const targetRect = rects[0] ?? range.getBoundingClientRect();
    if (!targetRect || (targetRect.width === 0 && targetRect.height === 0)) {
      hideButton();
      return;
    }

    const btn = ensureButton();
    const btnRect = btn.getBoundingClientRect();
    const btnWidth = btnRect.width || 68;
    const btnHeight = btnRect.height || 28;

    const margin = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = targetRect.left + targetRect.width / 2 - btnWidth / 2;
    left = Math.max(margin, Math.min(vw - btnWidth - margin, left));

    let top = targetRect.top - btnHeight - 6;
    if (top < margin) {
      top = Math.min(vh - btnHeight - margin, targetRect.bottom + 6);
    }

    btn.setCssStyles({
      left: `${Math.round(left)}px`,
      top: `${Math.round(top)}px`,
    });
  };

  const onContainerMouseDown = (e: MouseEvent) => {
    if (options.isEnabled && !options.isEnabled()) {
      leftMouseDownInside = false;
      hideButton();
      return;
    }
    if (e.button !== 0) {
      leftMouseDownInside = false;
      return;
    }
    if (e.target instanceof Node && isNodeInsideInteractiveControl(e.target)) {
      leftMouseDownInside = false;
      return;
    }
    leftMouseDownInside = true;
  };

  const onDocumentMouseDown = (e: MouseEvent) => {
    if (btnEl && e.target instanceof Node && btnEl.contains(e.target)) {
      return;
    }
    hideButton();
  };

  const onDocumentMouseUp = (e: MouseEvent) => {
    if (!leftMouseDownInside || e.button !== 0) {
      leftMouseDownInside = false;
      return;
    }
    leftMouseDownInside = false;
    if (pendingShowTimer !== null) {
      window.clearTimeout(pendingShowTimer);
    }
    pendingShowTimer = window.setTimeout(() => {
      pendingShowTimer = null;
      showButtonForCurrentSelection();
    }, 0);
  };

  const onSelectionChange = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.toString().trim()) {
      hideButton();
    }
  };

  const onContainerScroll = () => {
    hideButton();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      hideButton();
    }
  };

  container.addEventListener('mousedown', onContainerMouseDown);
  container.addEventListener('scroll', onContainerScroll, { passive: true });
  document.addEventListener('mousedown', onDocumentMouseDown, true);
  document.addEventListener('mouseup', onDocumentMouseUp, true);
  document.addEventListener('selectionchange', onSelectionChange);
  document.addEventListener('keydown', onKeyDown, true);

  return () => {
    hideButton();
    container.removeEventListener('mousedown', onContainerMouseDown);
    container.removeEventListener('scroll', onContainerScroll);
    document.removeEventListener('mousedown', onDocumentMouseDown, true);
    document.removeEventListener('mouseup', onDocumentMouseUp, true);
    document.removeEventListener('selectionchange', onSelectionChange);
    document.removeEventListener('keydown', onKeyDown, true);
  };
}

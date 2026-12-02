import { App, Editor, MarkdownView, TFile } from 'obsidian';
import { QaAnchor, QaThread } from '../types';
import {
  buildAnchorFromText,
  offsetToLineCh,
  resolveAnchorInText,
} from '../utils/anchorUtils';

export function captureAnchorFromEditor(editor: Editor): {
  selectedText: string;
  anchor: QaAnchor;
} {
  const selectedText = editor.getSelection();
  const fullText = editor.getValue();
  const fromOffset = editor.posToOffset(editor.getCursor('from'));
  const toOffset = editor.posToOffset(editor.getCursor('to'));

  return {
    selectedText,
    anchor: buildAnchorFromText(fullText, fromOffset, toOffset, selectedText),
  };
}

export async function jumpToAnchor(app: App, thread: QaThread): Promise<void> {
  const abstractFile = app.vault.getAbstractFileByPath(thread.filePath);
  if (!(abstractFile instanceof TFile)) return;

  const leaf = app.workspace.getLeaf(false);
  await leaf.openFile(abstractFile);

  const content = await app.vault.cachedRead(abstractFile);
  const resolved = resolveAnchorInText(content, thread.anchor);
  if (!resolved) return;

  const startPos = offsetToLineCh(content, resolved.start);
  const endPos = offsetToLineCh(content, resolved.end);

  const view = leaf.view;
  if (view instanceof MarkdownView) {
    const mode = view.getMode();
    if (mode === 'source') {
      view.editor.setCursor(startPos);
      view.editor.scrollIntoView({ from: startPos, to: endPos }, true);
      view.editor.focus();
    } else {
      view.previewMode.applyScroll(startPos.line);
    }
  }
}

import { QaAnchor } from '../types';

const BLOCK_PREFIX_REGEX = /^\s*(?:[-*+]|\d+\.|>+|\#{1,6})\s+/;
const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const CONTEXT_WINDOW = 48;

export function generateThreadId(length = 8): string {
  let result = '';
  for (let i = 0; i < length; i++) {
    const idx = Math.floor(Math.random() * ID_ALPHABET.length);
    result += ID_ALPHABET[idx];
  }
  return result;
}

export function computeQuickHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)\n]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)\n]*\)/g, '$1')
    .replace(/\[\[[^\]|\n]+\|([^\]]+)\]\]/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/(\*\*|__|~~|==|`)/g, '')
    .replace(/(^|\s)[*_](?=\S)/g, '$1')
    .replace(/(?<=\S)[*_](?=\s|$|[.,!?;:，。！？；：])/g, '')
    .trim();
}

/**
 * Extracts the visual anchor segment from a single-line or multi-paragraph selection.
 * Picks the last non-empty line and strips leading Markdown block prefixes (`# `, `- `, `> `)
 * so it matches cleanly in both Live Preview raw Markdown and Reading View rendered DOM.
 */
export function extractAnchorSegment(selectedText: string): string {
  const lines = selectedText.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const trimmed = lines[i].trim();
    if (trimmed.length > 0) {
      return trimmed.replace(BLOCK_PREFIX_REGEX, '').trim();
    }
  }
  return selectedText.trim();
}

export function buildAnchorFromText(
  fullText: string,
  selectionStart: number,
  selectionEnd: number,
  selectedText: string
): QaAnchor {
  const exact = extractAnchorSegment(selectedText);
  if (!exact) {
    return { exact: '', prefix: '', suffix: '', offset: selectionStart };
  }

  const safeStart = Math.max(0, Math.min(selectionStart, fullText.length));
  const safeEnd = Math.max(safeStart, Math.min(selectionEnd, fullText.length));
  const slice = fullText.slice(safeStart, safeEnd);

  const localIdx = slice.lastIndexOf(exact);
  const absStart = localIdx !== -1 ? safeStart + localIdx : safeStart;
  const absEnd = localIdx !== -1 ? absStart + exact.length : safeEnd;

  return {
    exact,
    prefix: fullText.slice(Math.max(0, absStart - CONTEXT_WINDOW), absStart),
    suffix: fullText.slice(absEnd, Math.min(fullText.length, absEnd + CONTEXT_WINDOW)),
    offset: absStart,
  };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function commonSuffixLength(a: string, b: string): number {
  const len = Math.min(a.length, b.length);
  let matched = 0;
  for (let i = 1; i <= len; i++) {
    if (a[a.length - i] === b[b.length - i]) {
      matched++;
    } else {
      break;
    }
  }
  return matched;
}

function commonPrefixLength(a: string, b: string): number {
  const len = Math.min(a.length, b.length);
  let matched = 0;
  for (let i = 0; i < len; i++) {
    if (a[i] === b[i]) {
      matched++;
    } else {
      break;
    }
  }
  return matched;
}

function scoreCandidate(
  haystack: string,
  start: number,
  end: number,
  anchor: QaAnchor
): number {
  const actualPrefix = haystack.slice(Math.max(0, start - CONTEXT_WINDOW), start);
  const actualSuffix = haystack.slice(end, Math.min(haystack.length, end + CONTEXT_WINDOW));

  let score = 0;
  if (anchor.prefix) {
    score += commonSuffixLength(actualPrefix, anchor.prefix) * 10;
  }
  if (anchor.suffix) {
    score += commonPrefixLength(actualSuffix, anchor.suffix) * 10;
  }
  if (typeof anchor.offset === 'number') {
    const distance = Math.abs(start - anchor.offset);
    score -= Math.min(5, distance / 1000);
  }
  return score;
}

function findAllExact(haystack: string, needle: string): Array<{ start: number; end: number }> {
  if (!needle) return [];
  const results: Array<{ start: number; end: number }> = [];
  let pos = 0;
  while (pos <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    results.push({ start: idx, end: idx + needle.length });
    pos = idx + Math.max(1, needle.length);
  }
  return results;
}

function buildMarkdownTolerantRegex(plainText: string): RegExp | null {
  const clean = plainText.trim();
  if (!clean || clean.length > 140) return null;

  const sep = '(?:[*_~`=\\[\\]]|\\([^)\\n]{0,120}\\)){0,4}';
  const leading = '(?:[*_~`=\\[]{0,4})';
  const trailing = '(?:[*_~`=\\]]{0,4}(?:\\([^)\\n]{0,120}\\))?[*_~`=]{0,2})';
  const parts = Array.from(clean).map((ch) =>
    /\s/.test(ch) ? '\\s+' : escapeRegExp(ch)
  );
  const pattern = `${leading}${parts.join(sep)}${trailing}`;
  try {
    return new RegExp(pattern, 'g');
  } catch {
    return null;
  }
}

export function isSameAnchorLocation(a: QaAnchor, b: QaAnchor): boolean {
  const normA = stripInlineMarkdown(a.exact).trim();
  const normB = stripInlineMarkdown(b.exact).trim();
  if (!normA || !normB || normA !== normB) return false;

  const pa = a.prefix.trim();
  const sa = a.suffix.trim();
  const pb = b.prefix.trim();
  const sb = b.suffix.trim();

  // Legacy/contextless anchor matches same exact phrase in the same file
  if ((!pa && !sa) || (!pb && !sb)) {
    return true;
  }

  if (
    typeof a.offset === 'number' &&
    typeof b.offset === 'number' &&
    Math.abs(a.offset - b.offset) <= 12
  ) {
    return true;
  }

  const prefixOk =
    !pa || !pb || commonSuffixLength(pa, pb) >= Math.min(3, Math.min(pa.length, pb.length));
  const suffixOk =
    !sa || !sb || commonPrefixLength(sa, sb) >= Math.min(3, Math.min(sa.length, sb.length));

  if (pa && pb && sa && sb) {
    return prefixOk && suffixOk;
  }
  return prefixOk && suffixOk;
}

function passesContextCheck(
  haystack: string,
  start: number,
  end: number,
  anchor: QaAnchor
): boolean {
  const expectedPrefix = anchor.prefix.trim();
  const expectedSuffix = anchor.suffix.trim();
  if (!expectedPrefix && !expectedSuffix) return true;

  const actualPrefix = haystack.slice(Math.max(0, start - 64), start).trim();
  const actualSuffix = haystack.slice(end, Math.min(haystack.length, end + 64)).trim();

  const prefixMatchLen = expectedPrefix
    ? commonSuffixLength(actualPrefix, expectedPrefix)
    : 0;
  const suffixMatchLen = expectedSuffix
    ? commonPrefixLength(actualSuffix, expectedSuffix)
    : 0;

  const prefixOk =
    !expectedPrefix || prefixMatchLen >= Math.min(2, expectedPrefix.length);
  const suffixOk =
    !expectedSuffix || suffixMatchLen >= Math.min(2, expectedSuffix.length);

  if (expectedPrefix && expectedSuffix) {
    if (prefixOk && suffixOk) return true;
    // Allow boundary cases where one side is empty in a single-section DOM block
    if (actualPrefix === '' && suffixMatchLen >= Math.min(4, expectedSuffix.length)) {
      return true;
    }
    if (actualSuffix === '' && prefixMatchLen >= Math.min(4, expectedPrefix.length)) {
      return true;
    }
    return false;
  }

  return expectedPrefix ? prefixOk : suffixOk;
}

function pickBestCandidate(
  haystack: string,
  candidates: Array<{ start: number; end: number }>,
  anchor: QaAnchor,
  requireContextMatch = false
): { start: number; end: number } | null {
  const pool = requireContextMatch
    ? candidates.filter((c) => passesContextCheck(haystack, c.start, c.end, anchor))
    : candidates;

  if (pool.length === 0) return null;
  if (pool.length === 1) return pool[0];

  let best = pool[0];
  let bestScore = scoreCandidate(haystack, best.start, best.end, anchor);
  for (let i = 1; i < pool.length; i++) {
    const cand = pool[i];
    const s = scoreCandidate(haystack, cand.start, cand.end, anchor);
    if (s > bestScore) {
      bestScore = s;
      best = cand;
    }
  }
  return best;
}

function normalizeWithMap(input: string): { norm: string; indexMap: number[] } {
  let norm = '';
  const indexMap: number[] = [];
  let pendingSpace = false;
  let spaceStart = -1;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '\u00a0' || /\s/.test(ch)) {
      if (norm.length > 0 && !pendingSpace) {
        pendingSpace = true;
        spaceStart = i;
      }
    } else {
      if (pendingSpace) {
        norm += ' ';
        indexMap.push(spaceStart);
        pendingSpace = false;
      }
      norm += ch;
      indexMap.push(i);
    }
  }
  return { norm, indexMap };
}

function findAllNormalized(
  haystack: string,
  needle: string
): Array<{ start: number; end: number }> {
  const cleanNeedle = normalizeWithMap(needle).norm;
  if (!cleanNeedle) return [];
  const { norm: normHay, indexMap } = normalizeWithMap(haystack);
  if (!normHay) return [];

  const results: Array<{ start: number; end: number }> = [];
  let pos = 0;
  while (pos <= normHay.length - cleanNeedle.length) {
    const idx = normHay.indexOf(cleanNeedle, pos);
    if (idx === -1) break;
    const origStart = indexMap[idx];
    const lastNormIdx = idx + cleanNeedle.length - 1;
    const origEnd = indexMap[lastNormIdx] + 1;
    results.push({ start: origStart, end: origEnd });
    pos = idx + Math.max(1, cleanNeedle.length);
  }
  return results;
}

/**
 * Resolves a W3C-style external anchor in either raw Markdown or rendered DOM text,
 * disambiguating duplicate phrases via prefix/suffix context and offset proximity.
 */
export function resolveAnchorInText(
  haystack: string,
  anchor: QaAnchor,
  options?: { requireContextMatch?: boolean }
): { start: number; end: number } | null {
  if (!anchor.exact || !haystack) return null;
  const requireContext = Boolean(options?.requireContextMatch);

  // Strategy 1: Exact substring match
  const exactMatches = findAllExact(haystack, anchor.exact);
  if (exactMatches.length > 0) {
    const picked = pickBestCandidate(haystack, exactMatches, anchor, requireContext);
    if (picked) return picked;
  }

  // Strategy 2: Strip inline markdown from anchor.exact (Live Preview -> Reading View DOM)
  const stripped = stripInlineMarkdown(anchor.exact);
  if (stripped && stripped !== anchor.exact) {
    const strippedMatches = findAllExact(haystack, stripped);
    if (strippedMatches.length > 0) {
      const picked = pickBestCandidate(haystack, strippedMatches, anchor, requireContext);
      if (picked) return picked;
    }
  }

  // Strategy 3: Markdown-tolerant regex (Reading View plain text -> Live Preview raw Markdown)
  const targetForRegex = stripped || anchor.exact;
  const regex = buildMarkdownTolerantRegex(targetForRegex);
  if (regex) {
    const regexCandidates: Array<{ start: number; end: number }> = [];
    let match: RegExpExecArray | null;
    while ((match = regex.exec(haystack)) !== null) {
      regexCandidates.push({ start: match.index, end: match.index + match[0].length });
      if (match[0].length === 0) regex.lastIndex++;
      if (regexCandidates.length >= 25) break;
    }
    if (regexCandidates.length > 0) {
      const picked = pickBestCandidate(haystack, regexCandidates, anchor, requireContext);
      if (picked) return picked;
    }
  }

  // Strategy 4: Whitespace-normalized fallback (handles long >140-char paragraphs with &nbsp; / multi-spaces)
  const normMatches = findAllNormalized(haystack, targetForRegex);
  if (normMatches.length > 0) {
    const picked = pickBestCandidate(haystack, normMatches, anchor, requireContext);
    if (picked) return picked;
  }

  return null;
}

export function offsetToLineCh(content: string, offset: number): { line: number; ch: number } {
  const clamped = Math.max(0, Math.min(offset, content.length));
  const before = content.slice(0, clamped);
  const lines = before.split('\n');
  return {
    line: lines.length - 1,
    ch: lines[lines.length - 1].length,
  };
}

export function scoreAnchorInText(
  haystack: string,
  anchor: QaAnchor
): { start: number; end: number; score: number } | null {
  const resolved = resolveAnchorInText(haystack, anchor);
  if (!resolved) return null;
  const score = scoreCandidate(haystack, resolved.start, resolved.end, anchor);
  return { ...resolved, score };
}

export function resolveThreadTargetLine(
  fullDocText: string,
  anchor: QaAnchor
): number | null {
  const resolved = resolveAnchorInText(fullDocText, anchor);
  if (resolved) {
    return offsetToLineCh(fullDocText, resolved.start).line;
  }
  return typeof anchor.line === 'number' ? anchor.line : null;
}

import { requestUrl } from 'obsidian';
import { buildSystemContextPrompt } from '../context/contextBuilder';
import { getLocale, t } from '../i18n';
import { PluginSettings } from '../types';
import { createLineBuffer } from './agyParser';
import { streamHttpPost } from './httpStream';
import { ConnectionTestResult, LlmProvider, LlmRequest, LlmStreamCallbacks } from './types';

interface GeminiPart {
  text?: string;
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

export class GeminiApiProvider implements LlmProvider {
  readonly type = 'gemini' as const;

  async streamReply(req: LlmRequest, cb: LlmStreamCallbacks): Promise<void> {
    const { settings, thread, documentTitle, documentContext, userPrompt, signal } = req;
    const locale = getLocale(settings);
    const apiKey = settings.geminiApiKey.trim();
    if (!apiKey) {
      cb.onError(new Error(t(locale, 'errGeminiNoKey')));
      return;
    }

    const baseUrl = (settings.geminiBaseUrl || 'https://generativelanguage.googleapis.com').replace(
      /\/+$/,
      ''
    );
    const model = (settings.geminiModel || 'gemini-2.5-flash').trim();
    const url = `${baseUrl}/v1beta/models/${encodeURIComponent(
      model
    )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;

    const systemInstruction = buildSystemContextPrompt(
      settings,
      documentTitle,
      documentContext,
      thread.selectedText
    );

    const contents: GeminiContent[] = [];
    for (const msg of thread.messages) {
      if (msg.error || !msg.content.trim()) continue;
      contents.push({
        role: msg.role === 'user' ? 'user' : 'model',
        parts: [{ text: msg.content }],
      });
    }
    contents.push({
      role: 'user',
      parts: [{ text: userPrompt }],
    });

    let fullText = '';
    const lineBuffer = createLineBuffer((line) => {
      if (!line.startsWith('data:')) return;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      try {
        const parsed = JSON.parse(payload) as {
          candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
        };
        const parts = parsed.candidates?.[0]?.content?.parts ?? [];
        for (const part of parts) {
          if (typeof part.text === 'string' && part.text.length > 0) {
            fullText += part.text;
            cb.onDelta(part.text);
          }
        }
      } catch {
        // Ignore malformed partial SSE frames
      }
    });

    try {
      await streamHttpPost({
        url,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemInstruction }],
          },
          contents,
        }),
        signal,
        locale,
        onChunk: (chunk) => lineBuffer.push(chunk),
      });
      lineBuffer.flush();
      cb.onComplete(fullText);
    } catch (err) {
      if (signal.aborted) {
        cb.onError(new Error(t(locale, 'errStopped')));
        return;
      }
      cb.onError(err instanceof Error ? err : new Error(String(err)));
    }
  }

  async testConnection(settings: PluginSettings): Promise<ConnectionTestResult> {
    const locale = getLocale(settings);
    const apiKey = settings.geminiApiKey.trim();
    if (!apiKey) {
      return { ok: false, message: t(locale, 'errGeminiNoKeyShort') };
    }
    const baseUrl = (settings.geminiBaseUrl || 'https://generativelanguage.googleapis.com').replace(
      /\/+$/,
      ''
    );
    const model = (settings.geminiModel || 'gemini-2.5-flash').trim();
    const url = `${baseUrl}/v1beta/models/${encodeURIComponent(model)}?key=${encodeURIComponent(
      apiKey
    )}`;

    try {
      const resp = await requestUrl({ url, method: 'GET', throw: false });
      if (resp.status < 200 || resp.status >= 300) {
        return {
          ok: false,
          message: t(locale, 'errConnectionFailed', {
            status: resp.status,
            detail: resp.text || t(locale, 'errRequestRejected'),
          }),
        };
      }
      return { ok: true, message: t(locale, 'okGeminiConnected', { model }) };
    } catch (err) {
      return {
        ok: false,
        message: t(locale, 'errNetworkError', {
          detail: err instanceof Error ? err.message : String(err),
        }),
      };
    }
  }
}

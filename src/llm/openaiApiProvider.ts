import { requestUrl } from 'obsidian';
import { buildSystemContextPrompt } from '../context/contextBuilder';
import { getLocale, t } from '../i18n';
import { PluginSettings } from '../types';
import { createLineBuffer } from './agyParser';
import { streamHttpPost } from './httpStream';
import { ConnectionTestResult, LlmProvider, LlmRequest, LlmStreamCallbacks } from './types';

interface OpenAiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export class OpenAiApiProvider implements LlmProvider {
  readonly type = 'openai' as const;

  async streamReply(req: LlmRequest, cb: LlmStreamCallbacks): Promise<void> {
    const { settings, thread, documentTitle, documentContext, userPrompt, signal } = req;
    const locale = getLocale(settings);
    const baseUrl = (settings.openaiBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const model = (settings.openaiModel || 'gpt-4o-mini').trim();
    const apiKey = settings.openaiApiKey.trim();

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    const messages: OpenAiMessage[] = [
      {
        role: 'system',
        content: buildSystemContextPrompt(
          settings,
          documentTitle,
          documentContext,
          thread.selectedText
        ),
      },
    ];

    for (const msg of thread.messages) {
      if (msg.error || !msg.content.trim()) continue;
      messages.push({
        role: msg.role,
        content: msg.content,
      });
    }
    messages.push({ role: 'user', content: userPrompt });

    let fullText = '';
    const lineBuffer = createLineBuffer((line) => {
      if (!line.startsWith('data:')) return;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const chunk = parsed.choices?.[0]?.delta?.content;
        if (typeof chunk === 'string' && chunk.length > 0) {
          fullText += chunk;
          cb.onDelta(chunk);
        }
      } catch {
        // Ignore partial or malformed SSE lines
      }
    });

    try {
      await streamHttpPost({
        url: `${baseUrl}/chat/completions`,
        headers,
        body: JSON.stringify({
          model,
          stream: true,
          messages,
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
    const baseUrl = (settings.openaiBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const apiKey = settings.openaiApiKey.trim();
    const model = (settings.openaiModel || 'gpt-4o-mini').trim();

    const headers: Record<string, string> = {};
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    try {
      const resp = await requestUrl({
        url: `${baseUrl}/models`,
        method: 'GET',
        headers,
        throw: false,
      });
      if (resp.status < 200 || resp.status >= 300) {
        return {
          ok: false,
          message: t(locale, 'errConnectionFailed', {
            status: resp.status,
            detail: resp.text || t(locale, 'errRequestRejected'),
          }),
        };
      }
      return { ok: true, message: t(locale, 'okOpenaiConnected', { model }) };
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

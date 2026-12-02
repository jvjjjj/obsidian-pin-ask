import { buildSystemContextPrompt } from '../context/contextBuilder';
import { PluginSettings } from '../types';
import { createLineBuffer } from './agyParser';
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
    const apiKey = settings.geminiApiKey.trim();
    if (!apiKey) {
      cb.onError(new Error('请先在插件设置中填写 Gemini API Key。'));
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
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemInstruction }],
          },
          contents,
        }),
        signal,
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        throw new Error(`Gemini API 请求失败 (${response.status}): ${errBody || response.statusText}`);
      }

      if (!response.body) {
        throw new Error('Gemini API 未返回流式响应体。');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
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

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        lineBuffer.push(decoder.decode(value, { stream: true }));
      }
      lineBuffer.flush();

      cb.onComplete(fullText);
    } catch (err) {
      if (signal.aborted) {
        cb.onError(new Error('已停止生成。'));
        return;
      }
      cb.onError(err instanceof Error ? err : new Error(String(err)));
    }
  }

  async testConnection(settings: PluginSettings): Promise<ConnectionTestResult> {
    const apiKey = settings.geminiApiKey.trim();
    if (!apiKey) {
      return { ok: false, message: '请先填写 Gemini API Key。' };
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
      const resp = await fetch(url, { method: 'GET' });
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        return { ok: false, message: `连接失败 (${resp.status}): ${text || resp.statusText}` };
      }
      return { ok: true, message: `Gemini API 连接成功（模型：${model}）。` };
    } catch (err) {
      return {
        ok: false,
        message: `网络请求异常：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
}

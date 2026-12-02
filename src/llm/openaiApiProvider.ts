import { buildSystemContextPrompt } from '../context/contextBuilder';
import { PluginSettings } from '../types';
import { createLineBuffer } from './agyParser';
import { ConnectionTestResult, LlmProvider, LlmRequest, LlmStreamCallbacks } from './types';

interface OpenAiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export class OpenAiApiProvider implements LlmProvider {
  readonly type = 'openai' as const;

  async streamReply(req: LlmRequest, cb: LlmStreamCallbacks): Promise<void> {
    const { settings, thread, documentTitle, documentContext, userPrompt, signal } = req;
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
    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          stream: true,
          messages,
        }),
        signal,
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        throw new Error(
          `OpenAI 兼容接口请求失败 (${response.status}): ${errBody || response.statusText}`
        );
      }

      if (!response.body) {
        throw new Error('接口未返回流式响应体。');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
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
    const baseUrl = (settings.openaiBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const apiKey = settings.openaiApiKey.trim();
    const model = (settings.openaiModel || 'gpt-4o-mini').trim();

    const headers: Record<string, string> = {};
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    try {
      const resp = await fetch(`${baseUrl}/models`, {
        method: 'GET',
        headers,
      });
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        return { ok: false, message: `连接失败 (${resp.status}): ${text || resp.statusText}` };
      }
      return { ok: true, message: `OpenAI 兼容接口连接成功（当前模型：${model}）。` };
    } catch (err) {
      return {
        ok: false,
        message: `网络请求异常：${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
}

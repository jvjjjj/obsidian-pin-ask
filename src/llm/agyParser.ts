export type AgyParsedEvent =
  | { type: 'init'; conversationId: string }
  | { type: 'delta'; text: string; conversationId?: string }
  | { type: 'result'; status: string; response: string; error?: string; conversationId?: string }
  | { type: 'ignore' };

export function createLineBuffer(onLine: (line: string) => void): {
  push: (chunk: string) => void;
  flush: () => void;
} {
  let buffer = '';
  return {
    push(chunk: string) {
      buffer += chunk;
      let idx: number;
      while ((idx = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, idx).replace(/\r$/, '');
        buffer = buffer.slice(idx + 1);
        if (line.trim().length > 0) {
          onLine(line);
        }
      }
    },
    flush() {
      const remaining = buffer.replace(/\r$/, '').trim();
      buffer = '';
      if (remaining.length > 0) {
        onLine(remaining);
      }
    },
  };
}

export function parseAgyStreamLine(line: string): AgyParsedEvent {
  const trimmed = line.trim();
  if (!trimmed || !trimmed.startsWith('{')) {
    return { type: 'ignore' };
  }

  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return { type: 'ignore' };
  }

  const eventName = raw.event;
  if (eventName === 'init') {
    const convId = typeof raw.conversation_id === 'string' ? raw.conversation_id : '';
    return { type: 'init', conversationId: convId };
  }

  if (eventName === 'step_update' && raw.step_update && typeof raw.step_update === 'object') {
    const step = raw.step_update as Record<string, unknown>;
    if (
      step.step_type === 'agent_response' &&
      typeof step.text_delta === 'string' &&
      step.text_delta.length > 0
    ) {
      return {
        type: 'delta',
        text: step.text_delta,
        conversationId: typeof step.conversation_id === 'string' ? step.conversation_id : undefined,
      };
    }
    return { type: 'ignore' };
  }

  if (eventName === 'result' && raw.result && typeof raw.result === 'object') {
    const res = raw.result as Record<string, unknown>;
    return {
      type: 'result',
      status: typeof res.status === 'string' ? res.status : 'ERROR',
      response: typeof res.response === 'string' ? res.response : '',
      error: typeof res.error === 'string' ? res.error : undefined,
      conversationId: typeof res.conversation_id === 'string' ? res.conversation_id : undefined,
    };
  }

  return { type: 'ignore' };
}

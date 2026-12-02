import { describe, expect, it } from 'vitest';
import { createLineBuffer, parseAgyStreamLine } from '../src/llm/agyParser';

describe('agyParser', () => {
  it('parses init, delta, ignore, and result events from official stream-json format', () => {
    const initLine =
      '{"event":"init","conversation_id":"c3b66b04-872b-4fbe-a3a4-058a026ef20a","init":{"cwd":"/proj","tools":["run_command"]}}';
    expect(parseAgyStreamLine(initLine)).toEqual({
      type: 'init',
      conversationId: 'c3b66b04-872b-4fbe-a3a4-058a026ef20a',
    });

    const userInputLine =
      '{"event":"step_update","step_update":{"conversation_id":"c3b66b04","step_index":0,"state":"DONE","step_type":"user_input"}}';
    expect(parseAgyStreamLine(userInputLine)).toEqual({ type: 'ignore' });

    const deltaLine =
      '{"event":"step_update","step_update":{"conversation_id":"c3b66b04","step_index":2,"state":"ACTIVE","step_type":"agent_response","text_delta":"你好，"}}';
    expect(parseAgyStreamLine(deltaLine)).toEqual({
      type: 'delta',
      text: '你好，',
      conversationId: 'c3b66b04',
    });

    const resultLine =
      '{"event":"result","result":{"conversation_id":"c3b66b04","status":"SUCCESS","response":"你好，世界"}}';
    expect(parseAgyStreamLine(resultLine)).toEqual({
      type: 'result',
      status: 'SUCCESS',
      response: '你好，世界',
      error: undefined,
      conversationId: 'c3b66b04',
    });

    const errorLine =
      '{"event":"result","result":{"conversation_id":"","status":"ERROR","response":"","error":"authentication required"}}';
    expect(parseAgyStreamLine(errorLine)).toEqual({
      type: 'result',
      status: 'ERROR',
      response: '',
      error: 'authentication required',
      conversationId: '',
    });
  });

  it('handles split chunks and CRLF in line buffer', () => {
    const lines: string[] = [];
    const buf = createLineBuffer((l) => lines.push(l));
    buf.push('{"a":1}\r\n{"b":');
    buf.push('2}\n{"c":3}');
    expect(lines).toEqual(['{"a":1}', '{"b":2}']);
    buf.flush();
    expect(lines).toEqual(['{"a":1}', '{"b":2}', '{"c":3}']);
  });
});

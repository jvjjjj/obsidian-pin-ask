import { ChildProcessWithoutNullStreams, execFile, spawn } from 'node:child_process';
import { buildAgyTurnPrompt } from '../context/contextBuilder';
import { PluginSettings } from '../types';
import { createLineBuffer, parseAgyStreamLine } from './agyParser';
import { ConnectionTestResult, LlmProvider, LlmRequest, LlmStreamCallbacks } from './types';

interface PendingTurn {
  resolve: () => void;
  reject: (err: Error) => void;
  onDelta: (chunk: string) => void;
  onComplete: (fullText: string, meta?: { agyConversationId?: string }) => void;
  receivedDelta: boolean;
  accumulated: string;
  conversationId?: string;
  timeoutTimer: number;
}

interface AgySession {
  threadId: string;
  proc: ChildProcessWithoutNullStreams;
  conversationId?: string;
  pendingTurn: PendingTurn | null;
  stderrTail: string;
  idleTimer: number | null;
}

const SESSION_IDLE_MS = 5 * 60 * 1000;

function resolveWindowsBinary(binary: string): Promise<string> {
  if (process.platform !== 'win32') return Promise.resolve(binary);
  if (binary.includes('\\') || binary.includes('/')) {
    return Promise.resolve(binary);
  }
  return new Promise((resolve) => {
    execFile('where.exe', [binary], { windowsHide: true, timeout: 4000 }, (err, stdout) => {
      if (err || !stdout) {
        resolve(binary);
        return;
      }
      const lines = stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const exe = lines.find((l) => /\.(exe|com)$/i.test(l));
      const cmd = lines.find((l) => /\.(cmd|bat)$/i.test(l));
      resolve(exe ?? cmd ?? lines[0] ?? binary);
    });
  });
}

function spawnAgyProcess(
  resolvedBin: string,
  args: string[]
): ChildProcessWithoutNullStreams {
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(resolvedBin)) {
    return spawn('cmd.exe', ['/d', '/s', '/c', resolvedBin, ...args], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
  }
  return spawn(resolvedBin, args, {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
}

export class AgyCliProvider implements LlmProvider {
  readonly type = 'agy' as const;
  private sessions = new Map<string, AgySession>();

  async streamReply(req: LlmRequest, cb: LlmStreamCallbacks): Promise<void> {
    const { settings, signal } = req;

    try {
      await this.runWithFallback(req, cb, true);
    } catch (err) {
      if (signal.aborted) {
        cb.onError(new Error('已停止生成。'));
        return;
      }
      const error = err instanceof Error ? err : new Error(String(err));
      const nodeErr = err as NodeJS.ErrnoException;
      if (nodeErr && nodeErr.code === 'ENOENT') {
        cb.onError(
          new Error(
            `未找到 agy 命令（当前配置路径："${settings.agyBinaryPath}"）。请确认已安装 Antigravity CLI，或在插件设置中指定 agy 绝对路径，或切换为 Gemini / OpenAI API 模式。`
          )
        );
        return;
      }
      cb.onError(error);
    }
  }

  private async runWithFallback(
    req: LlmRequest,
    cb: LlmStreamCallbacks,
    allowResumeFallback: boolean
  ): Promise<void> {
    const { thread, settings, documentTitle, documentContext, documentChangedSinceLastTurn, userPrompt, signal } = req;

    let session = this.sessions.get(thread.id);
    const isFreshSession = !session;
    const resumeId = isFreshSession ? thread.agyConversationId : undefined;

    if (!session) {
      session = await this.createSession(thread.id, settings, resumeId);
    }

    if (session.idleTimer !== null) {
      window.clearTimeout(session.idleTimer);
      session.idleTimer = null;
    }

    const promptText = buildAgyTurnPrompt({
      settings,
      documentTitle,
      documentContext,
      selectedText: thread.selectedText,
      userPrompt,
      priorMessages: thread.messages,
      isFreshSession,
      documentChanged: documentChangedSinceLastTurn,
    });

    try {
      await this.sendTurn(session, promptText, settings.agyTimeoutSec, signal, cb);
      this.armIdleTimer(session);
    } catch (err) {
      this.disposeThread(thread.id);
      if (allowResumeFallback && resumeId && !signal.aborted) {
        thread.agyConversationId = undefined;
        await this.runWithFallback(req, cb, false);
        return;
      }
      throw err;
    }
  }

  private async createSession(
    threadId: string,
    settings: PluginSettings,
    resumeConversationId?: string
  ): Promise<AgySession> {
    const binaryInput = (settings.agyBinaryPath || 'agy').trim();
    const resolvedBin = await resolveWindowsBinary(binaryInput);

    const args: string[] = [
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--disable-slash-commands',
    ];
    if (settings.agyModel.trim()) {
      args.push('--model', settings.agyModel.trim());
    }
    if (resumeConversationId) {
      args.push('--conversation', resumeConversationId);
    }

    const proc = spawnAgyProcess(resolvedBin, args);
    const session: AgySession = {
      threadId,
      proc,
      conversationId: resumeConversationId,
      pendingTurn: null,
      stderrTail: '',
      idleTimer: null,
    };

    const lineBuffer = createLineBuffer((line) => {
      const event = parseAgyStreamLine(line);
      if (event.type === 'init') {
        if (event.conversationId) {
          session.conversationId = event.conversationId;
        }
        return;
      }

      const turn = session.pendingTurn;
      if (!turn) return;

      if (event.type === 'delta') {
        turn.receivedDelta = true;
        turn.accumulated += event.text;
        if (event.conversationId) {
          session.conversationId = event.conversationId;
        }
        turn.onDelta(event.text);
        return;
      }

      if (event.type === 'result') {
        window.clearTimeout(turn.timeoutTimer);
        session.pendingTurn = null;
        if (event.conversationId) {
          session.conversationId = event.conversationId;
        }
        if (event.status === 'SUCCESS') {
          let finalText = turn.accumulated;
          if (!turn.receivedDelta && event.response) {
            finalText = event.response;
            turn.onDelta(event.response);
          }
          turn.onComplete(finalText, {
            agyConversationId: session.conversationId,
          });
          turn.resolve();
        } else {
          turn.reject(
            new Error(event.error || `agy 返回异常状态：${event.status}`)
          );
        }
      }
    });

    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk: string) => {
      lineBuffer.push(chunk);
    });

    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk: string) => {
      session.stderrTail = (session.stderrTail + chunk).slice(-2000);
    });

    proc.on('error', (err) => {
      const turn = session.pendingTurn;
      session.pendingTurn = null;
      this.sessions.delete(threadId);
      if (turn) {
        window.clearTimeout(turn.timeoutTimer);
        turn.reject(err);
      }
    });

    proc.on('close', (code) => {
      lineBuffer.flush();
      const turn = session.pendingTurn;
      session.pendingTurn = null;
      this.sessions.delete(threadId);
      if (turn) {
        window.clearTimeout(turn.timeoutTimer);
        const detail = session.stderrTail.trim();
        turn.reject(
          new Error(
            detail
              ? `agy 进程意外退出 (code=${code ?? 'null'}): ${detail}`
              : `agy 进程意外退出 (code=${code ?? 'null'})`
          )
        );
      }
    });

    this.sessions.set(threadId, session);
    return session;
  }

  private sendTurn(
    session: AgySession,
    promptText: string,
    timeoutSec: number,
    signal: AbortSignal,
    cb: LlmStreamCallbacks
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new Error('已停止生成。'));
        return;
      }

      const timeoutMs = Math.max(15, timeoutSec || 180) * 1000;
      const timeoutTimer = window.setTimeout(() => {
        if (session.pendingTurn) {
          session.pendingTurn = null;
          reject(new Error(`agy 响应超时（超过 ${Math.round(timeoutMs / 1000)} 秒）。`));
        }
      }, timeoutMs);

      const onAbort = () => {
        window.clearTimeout(timeoutTimer);
        session.pendingTurn = null;
        reject(new Error('已停止生成。'));
      };
      signal.addEventListener('abort', onAbort, { once: true });

      session.pendingTurn = {
        resolve: () => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        },
        reject: (err: Error) => {
          signal.removeEventListener('abort', onAbort);
          reject(err);
        },
        onDelta: cb.onDelta,
        onComplete: cb.onComplete,
        receivedDelta: false,
        accumulated: '',
        timeoutTimer,
      };

      const payload = JSON.stringify({
        event: 'user',
        message: { content: promptText },
      });

      try {
        session.proc.stdin.write(payload + '\n', 'utf8');
      } catch (err) {
        window.clearTimeout(timeoutTimer);
        signal.removeEventListener('abort', onAbort);
        session.pendingTurn = null;
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  private armIdleTimer(session: AgySession): void {
    if (session.idleTimer !== null) {
      window.clearTimeout(session.idleTimer);
    }
    session.idleTimer = window.setTimeout(() => {
      this.disposeThread(session.threadId);
    }, SESSION_IDLE_MS);
  }

  disposeThread(threadId: string): void {
    const session = this.sessions.get(threadId);
    if (!session) return;
    this.sessions.delete(threadId);
    if (session.idleTimer !== null) {
      window.clearTimeout(session.idleTimer);
      session.idleTimer = null;
    }
    if (session.pendingTurn) {
      clearTimeout(session.pendingTurn.timeoutTimer);
      session.pendingTurn = null;
    }
    try {
      session.proc.stdin.end();
      session.proc.kill();
    } catch {
      // Ignore cleanup errors
    }
  }

  disposeAll(): void {
    for (const id of Array.from(this.sessions.keys())) {
      this.disposeThread(id);
    }
  }

  async testConnection(settings: PluginSettings): Promise<ConnectionTestResult> {
    const binaryInput = (settings.agyBinaryPath || 'agy').trim();
    const resolvedBin = await resolveWindowsBinary(binaryInput);

    return new Promise((resolve) => {
      const proc = spawnAgyProcess(resolvedBin, ['--help']);
      let stderr = '';
      let settled = false;

      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          proc.kill();
        } catch {
          // ignore
        }
        resolve({ ok: false, message: `检测超时（${resolvedBin} --help 未在 10 秒内返回）。` });
      }, 10000);

      proc.stderr.setEncoding('utf8');
      proc.stderr.on('data', (d: string) => {
        stderr += d;
      });

      proc.on('error', (err: NodeJS.ErrnoException) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (err.code === 'ENOENT') {
          resolve({
            ok: false,
            message: `未找到 agy 命令（"${binaryInput}"）。请先安装 Antigravity CLI 或填写完整可执行文件路径，也可以切换为 Gemini / OpenAI API 模式。`,
          });
          return;
        }
        resolve({ ok: false, message: `检测失败：${err.message}` });
      });

      proc.on('close', (code) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (code === 0) {
          resolve({ ok: true, message: `检测到 agy CLI 可用（路径：${resolvedBin}）。` });
        } else {
          resolve({
            ok: false,
            message: `agy 返回退出码 ${code ?? 'null'}${stderr.trim() ? `: ${stderr.trim()}` : ''}`,
          });
        }
      });
    });
  }
}

import http from 'node:http';
import https from 'node:https';

export interface HttpStreamPostOptions {
  url: string;
  headers?: Record<string, string>;
  body: string;
  signal: AbortSignal;
  onChunk: (textChunk: string) => void;
}

export function streamHttpPost(options: HttpStreamPostOptions): Promise<void> {
  const { url, headers = {}, body, signal, onChunk } = options;

  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('已停止生成。'));
      return;
    }

    let settled = false;
    const parsed = new URL(url);
    const transport = parsed.protocol === 'http:' ? http : https;
    const bodyBuf = Buffer.from(body, 'utf8');

    const req = transport.request(
      parsed,
      {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Length': String(bodyBuf.byteLength),
        },
      },
      (res) => {
        const statusCode = res.statusCode ?? 0;
        if (statusCode < 200 || statusCode >= 300) {
          let errBody = '';
          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            errBody += chunk;
          });
          res.on('end', () => {
            finishError(
              new Error(
                `HTTP ${statusCode} ${res.statusMessage ?? ''}: ${errBody || '请求失败'}`.trim()
              )
            );
          });
          return;
        }

        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          if (!settled && !signal.aborted) {
            onChunk(chunk);
          }
        });
        res.on('end', () => {
          finishOk();
        });
        res.on('error', (err) => {
          finishError(err);
        });
      }
    );

    const onAbort = () => {
      try {
        req.destroy();
      } catch {
        // ignore
      }
      finishError(new Error('已停止生成。'));
    };

    const cleanup = () => {
      signal.removeEventListener('abort', onAbort);
    };

    const finishOk = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    signal.addEventListener('abort', onAbort, { once: true });

    req.on('error', (err) => {
      finishError(err);
    });

    req.write(bodyBuf);
    req.end();
  });
}

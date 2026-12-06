// Reads a request body into memory with a hard size limit. Nothing is ever spooled to disk.
import type { Readable } from 'node:stream';

/** Bytes of a rejected body that are read and thrown away so the client still gets the response. */
const MAX_DISCARDED_BYTES = 8 * 1024 * 1024;

export type ReadBodyResult =
  { ok: true; data: Buffer } | { ok: false; reason: 'too_large' | 'aborted' };

/**
 * Collects `stream` into a single Buffer of at most `maxBytes`. Stops as soon as the limit is
 * crossed, when `signal` aborts or when the stream fails, and then keeps none of the bytes. After a
 * failure the caller disposes of the rest with `discardRest`.
 */
export function readBody(
  stream: Readable,
  maxBytes: number,
  signal: AbortSignal,
): Promise<ReadBodyResult> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;

    const settle = (result: ReadBodyResult): void => {
      stream.off('data', onData).off('end', onEnd).off('close', onAbort);
      signal.removeEventListener('abort', onAbort);
      chunks.length = 0;
      resolve(result);
    };
    const onData = (chunk: Buffer): void => {
      size += chunk.length;
      if (size > maxBytes) settle({ ok: false, reason: 'too_large' });
      else chunks.push(chunk);
    };
    const onEnd = (): void => {
      // An unpooled Buffer, so a stored photo shares its memory with nothing else.
      const data = Buffer.allocUnsafeSlow(size);
      let offset = 0;
      for (const chunk of chunks) offset += chunk.copy(data, offset);
      settle({ ok: true, data });
    };
    const onAbort = (): void => {
      settle({ ok: false, reason: 'aborted' });
    };

    if (signal.aborted || stream.destroyed) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort);
    // `close` before `end` means the client went away mid-upload.
    stream.on('data', onData).on('end', onEnd).on('close', onAbort);
    // Stays attached, so a late stream error is never unhandled; `close` follows every error.
    stream.on('error', () => {});
  });
}

/**
 * Reads and throws away the rest of a rejected body. Destroys the stream, and with it the
 * connection, if the body is too long or has not ended within `timeoutMs`.
 */
export function discardRest(stream: Readable, timeoutMs: number): void {
  // Nothing more can arrive, so no listener would ever clear the timer.
  if (stream.destroyed || stream.readableEnded) return;
  let size = 0;
  const timer = setTimeout(() => stream.destroy(), timeoutMs);
  timer.unref();
  const stop = (): void => clearTimeout(timer);
  stream.on('data', (chunk: Buffer) => {
    size += chunk.length;
    if (size > MAX_DISCARDED_BYTES) stream.destroy();
  });
  stream.on('end', stop).on('close', stop);
  stream.on('error', () => {});
  stream.resume();
}
